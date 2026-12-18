// GPU-438 · ADR-55: Admin 「복구 판단 기준」 페이지의 타입과 문장 규칙.
export type CriterionState = 'ok' | 'misconfigured' | 'missing_flag' | 'missing_text';
export interface FlagEvent { type: string; by: string; at: string }
export interface AdminCriterion {
  key: string; title?: string; baseline?: string; candidate?: string;
  state: CriterionState; problem?: string;
  enabled: boolean; testNames: string[]; rollout: number;
  createdAt?: string; expiresAt?: string; events: FlagEvent[];
}
export interface AdminCriteria { status: 'available' | 'disabled'; unleashUrl?: string; criteria: AdminCriterion[] }
export type CriterionUpdate = Partial<Pick<AdminCriterion, 'enabled' | 'testNames' | 'rollout'>>;

export function validCriteria(v: unknown): v is AdminCriteria {
  const d = v as AdminCriteria | null;
  return !!d && (d.status === 'available' || d.status === 'disabled') && Array.isArray(d.criteria)
    && d.criteria.every((c) => typeof c.key === 'string' && Array.isArray(c.testNames) && typeof c.rollout === 'number' && Array.isArray(c.events));
}

// 지금 이 설정이면 누가 신규 기준을 받는지 한 문장으로.
export function appliesTo(c: Pick<AdminCriterion, 'enabled' | 'testNames' | 'rollout'>): string {
  if (!c.enabled) return '꺼짐: 모든 작업이 기존 기준입니다.';
  if (c.rollout >= 100) return '모든 작업이 신규 기준입니다.';
  const parts: string[] = [];
  if (c.testNames.length > 0) parts.push(`시험 작업(${c.testNames.join(', ')})`);
  if (c.rollout > 0) parts.push(`일반 작업 ${c.rollout}%`);
  return parts.length === 0 ? '켜져 있지만 대상이 없어 모든 작업이 기존 기준입니다.' : `${parts.join(' + ')}가 신규 기준, 나머지는 기존 기준입니다.`;
}

const DAY = 24 * 60 * 60 * 1000;

// ADR-55 6절: 만든 지 40일이면 폐기, 그날부터 7일 안에 정리.
export function expiry(expiresAt: string | undefined, now: number) {
  if (!expiresAt) return null;
  const left = Math.ceil((Date.parse(expiresAt) - now) / DAY);
  const tone = left <= 0 ? 'expired' : left <= 7 ? 'soon' : 'ok';
  const text = left <= 0 ? `만료 ${-left}일 지남 · 7일 안에 폐기 (ADR-55 6절)` : `만료까지 ${left}일`;
  return { tone, text };
}
