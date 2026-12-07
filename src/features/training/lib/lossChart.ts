// 학습 화면 step-loss 그래프 계산 (GPU-367). 그리기는 components/LossChart.tsx.
import type { Checkpoint, LossPoint } from '../types';

/** min~max를 덮는 눈금. 간격은 1 · 2 · 5 × 10^k 중 (범위 / count) 이상인 가장 작은 값. */
export function niceTicks(min: number, max: number, count: number): number[] {
  if (max <= min) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * (1 - 1e-9)) ?? 10 * mag;
  const digits = Math.max(0, -Math.floor(Math.log10(step)));
  const lo = Math.floor(min / step + 1e-9), hi = Math.ceil(max / step - 1e-9);
  const ticks: number[] = [];
  for (let i = lo; i <= hi; i++) ticks.push(Number((i * step).toFixed(digits)));
  return ticks;
}

/** y축 범위: loss 범위를 덮는 바깥 눈금. */
export function lossDomain(points: LossPoint[]): [number, number] {
  const ls = points.map((p) => p.loss);
  const ticks = niceTicks(Math.min(...ls), Math.max(...ls), 4);
  return [ticks[0], ticks[ticks.length - 1]];
}

/** step에 가장 가까운 점 (points는 step 순). 없으면 -1. loss 점과 체크포인트에 같이 쓴다. */
export function nearestIndex(points: readonly { step: number }[], step: number): number {
  if (points.length === 0) return -1;
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].step < step) lo = mid + 1; else hi = mid;
  }
  return lo > 0 && step - points[lo - 1].step <= points[lo].step - step ? lo - 1 : lo;
}

/** 축 눈금용 짧은 step: 20000 → 20k, 2500 → 2.5k. */
export function formatStep(n: number): string {
  const short = (v: number, unit: string) => `${Number(v.toFixed(1))}${unit}`;
  if (Math.abs(n) >= 1e6) return short(n / 1e6, 'M');
  if (Math.abs(n) >= 1e3) return short(n / 1e3, 'k');
  return String(n);
}

/** 체크포인트를 가리키는 키 (세대가 달라도 step이 같을 수 있어 둘 다 쓴다). */
export const checkpointKey = (c: Pick<Checkpoint, 'generation' | 'step'>) => `${c.generation}-${c.step}`;

/** 체크포인트 step의 loss 이동평균: 곡선 범위 안이면 가장 가까운 점의 값, 밖이면 null (GPU-369). */
export function lossAt(points: LossPoint[], step: number): number | null {
  if (points.length === 0 || step < points[0].step || step > points[points.length - 1].step) return null;
  return points[nearestIndex(points, step)].loss;
}

/** loss가 가장 낮은 체크포인트의 키. loss를 아는 체크포인트가 2개 미만이면 null (비교할 것이 없다). */
export function lowestLossKey(points: LossPoint[], checkpoints: Checkpoint[]): string | null {
  let best: string | null = null, bestLoss = Infinity, known = 0;
  for (const c of checkpoints) {
    const l = lossAt(points, c.step);
    if (l === null) continue;
    known++;
    if (l < bestLoss) { bestLoss = l; best = checkpointKey(c); }
  }
  return known >= 2 ? best : null;
}
