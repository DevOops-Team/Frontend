import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Job } from '../types';
import { RunOverview } from './RunOverview';

const job: Job = {
  id: '0b7d5262', name: 'yolo', model: 'YOLO26n-VisDrone', strategy: 'ddp', gpus: 1, status: 'RUNNING', generation: 2,
  jobsetName: 'job-0b7d5262-g0002', queue: 'queue-light', cluster: 'eks-a', phase: 'Running', recoveryCount: 0,
  createdAt: '2026-12-04T05:41:55Z', updatedAt: '2026-12-07T03:10:00Z',
  progress: { status: 'RUNNING', generation: 2, step: 31012, totalSteps: 80850, loss: 9.92, lastCheckpointStep: 31000, updatedAt: '2026-12-07T03:10:00Z' },
};

const ckpt = (generation: number, step: number) =>
  ({ generation, step, format: 'ddp-pt', worldSize: 1, sizeBytes: 2048, approvedAt: '2026-12-04T06:00:00Z' });

function stubApi(wide: boolean) {
  vi.stubGlobal('matchMedia', vi.fn((q: string) => ({
    matches: wide && q.includes('min-width'), media: q, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false,
  })));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
    url.endsWith('/loss') ? { source: 'step_average', points: [{ step: 100, loss: 20 }, { step: 31000, loss: 9.5 }] }
      : url.endsWith('/checkpoints') ? { jobId: job.id, checkpoints: [ckpt(1, 500), ckpt(2, 31000)] }
        : url.endsWith('/checkpoints/1/500') ? { jobId: job.id, generation: 1, step: 500, format: 'ddp-pt', worldSize: 1, sizeBytes: 2048, approvedAt: '2026-12-04T06:00:00Z', files: [{ name: 'model.pt', size: 2048, sha256: 'aa' }] }
          : { items: [] },
  ))));
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('RunOverview progress card (GPU-367)', () => {
  it('puts the loss graph in column 1 and step · checkpoint · cluster rows in column 2', async () => {
    stubApi(true);
    render(<RunOverview job={job} files={[]} onBack={() => {}} />);
    const graph = await screen.findByRole('img', { name: /Loss 그래프/ });
    const facts = screen.getByText('마지막 체크포인트').closest('dl, [role="list"], div')!.parentElement!;
    expect(within(facts).getByText('31,012 / 80,850')).toBeInTheDocument();
    expect(within(facts).getByText('31,000')).toBeInTheDocument();
    expect(within(facts).getByText('eks-a')).toBeInTheDocument();
    // 같은 줄(HStack)에 그래프가 먼저, 현황이 다음
    const frame = graph.closest('.run-loss-frame');
    expect(frame).not.toBeNull();
    const row = frame!.parentElement!.parentElement!;
    expect(row.lastElementChild).toContainElement(screen.getByText('eks-a'));
    expect(row.firstElementChild).toContainElement(graph);
    expect(screen.queryByText('Loss', { selector: 'dt, dt *' })).not.toBeInTheDocument();
  });

  it('stacks the graph above the rows on a narrow screen', async () => {
    stubApi(false);
    render(<RunOverview job={job} files={[]} onBack={() => {}} />);
    const graph = await screen.findByRole('img', { name: /Loss 그래프/ });
    expect(graph.compareDocumentPosition(screen.getByText('eks-a')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('31,012 / 80,850')).toBeInTheDocument();
  });
});

describe('RunOverview checkpoints (GPU-369)', () => {
  it('marks checkpoints on the loss graph and lists them with their loss', async () => {
    stubApi(true);
    render(<RunOverview job={job} files={[]} onBack={() => {}} />);
    const graph = await screen.findByRole('img', { name: /체크포인트 2개/ });
    expect(graph.querySelectorAll('[data-checkpoint]')).toHaveLength(2);
    const list = screen.getByRole('list', { name: '승인된 체크포인트' });
    expect(within(list).getByText('step 31,000')).toBeInTheDocument();
    expect(within(list).getByText('loss 9.500')).toBeInTheDocument();
    expect(within(list).queryByText('loss 최저')).not.toBeInTheDocument();
    expect(within(list).queryByText('최근')).not.toBeInTheDocument();
    expect(screen.queryByText('체크포인트를 고르면 파일 목록이 나타납니다.')).not.toBeInTheDocument();
  });

  it('picks the nearest checkpoint from a click on the graph and links its files', async () => {
    stubApi(true);
    render(<RunOverview job={job} files={[]} onBack={() => {}} />);
    await screen.findByRole('img', { name: /체크포인트 2개/ });
    fireEvent.click(screen.getByTestId('loss-hover'), { clientX: 0 }); // 왼쪽 끝 → step 500
    const link = screen.getByRole('link', { name: 'step 500 체크포인트 다운로드' });
    expect(link).toHaveAttribute('href', '/api/jobs/0b7d5262/checkpoints/1/500/download');
    expect(screen.getByRole('img', { name: /Loss 그래프/ }).querySelector('[data-selected-checkpoint="1-500"]')).not.toBeNull();
  });
});

it('체크포인트 정렬 선택이 실제 행 순서를 바꾸고 다운로드 링크는 같은 세대를 유지한다', async()=>{
 stubApi(true);render(<RunOverview job={job} files={[]} onBack={()=>{}} />);
 const list=await screen.findByRole('list',{name:'승인된 체크포인트'});
 await screen.findByRole('link',{name:'step 31,000 체크포인트 다운로드'});
 await userEvent.click(screen.getByRole('combobox',{name:'정렬'}));
 await userEvent.click(await screen.findByText('오래된순',{exact:true}));
 expect(within(list).getAllByRole('link')[0]).toHaveAttribute('href','/api/jobs/0b7d5262/checkpoints/1/500/download');
 await userEvent.click(screen.getByRole('combobox',{name:'Loss'}));
 await userEvent.click(await screen.findByText('오름차순',{exact:true}));
 expect(within(list).getAllByRole('link')[0]).toHaveAttribute('href','/api/jobs/0b7d5262/checkpoints/2/31000/download');
});
