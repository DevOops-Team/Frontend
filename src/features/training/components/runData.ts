import { useEffect, useState } from 'react';
import { errorMessage, jobLoss, listCheckpoints } from '../api';
import type { Checkpoint, LossHistory } from '../types';

// 학습 화면이 30초마다 다시 읽는 두 가지: loss 곡선(GPU-367)과 승인된 체크포인트(GPU-369).
// 그래프와 체크포인트 카드가 같은 값을 쓰도록 RunOverview가 한 번만 읽는다.

// 학습 중에는 30초마다 다시 읽는다. 지표는 15초마다 수집되고 그래프는 추세만 보면 된다.
export const LOSS_POLL_MS = 30_000;

export interface LossState { history: LossHistory | null; error: string }

/** loss 곡선을 읽는다. 학습 중이면 30초마다 다시 읽는다. 그래프와 체크포인트 목록이 같이 쓴다. */
export function useLossHistory(jobId: string, live: boolean): LossState {
  const [state, setState] = useState<LossState & { jobId: string }>({ jobId, history: null, error: '' });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const history = await jobLoss(jobId);
        if (alive) setState({ jobId, history, error: '' });
      } catch (e) {
        if (alive) setState((s) => ({ ...s, jobId, error: errorMessage(e) }));
      }
      if (alive && live) timer = setTimeout(() => { void load(); }, LOSS_POLL_MS);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId, live]);
  return state.jobId === jobId ? state : { history: null, error: '' };
}

// 체크포인트는 수 분 간격으로 승인되므로 loss와 같이 30초마다 다시 읽는다.
export const CHECKPOINT_POLL_MS = 30_000;

export interface CheckpointsState { list: Checkpoint[] | null; error: string; reload: () => void }

/** 승인된 체크포인트 목록. 학습 중이면 30초마다 다시 읽는다. */
export function useCheckpoints(jobId: string, live: boolean): CheckpointsState {
  const [state, setState] = useState<{ jobId: string; list: Checkpoint[] | null; error: string }>({ jobId, list: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const { checkpoints } = await listCheckpoints(jobId);
        if (alive) setState({ jobId, list: checkpoints ?? [], error: '' });
      } catch (e) {
        if (alive) setState((s) => ({ jobId, list: s.jobId === jobId ? s.list : null, error: errorMessage(e) }));
      }
      if (alive && live) timer = setTimeout(() => { void load(); }, CHECKPOINT_POLL_MS);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId, live, attempt]);
  const mine = state.jobId === jobId ? state : { list: null, error: '' };
  return { ...mine, reload: () => { setState({ jobId, list: null, error: '' }); setAttempt((n) => n + 1); } };
}

