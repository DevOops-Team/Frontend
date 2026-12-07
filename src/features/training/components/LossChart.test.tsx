import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { LossHistory } from '../types';
import { LossChart as Chart } from './LossChart';
import { useLossHistory } from './runData';

// 화면처럼 조회 훅과 그래프를 같이 쓴다.
function LossChart({ jobId, live }: { jobId: string; live: boolean }) {
  return <Chart loss={useLossHistory(jobId, live)} />;
}

function respond(body: LossHistory | null, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body ?? { error: 'loss metrics' }), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const curve: LossHistory = {
  source: 'step_average',
  points: [{ step: 100, loss: 23.07 }, { step: 10000, loss: 11.5 }, { step: 20000, loss: 10.2 }, { step: 31000, loss: 9.54 }],
};

describe('LossChart (GPU-367)', () => {
  it('draws the moving-average curve with step and loss axes', async () => {
    const fetchMock = respond(curve);
    render(<LossChart jobId="0b7d5262" live={false} />);
    const graph = await screen.findByRole('img', { name: /step 100~31,000.*23\.07.*9\.54/ });
    expect(fetchMock).toHaveBeenCalledWith('/api/jobs/0b7d5262/loss');
    expect(graph.querySelector('path[data-series="loss"]')?.getAttribute('d')).toMatch(/^M[\d.]+,[\d.]+(L[\d.]+,[\d.]+){3}$/);
    expect(screen.getByText('최근 100 step 평균')).toBeInTheDocument();
    expect(screen.getByText('20k')).toBeInTheDocument(); // x축 눈금
    expect(screen.getByText('Step')).toBeInTheDocument();
  });

  it('says an older trainer image is averaged over 5 minutes', async () => {
    respond({ ...curve, source: 'time_average' });
    render(<LossChart jobId="0b7d5262" live={false} />);
    expect(await screen.findByText('최근 5분 평균')).toBeInTheDocument();
  });

  it('shows the step and loss under the pointer', async () => {
    respond(curve);
    render(<LossChart jobId="0b7d5262" live={false} />);
    const area = await screen.findByTestId('loss-hover');
    fireEvent.pointerMove(area, { clientX: 10_000 }); // 오른쪽 끝 → 마지막 점
    expect(screen.getByRole('status')).toHaveTextContent('Step 31,000Loss 9.540');
    fireEvent.pointerLeave(area);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('waits for the first samples', async () => {
    respond({ source: 'none', points: [] });
    render(<LossChart jobId="0b7d5262" live />);
    expect(await screen.findByText(/아직 loss 기록이 없습니다/)).toBeInTheDocument();
  });

  it('reports a metrics error', async () => {
    respond(null, 502);
    render(<LossChart jobId="0b7d5262" live={false} />);
    expect(await screen.findByText(/loss 기록을 불러오지 못했습니다/)).toBeInTheDocument();
  });

  it('reloads every 30 seconds while the job runs', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = respond(curve);
    render(<LossChart jobId="0b7d5262" live />);
    await screen.findByRole('img');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
