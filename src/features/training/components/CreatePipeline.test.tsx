import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/App';
import type { TrainingOptions } from '../types';

const OPTIONS: TrainingOptions = {
  strategies: [{ name: 'fsdp', minGpus: 2, checkpointFormat: 'dcp' }, { name: 'ddp', minGpus: 1, checkpointFormat: 'pt' }],
  defaultStrategy: 'ddp',
  gpus: { min: 1, max: 4, default: 1, options: [1, 2, 4] },
  datasetFormat: 'jsonl',
  hyperparameters: [],
  limits: { maxModelBytes: 1 << 30, maxDataBytes: 1 << 30, maxTrainBytes: 1 << 20, maxFiles: 100 },
  checkpoint: { bytesPerParam: 2, writeBytesPerSecond: 1e8, mtbfSeconds: 3600, minIntervalSeconds: 60 },
};

function backend() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/options') ? OPTIONS : { items: [] }), { status: 200 })));
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('create training (GPU-319)', () => {
  it('opens from /trainings/new and lets steps be skipped, checking only at the end', async () => {
    backend();
    window.history.replaceState(null, '', '/trainings/new');
    render(<App />);
    await screen.findByText('어떤 모델을 학습할까요?');

    // 모델을 고르지 않아도 다음 단계로 간다
    await userEvent.click(screen.getByRole('button', { name: '다음: 학습 데이터' }));
    expect(screen.getByText('어떤 데이터로 학습할까요?')).toBeInTheDocument();

    // 단계 표시를 눌러 앞 단계(방식 · GPU)로 바로 가서 FSDP를 고른다
    await userEvent.click(screen.getByRole('button', { name: /방식·GPU/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'FSDP' }));
    await userEvent.click(screen.getByRole('button', { name: '다음: 최종 확인' }));

    // 최종 확인에서 빠진 것을 모아 보여 주고, 시작은 막는다
    expect(screen.getByText('시작하기 전에 채워야 할 항목 3개')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '업로드하고 학습 시작' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('FSDP · Full · 2개').length).toBeGreaterThan(0);

    const item = screen.getByText('학습 데이터(.jsonl)를 선택해 주세요.').closest('li') as HTMLElement;
    await userEvent.click(within(item).getByRole('button', { name: '데이터 단계로' }));
    expect(screen.getByText('어떤 데이터로 학습할까요?')).toBeInTheDocument();
  });

  it('routes the list and the create page by URL', async () => {
    backend();
    window.history.replaceState(null, '', '/trainings');
    render(<App />);
    expect(window.location.pathname).toBe('/trainings');
    await userEvent.click(screen.getByRole('button', { name: '새 학습 만들기' }));
    expect(window.location.pathname).toBe('/trainings/new');
    await screen.findByText('어떤 모델을 학습할까요?');
    window.history.back();
    expect(await screen.findByText('다음 모델을 함께 만들어 볼까요?')).toBeInTheDocument();
  });
});

describe('YOLO S3 preset (GPU-337)', () => {
 it('typing yolo skips uploads and selects full DDP fine-tuning defaults', async () => {
  const options = { ...OPTIONS, defaultStrategy: 'fsdp', gpus: { ...OPTIONS.gpus, default: 2 },
   namedDatasets: [{ name: 'yolo', id: 'yolo26n-visdrone', version: 1 }],
   hyperparameters: [{ key: 'learning_rate', level: 'advanced', type: 'number', default: 0.00003 }],
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/options') ? options : { items: [] }), { status: 200 })));
  window.history.replaceState(null, '', '/trainings/new');
  render(<App />);
  await screen.findByText('어떤 모델을 학습할까요?');
  await userEvent.type(screen.getByRole('textbox', { name: /학습 이름/ }), 'yolo');
  expect(await screen.findByText(/yolo26n-visdrone/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /다음:/ }));
  expect(screen.getByRole('radio', { name: 'DDP' })).toBeChecked();
  expect(screen.getByRole('textbox', { name: 'learning_rate' })).toHaveValue('0.01');
  expect(screen.getByRole('radio', { name: 'FSDP' })).toBeDisabled();
  await userEvent.clear(screen.getByRole('textbox', { name: 'learning_rate' }));
  expect(screen.getByRole('textbox', { name: 'learning_rate' })).toHaveAttribute('placeholder', '0.01');
 });
});
