import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecoveryCriteriaPage } from './RecoveryCriteriaPage';
import { appliesTo, expiry, type AdminCriterion } from './recoveryCriteria';

const base: AdminCriterion = {
  key: 'recovery.straggler_policy', title: '스트래글러 자동 이전',
  baseline: '느려진 상태가 180초 이상', candidate: '느려진 상태가 120초 이상',
  state: 'ok', enabled: true, testNames: ['straggler-v2'], rollout: 0,
  createdAt: '2026-12-18T00:50:40Z', expiresAt: '2027-01-27T00:50:40Z',
  events: [{ type: 'feature-strategy-update', by: 'admin-page', at: '2026-12-18T01:30:00Z' }],
};

function serve(first: AdminCriterion, onPatch?: (body: unknown) => AdminCriterion | Response) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const out = onPatch?.(JSON.parse(String(init.body)));
      return out instanceof Response ? out : Response.json(out);
    }
    return Response.json({ status: 'available', unleashUrl: 'http://172.30.0.21:30881', criteria: [first] });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('appliesTo · expiry (ADR-55)', () => {
  it('says who gets the new criterion', () => {
    expect(appliesTo({ enabled: false, testNames: ['a'], rollout: 50 })).toBe('꺼짐: 모든 작업이 기존 기준입니다.');
    expect(appliesTo({ enabled: true, testNames: ['a'], rollout: 0 })).toBe('시험 작업(a)가 신규 기준, 나머지는 기존 기준입니다.');
    expect(appliesTo({ enabled: true, testNames: ['a'], rollout: 30 })).toContain('시험 작업(a) + 일반 작업 30%');
    expect(appliesTo({ enabled: true, testNames: [], rollout: 100 })).toBe('모든 작업이 신규 기준입니다.');
    expect(appliesTo({ enabled: true, testNames: [], rollout: 0 })).toContain('대상이 없어');
  });
  it('counts down to the 40-day retirement', () => {
    const now = Date.parse('2026-12-18T00:00:00Z');
    expect(expiry('2027-01-27T00:50:40Z', now)).toEqual({ tone: 'ok', text: '만료까지 41일' });
    expect(expiry('2026-12-22T00:00:00Z', now)?.tone).toBe('soon');
    expect(expiry('2026-12-15T00:00:00Z', now)?.text).toContain('3일 지남');
  });
});

describe('RecoveryCriteriaPage (GPU-438)', () => {
  it('shows the criterion and applies a rollout', async () => {
    const fetch = serve(base, (body) => ({ ...base, ...(body as object) }));
    render(<RecoveryCriteriaPage />);
    const card = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(card).toHaveTextContent('켜짐');
    expect(card).toHaveTextContent('120초 이상');
    expect(card).toHaveTextContent('시험 작업(straggler-v2)가 신규 기준');
    expect(within(card).getByRole('list', { name: '시험 라벨 목록' })).toHaveTextContent('straggler-v2');

    await userEvent.click(within(card).getByRole('button', { name: '50%' }));
    expect(card).toHaveTextContent('적용하면 다음 판단부터 시험 작업(straggler-v2) + 일반 작업 50%');
    await userEvent.click(within(card).getByRole('button', { name: '비율 적용' }));
    expect(fetch).toHaveBeenCalledWith('/api/admin/recovery-criteria/recovery.straggler_policy',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ rollout: 50 }) }));
    expect(await within(card).findByText(/일반 작업 50%가 신규 기준/)).toBeInTheDocument();
  });

  it('adds and removes test labels', async () => {
    const bodies: unknown[] = [];
    serve(base, (body) => { bodies.push(body); return { ...base, ...(body as object) }; });
    render(<RecoveryCriteriaPage />);
    const card = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.type(within(card).getByRole('textbox', { name: '추가할 시험 이름' }), 'straggler-v3');
    await userEvent.click(within(card).getByRole('button', { name: '시험 라벨 추가' }));
    expect(await within(card).findByText('straggler-v3')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'straggler-v2 빼기' }));
    expect(bodies).toEqual([{ testNames: ['straggler-v2', 'straggler-v3'] }, { testNames: ['straggler-v3'] }]);

    await userEvent.type(within(card).getByRole('textbox', { name: '추가할 시험 이름' }), 'Bad Name');
    await userEvent.click(within(card).getByRole('button', { name: '시험 라벨 추가' }));
    expect(within(card).getByRole('alert')).toHaveTextContent('소문자');
    expect(bodies).toHaveLength(2);
  });

  it('asks before turning a criterion off and shows permission errors', async () => {
    const bodies: unknown[] = [];
    serve(base, (body) => { bodies.push(body); return bodies.length === 1 ? Response.json({ error: 'x' }, { status: 403 }) : { ...base, enabled: false }; });
    render(<RecoveryCriteriaPage />);
    const card = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.click(within(card).getByRole('button', { name: '되돌리기 (끄기)' }));
    expect(bodies).toHaveLength(0);
    await userEvent.click(within(card).getByRole('button', { name: '되돌리기 확정' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('write 권한');
    await userEvent.click(within(card).getByRole('button', { name: '되돌리기 확정' }));
    expect(await within(card).findByText('꺼짐: 모든 작업이 기존 기준입니다.')).toBeInTheDocument();
    expect(bodies).toEqual([{ enabled: false }, { enabled: false }]);
  });

  it('does not offer controls for a misconfigured flag', async () => {
    serve({ ...base, state: 'misconfigured', problem: 'ADR-55 형식이 아닌 전략이 있습니다' });
    render(<RecoveryCriteriaPage />);
    const card = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(card).toHaveTextContent('설정 확인 필요');
    expect(within(card).queryByRole('button', { name: '비율 적용' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Unleash 화면' })).toHaveAttribute('href', 'http://172.30.0.21:30881');
  });

  it('says when the backend has no Unleash admin token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ status: 'disabled', criteria: [] })));
    render(<RecoveryCriteriaPage />);
    expect(await screen.findByRole('note')).toHaveTextContent('관리 토큰이 설정되지 않아');
  });
});
