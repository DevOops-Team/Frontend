import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminPage } from './AdminPage';

afterEach(() => vi.useRealTimers());
it('HOLD 원인을 분석하고 외부 조치 감지 후 자동 재개한다', () => {
  vi.useFakeTimers();
  render(<AdminPage />);
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
  fireEvent.click(screen.getByRole('button', { name: 'llama-3.2-finetune HOLD 원인 분석' }));
  expect(screen.getByText('Node 이벤트와 GPU 상태를 분석하고 있습니다…')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1200));
  expect(screen.getByText('원인: gpu-worker-1-node-01의 NVIDIA device plugin 응답 중단')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(12000));
  expect(screen.getByText('복구 시나리오 · 2 / 6')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '자동 재생' }));
  act(() => vi.advanceTimersByTime(18000));
  expect(screen.getByText('복구 시나리오 · 5 / 6')).toBeInTheDocument();
  expect(screen.getAllByText('컨트롤러가 HOLD를 해제하고 GPU 클러스터 02의 Node 4대에 재배치했습니다.')).toHaveLength(2);
});

it('클러스터 안에서 Node 상태를 색상 블록으로 구분한다', () => {
  render(<AdminPage />);
  const cluster = screen.getByRole('region', { name: 'GPU 클러스터 01' });
  expect(cluster.querySelectorAll('.admin-node-block')).toHaveLength(5);
  expect(cluster).toContainElement(screen.getByRole('button', { name: 'gpu-worker-1-node-01 정상 사용 중 GPU 1 / 1' }));
  expect(screen.getByRole('button', { name: 'gpu-worker-2-node-01 비어 있음 GPU 0 / 1' })).toHaveClass('admin-node-empty');
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
  expect(screen.getByRole('button', { name: 'gpu-worker-1-node-01 장애 GPU 0 / 1' })).toHaveClass('admin-node-fault');
});
