import type { Job, JobStatus, Progress } from '../types';

// 실제 작업 상태 → 화면의 진행률 · 단계. 값은 Backend가 Kafka job.lifecycle에서 만든 상태 · step에서만 나온다 (GPU-146).

const LABELS = ['요청 접수', 'GPU 준비', '모델 학습', '결과 저장'];

export const STATUS_LABEL: Record<JobStatus, string> = {
  QUEUED: '대기 중',
  ADMITTED: 'GPU 준비 중',
  RUNNING: '실행 중',
  SUCCEEDED: '성공',
  FAILED: '실패',
  RECOVERING: '복구 중',
  CANCELLED: '중단됨',
  STOPPING: '중단 중',
};

// StateBadge · 진행 카드의 색은 PENDING · RUNNING · SUCCEEDED · FAILED · CANCELLED만 있다.
export function uiState(s: JobStatus): string {
  if (s === 'STOPPING') return 'CANCELLED';
  return s === 'QUEUED' || s === 'ADMITTED' || s === 'RECOVERING' ? 'PENDING' : s;
}

function activeStage(job: Job): number {
  const { status, progress } = job;
  const hasSteps = progress !== null && progress.totalSteps > 0 && !progress.held; // 이전 세대 값으로 단계를 앞당기지 않는다
  if (status === 'SUCCEEDED') return 3;
  if (status === 'QUEUED') return 0;
  if (status === 'ADMITTED') return 1;
  if (status === 'RECOVERING') return 1; // 다른 GPU에서 마지막 체크포인트부터 다시 시작한다
  if (hasSteps) return progress.step >= progress.totalSteps ? 3 : 2;
  if (status === 'RUNNING' || status === 'ADMITTED') return 1;
  return status === 'FAILED' && job.cluster ? 1 : 0; // 클러스터까지 갔다면 GPU 준비 중에 실패한 것이다
}

export function runProgress(job: Job) {
  const complete = job.status === 'SUCCEEDED';
  const failed = job.status === 'FAILED';
  const cancelled = job.status === 'CANCELLED' || job.status === 'STOPPING';
  const active = activeStage(job);
  const { progress } = job;
  // 100%는 JobSet이 실제로 완료됐을 때만 보여 준다. 마지막 step 뒤에도 저장이 남아 있을 수 있다.
  const ratio = progress && progress.totalSteps > 0 ? Math.floor((progress.step / progress.totalSteps) * 100) : 0;
  // Preparation shows 0%; saved steps remain available for a later resume.
  const beforeLearning = job.status === 'QUEUED' || job.status === 'ADMITTED' || job.status === 'RECOVERING' || (job.status === 'RUNNING' && active < 2);
  const percent = complete ? 100 : beforeLearning ? 0 : Math.min(99, ratio);
  const stages = LABELS.map((label, i) => ({
    label,
    state: complete || i < active ? 'done' : i > active ? 'waiting' : failed ? 'error' : cancelled ? 'stopped' : 'active',
  }));
  const headline = complete
    ? '학습이 완료됐어요'
    : failed
      ? '학습 중 문제가 발생했어요'
      : job.status === 'STOPPING'
        ? '학습을 중단하고 있어요'
      : cancelled
        ? '학습이 중단됐어요'
        : job.status === 'RECOVERING'
          ? '다른 GPU로 옮겨 이어서 학습할 준비를 하고 있어요'
          : active === 0
        ? '실행 순서를 기다리고 있어요'
        : active === 1
          ? 'GPU를 준비하고 있어요'
          : active === 2
            ? '모델을 학습하고 있어요'
            : '결과를 저장하고 있어요';
  return { percent, active, stages, headline, complete, interrupted: failed || cancelled };
}

// API에 따로 없어 total_steps ÷ epochs로 구한다. max_steps로 잘렸으면 이 계산이 맞지 않는다.
export function stepsPerEpoch(job: Job): number | null {
  const total = job.progress?.totalSteps;
  const cfg = job.config;
  if (!total || !cfg || cfg.max_steps !== null) return null;
  return total / cfg.epochs;
}

// 장애 중 진행률 유지 (GPU-327). Backend는 최신 세대의 진행률만 주는데(Data v_job_status), 장애로 새 세대가
// 만들어지면 그 세대가 첫 step을 보내기 전까지 step · totalSteps가 비어 화면이 0%로 떨어진다.
// 마지막으로 본 step을 학습마다 기억해 두었다가, 새 세대가 복원한 step부터 진행률을 보낼 때까지 그 값을 보여 준다.
const HELD_KEY = 'devoops.heldProgress.';
const held = new Map<string, Progress>();

function readHeld(id: string): Progress | undefined {
  const hit = held.get(id);
  if (hit) return hit;
  try {
    const raw = localStorage.getItem(HELD_KEY + id);
    if (!raw) return undefined;
    const p = JSON.parse(raw) as Progress;
    held.set(id, p);
    return p;
  } catch {
    return undefined;
  }
}

function writeHeld(id: string, p: Progress) {
  held.set(id, p);
  try { localStorage.setItem(HELD_KEY + id, JSON.stringify(p)); } catch { /* 새로 고침하면 잊을 뿐 화면은 그대로 동작한다. */ }
}

export function holdProgress(job: Job): Job {
  const p = job.progress;
  if (p && p.totalSteps > 0) {
    writeHeld(job.id, p);
    return job;
  }
  const last = readHeld(job.id);
  if (!last) return job;
  return { ...job, progress: { ...last, lastCheckpointStep: p?.lastCheckpointStep || last.lastCheckpointStep, held: true } };
}

export function forgetHeldProgress(id: string) {
  held.delete(id);
  try { localStorage.removeItem(HELD_KEY + id); } catch { /* 없어도 된다. */ }
}
