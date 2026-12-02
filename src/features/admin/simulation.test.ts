import { describe, expect, it } from 'vitest';
import { snapshot, stages } from './simulation';

describe('관리자 복구 시나리오', () => {
  it('HOLD 중 자원을 반환하고 외부 조치 감지 후 자동 재개한다', () => {
    expect(snapshot(0).jobs[0].status).toBe('RUNNING');
    expect(snapshot(2).jobs[0].status).toBe('HOLD');
    expect(snapshot(2).allocated).toBe(4);
    expect(snapshot(4).jobs[0].status).toBe('RUNNING');
    expect(snapshot(4).allocated).toBe(8);
    expect(snapshot(5).jobs[0].status).toBe('SUCCEEDED');
  });
  it('모든 단계에서 Node 할당과 전체 할당이 일치한다', () => {
    stages.forEach((_, i) => {
      const s = snapshot(i);
      expect(s.nodes.reduce((sum, n) => sum + n.used, 0)).toBe(s.allocated);
      expect(s.available + s.allocated + s.unavailable).toBe(s.total);
      s.nodes.forEach(n => expect(n.used).toBeLessThanOrEqual(n.capacity));
    });
  });
});
