import { describe, expect, it } from 'vitest';
import type { Job } from '../types';
import { isTerminal } from '../api';
import { STATUS_LABEL, forgetHeldProgress, holdProgress, runProgress, uiState } from './progress';

function job(over: Partial<Job>): Job {
  return {
    id: '0cb3b0c3', name: 'gpt2', model: 'gpt2', strategy: 'fsdp', gpus: 2, status: 'RUNNING', generation: 1,
    jobsetName: 'job-0cb3b0c3-g0001', queue: 'queue-light', cluster: 'eks-a', phase: 'Running', recoveryCount: 0,
    createdAt: '2026-11-13T00:14:03Z', updatedAt: '2026-11-13T00:14:58Z', progress: null, ...over,
  };
}

describe('statuses from Kafka job.lifecycle (GPU-146)', () => {
  it('shows a relocation as recovering, still in progress', () => {
    const j = job({ status: 'RECOVERING', statusMessage: 'relocation rr-1 (MIGRATE)' });
    expect(STATUS_LABEL.RECOVERING).toBe('복구 중');
    expect(uiState(j.status)).toBe('PENDING');
    expect(isTerminal(j.status)).toBe(false);
    const p = runProgress(j);
    expect(p.active).toBe(1);
    expect(p.interrupted).toBe(false);
    expect(p.headline).toContain('다른 GPU');
  });

  it('shows a stopped job as cancelled and stops polling', () => {
    const j = job({ status: 'CANCELLED', progress: { status: 'RUNNING', generation: 1, step: 50, totalSteps: 208, loss: 3, lastCheckpointStep: 0, updatedAt: '2026-11-13T00:15:00Z' } });
    expect(uiState(j.status)).toBe('CANCELLED');
    expect(isTerminal(j.status)).toBe(true);
    const p = runProgress(j);
    expect(p.interrupted).toBe(true);
    expect(p.stages[p.active].state).toBe('stopped');
    expect(p.headline).toBe('학습이 중단됐어요');
  });

  it('shows a stop in progress as stopping and keeps polling until it is cancelled (GPU-204)', () => {
    const j = job({ status: 'STOPPING', progress: { status: 'RUNNING', generation: 1, step: 50, totalSteps: 208, loss: 3, lastCheckpointStep: 40, updatedAt: '2026-11-13T00:15:00Z' } });
    expect(STATUS_LABEL.STOPPING).toBe('중단 중');
    expect(uiState(j.status)).toBe('CANCELLED');
    expect(isTerminal(j.status)).toBe(false);
    const p = runProgress(j);
    expect(p.stages[p.active].state).toBe('stopped');
    expect(p.headline).toBe('학습을 중단하고 있어요');
  });

  it('keeps progress from job.progress for a running job', () => {
    const p = runProgress(job({ progress: { status: 'RUNNING', generation: 1, step: 104, totalSteps: 208, loss: 3, lastCheckpointStep: 69, updatedAt: '2026-11-13T00:16:00Z' } }));
    expect(p.percent).toBe(50);
    expect(p.active).toBe(2);
  });
});

describe('keeps progress through a failure until the next generation resumes (GPU-327)', () => {
  const at = (generation: number, step: number, lastCheckpointStep = 0) =>
    ({ status: 'RUNNING', generation, step, totalSteps: 200, loss: 2.5, lastCheckpointStep, updatedAt: '2026-11-30T08:00:00Z' });

  it('holds the last step while the new generation has not reported one, then follows the restored step', () => {
    const id = 'gpu327-a';
    forgetHeldProgress(id);
    holdProgress(job({ id, progress: at(1, 120, 100) }));

    // 장애: 새 세대 행에는 step이 없고 승인 체크포인트만 있다 → 0%가 아니라 장애 시점 값
    const failed = holdProgress(job({ id, status: 'FAILED', progress: { ...at(1, 120, 100), step: 0, totalSteps: 0 } }));
    expect(runProgress(failed).percent).toBe(60);
    expect(failed.progress?.step).toBe(120);

    const queued = holdProgress(job({ id, status: 'QUEUED', generation: 2, progress: { ...at(2, 0, 100), totalSteps: 0 } }));
    expect(runProgress(queued).percent).toBe(0);
    expect(runProgress(queued).active).toBe(0); // 단계는 실제 상태대로: 새 세대는 아직 대기 중
    expect(queued.progress?.lastCheckpointStep).toBe(100);

    // 복구: 새 세대가 복원한 step 100부터 보낸다
    const resumed = holdProgress(job({ id, generation: 2, progress: at(2, 100, 100) }));
    expect(runProgress(resumed).percent).toBe(50);
    expect(resumed.progress?.held).toBeUndefined();
    forgetHeldProgress(id);
  });

  it('remembers across page reloads through localStorage', () => {
    const id = 'gpu327-b';
    forgetHeldProgress(id);
    holdProgress(job({ id, progress: at(1, 50) }));
    expect(localStorage.getItem('devoops.heldProgress.' + id)).toContain('"step":50');
    forgetHeldProgress(id);
    expect(holdProgress(job({ id, progress: null })).progress).toBeNull();
  });

  it('leaves a job with no progress yet untouched', () => {
    const j = job({ id: 'gpu327-c', status: 'QUEUED', progress: null });
    expect(holdProgress(j)).toBe(j);
    expect(runProgress(j).percent).toBe(0);
  });
});

it.each(['QUEUED','ADMITTED','RECOVERING'] as const)('학습 준비 상태 %s에서는 저장된 step이 있어도 0%%를 표시한다', status => {
 const p = runProgress(job({status, progress:{status:'RUNNING',generation:1,step:100,totalSteps:200,loss:2,lastCheckpointStep:100,updatedAt:'2026-12-09T00:00:00Z'}}));
 expect(p.percent).toBe(0);
 expect(p.active).toBe(status === 'QUEUED' ? 0 : 1);
});
it('복구된 학습이 첫 step을 보내기 전에는 0%를 표시한다', () => {
 const p=runProgress(job({progress:{status:'RUNNING',generation:1,step:100,totalSteps:200,loss:2,lastCheckpointStep:100,updatedAt:'2026-12-09T00:00:00Z',held:true}}));
 expect(p.percent).toBe(0);
});
