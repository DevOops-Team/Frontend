import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { formatDateTime } from '../lib/format';
import type { TimelineEntry } from '../types';
import { JobTimeline } from './JobTimeline';

function stub(body: unknown, status = 200) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('JobTimeline (GPU-368)', () => {
  it('stacks start, user stop, restart, resume, completion and failure from the bottom (newest on top)', async () => {
    const entries: TimelineEntry[] = [
      { time: '2026-12-04T05:42:30Z', generation: 1, kind: 'started', cluster: 'eks-a' },
      { time: '2026-12-04T06:00:00Z', generation: 1, kind: 'failed', message: 'CUDA out of memory' },
      { time: '2026-12-04T08:52:31Z', generation: 1, kind: 'user_stopped' },
      { time: '2026-12-07T01:58:09Z', generation: 2, kind: 'restart_requested' },
      { time: '2026-12-07T02:00:42Z', generation: 2, kind: 'resumed', cluster: 'eks-b', fromStep: 22200 },
      { time: '2026-12-07T05:00:00Z', generation: 2, kind: 'completed' },
    ];
    const fetch = stub(entries);
    render(<JobTimeline jobId="0b7d5262" live={false} />);
    const items = within(await screen.findByRole('list', { name: '타임라인' })).getAllByRole('listitem');
    expect(fetch).toHaveBeenCalledWith('/api/jobs/0b7d5262/timeline');
    expect(items.map((li) => li.querySelector('strong')?.textContent)).toEqual(
      ['완료', '재개', '다시 시작 요청', '사용자 중단', '학습 실패', '학습 시작']);
    expect(items[5]).toHaveTextContent('eks-a');
    expect(items[5]).toHaveTextContent(formatDateTime('2026-12-04T05:42:30Z'));
    expect(items[4]).toHaveTextContent('CUDA out of memory');
    expect(items[1]).toHaveTextContent('step 22,200부터');
    expect(items[1]).toHaveTextContent('eks-b');
  });

  it('says so when there is nothing yet', async () => {
    stub([]);
    render(<JobTimeline jobId="0b7d5262" live={false} />);
    expect(await screen.findByText('아직 기록이 없습니다.')).toBeInTheDocument();
  });

  it('shows the error when the timeline cannot be read', async () => {
    stub({ error: 'job timeline' }, 502);
    render(<JobTimeline jobId="0b7d5262" live={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('타임라인을 불러오지 못했습니다');
  });
});
