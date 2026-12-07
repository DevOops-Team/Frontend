import { describe, expect, it } from 'vitest';
import { checkpointKey, formatStep, lossAt, lossDomain, lowestLossKey, nearestIndex, niceTicks } from './lossChart';
import type { Checkpoint } from '../types';

describe('niceTicks', () => {
  it('steps by 1 · 2 · 5 × 10^k and covers the range', () => {
    expect(niceTicks(9.2, 14.6, 4)).toEqual([8, 10, 12, 14, 16]);
    expect(niceTicks(0, 31012, 4)).toEqual([0, 10000, 20000, 30000, 40000]);
    expect(niceTicks(0.31, 0.58, 4)).toEqual([0.3, 0.4, 0.5, 0.6]);
  });

  it('widens a flat range instead of dividing by zero', () => {
    expect(niceTicks(5, 5, 4)).toEqual([4, 4.5, 5, 5.5, 6]);
  });
});

describe('lossDomain', () => {
  it('is the outer ticks of the loss range', () => {
    expect(lossDomain([{ step: 1, loss: 23.07 }, { step: 2, loss: 9.54 }])).toEqual([5, 25]);
  });
});

describe('nearestIndex', () => {
  const pts = [{ step: 100, loss: 1 }, { step: 200, loss: 1 }, { step: 400, loss: 1 }];
  it('finds the point closest to a step', () => {
    expect(nearestIndex(pts, 0)).toBe(0);
    expect(nearestIndex(pts, 149)).toBe(0);
    expect(nearestIndex(pts, 151)).toBe(1);
    expect(nearestIndex(pts, 310)).toBe(2);
    expect(nearestIndex(pts, 9999)).toBe(2);
  });
  it('is -1 without points', () => {
    expect(nearestIndex([], 10)).toBe(-1);
  });
});

describe('formatStep', () => {
  it('shortens thousands on the axis', () => {
    expect(formatStep(0)).toBe('0');
    expect(formatStep(500)).toBe('500');
    expect(formatStep(20000)).toBe('20k');
    expect(formatStep(2500)).toBe('2.5k');
    expect(formatStep(1_000_000)).toBe('1M');
  });
});

const ck = (generation: number, step: number): Checkpoint =>
  ({ generation, step, format: 'fsdp-dcp', worldSize: 2, sizeBytes: 1, approvedAt: '2026-12-07T00:00:00Z' });
const pts = [{ step: 100, loss: 5 }, { step: 200, loss: 3 }, { step: 300, loss: 4 }];

describe('checkpoint helpers (GPU-369)', () => {
  it('keys a checkpoint by generation and step', () => {
    expect(checkpointKey(ck(2, 500))).toBe('2-500');
  });

  it('reads the loss at the nearest point inside the curve only', () => {
    expect(lossAt(pts, 210)).toBe(3);
    expect(lossAt(pts, 300)).toBe(4);
    expect(lossAt(pts, 50)).toBeNull();
    expect(lossAt(pts, 301)).toBeNull();
    expect(lossAt([], 100)).toBeNull();
  });

  it('finds the checkpoint with the lowest loss when there is something to compare', () => {
    expect(lowestLossKey(pts, [ck(1, 100), ck(1, 200), ck(2, 300)])).toBe('1-200');
    expect(lowestLossKey(pts, [ck(1, 200), ck(1, 900)])).toBeNull(); // 900은 곡선 밖이라 비교 대상이 하나뿐
  });

  it('finds the nearest checkpoint by step', () => {
    expect(nearestIndex([ck(1, 100), ck(1, 500)], 320)).toBe(1);
  });
});
