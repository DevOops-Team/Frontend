// GPU-438 · GPU-439 · ADR-55: Admin 「복구 판단 기준」 페이지의 타입과 규칙.
// 플래그 하나 = 판단 하나, 기준 여러 개(if / else if / else). 대상(탭)마다 rollout%가 고른 기준을 1/n씩 받고,
// 실제 배포의 나머지는 baseline, 장애 테스트의 나머지는 실제 배포 설정을 따른다 (Unleash 전략 순서).
export type CriterionState = 'ok' | 'misconfigured' | 'missing_flag' | 'missing_text';
export type Tab = 'test' | 'production';
export const BASELINE = 'baseline';
export interface FlagEvent { type: string; by: string; at: string }
export interface CriterionOption { name: string; label: string; text: string }
export interface Audience { rollout: number; selected: string[]; testNames?: string[] }
export interface AdminCriterion {
  key: string; title?: string; options: CriterionOption[];
  state: CriterionState; problem?: string; enabled: boolean;
  test: Audience; production: Audience;
  createdAt?: string; expiresAt?: string; events: FlagEvent[];
}
export interface AdminCriteria { status: 'available' | 'disabled'; unleashUrl?: string; criteria: AdminCriterion[] }

// 적용 전 고친 값. 없는 필드는 서버 값 그대로.
export interface Draft { enabled?: boolean; test?: Partial<Audience>; production?: Partial<Audience> }
export interface AudienceChange { rollout?: number; selected?: string[]; testNames?: string[] }
export interface CriterionChange { key: string; enabled?: boolean; test?: AudienceChange; production?: AudienceChange }

function validAudience(a: unknown, test: boolean): boolean {
  const v = a as Audience | null;
  return !!v && typeof v.rollout === 'number' && Array.isArray(v.selected) && (!test || v.testNames === undefined || Array.isArray(v.testNames));
}

export function validCriteria(v: unknown): v is AdminCriteria {
  const d = v as AdminCriteria | null;
  return !!d && (d.status === 'available' || d.status === 'disabled') && Array.isArray(d.criteria)
    && d.criteria.every((c) => typeof c.key === 'string' && Array.isArray(c.options) && Array.isArray(c.events)
      && validAudience(c.test, true) && validAudience(c.production, false));
}

// 서버 값 + 고친 값.
export function effective(c: AdminCriterion, d: Draft | undefined): AdminCriterion {
  if (!d) return c;
  return { ...c, enabled: d.enabled ?? c.enabled, test: { ...c.test, ...d.test }, production: { ...c.production, ...d.production } };
}

const sameSet = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x));

function audienceChange(server: Audience, next: Audience, test: boolean): AudienceChange | undefined {
  const ch: AudienceChange = {};
  if (next.rollout !== server.rollout) ch.rollout = next.rollout;
  if (!sameSet(next.selected, server.selected)) ch.selected = next.selected;
  if (test && !sameSet(next.testNames, server.testNames)) ch.testNames = next.testNames ?? [];
  return Object.keys(ch).length ? ch : undefined;
}

// 서버 값과 다른 필드만 담은 변경. 다른 게 없으면 null.
export function changeOf(c: AdminCriterion, d: Draft | undefined): CriterionChange | null {
  if (!d) return null;
  const next = effective(c, d);
  const ch: CriterionChange = { key: c.key };
  if (next.enabled !== c.enabled) ch.enabled = next.enabled;
  const test = audienceChange(c.test, next.test, true);
  const production = audienceChange(c.production, next.production, false);
  if (test) ch.test = test;
  if (production) ch.production = production;
  return Object.keys(ch).length > 1 ? ch : null;
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

// 기준별 몫(%). 고른 기준이 rollout을 1/n씩 나누고, 실제 배포의 나머지는 baseline 몫이다.
// 아무것도 안 골랐으면 서버가 baseline만 남긴다.
export function shares(a: Audience, tab: Tab): { name: string; share: number }[] {
  const selected = a.selected.length ? a.selected : [BASELINE];
  const each = a.rollout / selected.length;
  const out = selected.map((name) => ({ name, share: each }));
  if (tab === 'production' && a.rollout < 100) {
    const base = out.find((s) => s.name === BASELINE);
    if (base) base.share += 100 - a.rollout; else out.unshift({ name: BASELINE, share: 100 - a.rollout });
  }
  return out.filter((s) => s.share > 0);
}

// 이 탭에서 누가 어떤 기준을 받는지 한 문장으로.
export function summary(c: AdminCriterion, tab: Tab): string {
  if (!c.enabled) return '꺼짐: 모든 작업이 기존 기준입니다.';
  const label = (n: string) => c.options.find((o) => o.name === n)?.label ?? n;
  const a = c[tab];
  const parts = shares(a, tab).map((s) => `${label(s.name)} ${pct(s.share)}`).join(' · ');
  if (tab === 'production') return `일반 작업: ${parts || `${label(BASELINE)} 100%`}`;
  const names = a.testNames ?? [];
  if (names.length === 0) return '시험 이름이 없어 장애 테스트 대상이 없습니다.';
  const rest = a.rollout < 100 ? ` · 나머지 ${pct(100 - a.rollout)}는 실제 배포 설정` : '';
  return `시험 작업(${names.join(', ')}): ${parts}${rest}`;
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
