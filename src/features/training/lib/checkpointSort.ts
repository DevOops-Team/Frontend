import type { Checkpoint, LossPoint } from '../types';
import { lossAt } from './lossChart';

export type CheckpointTimeOrder = 'recent' | 'oldest';
export type CheckpointLossOrder = 'none' | 'asc' | 'desc';

export function orderCheckpoints(checkpoints: Checkpoint[], points: LossPoint[], timeOrder: CheckpointTimeOrder, lossOrder: CheckpointLossOrder): Checkpoint[] {
  const date = (checkpoint: Checkpoint) => {
    const value = Date.parse(checkpoint.approvedAt);
    return Number.isFinite(value) ? value : 0;
  };
  const byTime = (a: Checkpoint, b: Checkpoint) => {
    const difference = date(a) - date(b) || a.generation - b.generation || a.step - b.step;
    return timeOrder === 'recent' ? -difference : difference;
  };
  const value = (checkpoint: Checkpoint) => {
    const loss = lossAt(points, checkpoint.step);
    return loss !== null && Number.isFinite(loss) ? loss : null;
  };
  return [...checkpoints].sort((a, b) => {
    if (lossOrder !== 'none') {
      const left = value(a), right = value(b);
      if (left === null && right !== null) return 1;
      if (right === null && left !== null) return -1;
      if (left !== null && right !== null && left !== right) return lossOrder === 'asc' ? left - right : right - left;
    }
    return byTime(a, b);
  });
}
