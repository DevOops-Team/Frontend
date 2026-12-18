import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecoveryCriteriaPage } from './RecoveryCriteriaPage';
import { changeOf, expiry, shares, summary, type AdminCriterion } from './recoveryCriteria';

const base: AdminCriterion = {
  key: 'recovery.straggler_policy', title: '스트래글러 자동 이전',
  options: [
    { name: 'baseline', label: '180초 (기존)', text: '느려진 상태가 180초 이상' },
    { name: 'candidate', label: '120초', text: '느려진 상태가 120초 이상' },
    { name: 'fast', label: '60초', text: '느려진 상태가 60초 이상' },
  ],
  state: 'ok', enabled: true,
  test: { rollout: 100, selected: ['candidate'], testNames: ['straggler-v2'] },
  production: { rollout: 0, selected: ['candidate'] },
  createdAt: '2026-12-18T00:50:40Z', expiresAt: '2027-01-27T00:50:40Z',
  events: [{ type: 'feature-strategy-update', by: 'admin-page', at: '2026-12-18T01:30:00Z' }],
};

function serve(first: AdminCriterion, onApply?: (body: { changes: unknown[] }) => AdminCriterion | Response) {
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const out = onApply?.(JSON.parse(String(init.body)));
      return out instanceof Response ? out : Response.json({ status: 'available', criteria: [out] });
    }
    return Response.json({ status: 'available', unleashUrl: 'http://172.30.0.21:30881', criteria: [first] });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('shares · summary · changeOf (GPU-439)', () => {
  it('splits the rollout 1/n and gives the rest of production to baseline', () => {
    expect(shares({ rollout: 30, selected: ['candidate', 'fast'] }, 'production')).toEqual([
      { name: 'baseline', share: 70 }, { name: 'candidate', share: 15 }, { name: 'fast', share: 15 }]);
    expect(shares({ rollout: 100, selected: ['baseline', 'fast'] }, 'production')).toEqual([
      { name: 'baseline', share: 50 }, { name: 'fast', share: 50 }]);
    expect(shares({ rollout: 50, selected: [] }, 'test')).toEqual([{ name: 'baseline', share: 50 }]);
  });
  it('says who gets which criterion', () => {
    expect(summary(base, 'test')).toBe('시험 작업(straggler-v2): 120초 100%');
    expect(summary({ ...base, test: { ...base.test, rollout: 60, selected: ['candidate', 'fast'] } }, 'test'))
      .toBe('시험 작업(straggler-v2): 120초 30% · 60초 30% · 나머지 40%는 실제 배포 설정');
    expect(summary(base, 'production')).toBe('일반 작업: 180초 (기존) 100%');
    expect(summary({ ...base, test: { ...base.test, testNames: [] } }, 'test')).toContain('대상이 없습니다');
    expect(summary({ ...base, enabled: false }, 'production')).toBe('꺼짐: 모든 작업이 기존 기준입니다.');
  });
  it('sends only what differs', () => {
    expect(changeOf(base, { test: { selected: ['candidate'] } })).toBeNull();
    expect(changeOf(base, { production: { rollout: 20, selected: ['fast', 'candidate'] } }))
      .toEqual({ key: base.key, production: { rollout: 20, selected: ['fast', 'candidate'] } });
    expect(changeOf(base, { enabled: false, test: { testNames: [] } }))
      .toEqual({ key: base.key, enabled: false, test: { testNames: [] } });
  });
  it('counts down to the 40-day retirement', () => {
    const now = Date.parse('2026-12-18T00:00:00Z');
    expect(expiry('2027-01-27T00:50:40Z', now)).toEqual({ tone: 'ok', text: '만료까지 41일' });
    expect(expiry('2026-12-15T00:00:00Z', now)?.text).toContain('3일 지남');
  });
});

describe('RecoveryCriteriaPage (GPU-441)', () => {
  it('is read-only until 수정, and applies only after the confirmation', async () => {
    const bodies: { changes: unknown[] }[] = [];
    serve(base, (body) => { bodies.push(body); return { ...base, production: { rollout: 50, selected: ['candidate', 'fast'] }, test: { ...base.test, selected: ['fast'] } }; });
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(screen.getByRole('tab', { name: '장애 테스트' })).toHaveAttribute('aria-selected', 'true');
    expect(within(row).getByRole('radio', { name: '기준 3 60초' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /적용/ })).toBeNull();
    await userEvent.click(within(row).getByRole('button', { name: '상세설정' }));
    expect(within(row).queryByRole('slider', { name: '롤아웃 (%)' })).toBeNull(); // 장애 테스트에는 롤아웃 없음 (GPU-442)
    expect(within(row).queryByRole('textbox', { name: '추가할 시험 이름' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    expect(screen.getByRole('button', { name: '적용' })).toBeDisabled();
    await userEvent.click(within(row).getByRole('radio', { name: '기준 3 60초' }));
    // 하나만: 120초가 풀리고 60초만 고른 상태
    expect(within(row).getByRole('radio', { name: '기준 3 60초' })).toHaveAttribute('aria-checked', 'true');
    expect(within(row).getByRole('radio', { name: '기준 2 120초' })).toHaveAttribute('aria-checked', 'false');
    expect(row).toHaveTextContent('적용 전');

    await userEvent.click(screen.getByRole('tab', { name: /실제 배포/ }));
    const prod = screen.getByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.click(within(prod).getByRole('button', { name: '기준 3 60초' }));
    expect(within(prod).getByRole('button', { name: '상세설정' })).toHaveAttribute('aria-expanded', 'true'); // 탭을 바꿔도 열린 채
    expect(within(prod).getByRole('slider', { name: '롤아웃 (%)' })).toBeEnabled();
    await userEvent.click(within(prod).getByRole('button', { name: '50%' }));
    expect(prod).toHaveTextContent('1/2 · 25%');
    expect(screen.getByRole('tab', { name: /장애 테스트/ })).toHaveTextContent('1');

    await userEvent.click(screen.getByRole('button', { name: '적용 (1)' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('적용하시겠습니까?');
    expect(bodies).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: '확인' }));
    expect(bodies).toEqual([{ changes: [{ key: base.key,
      test: { selected: ['fast'] }, production: { rollout: 50, selected: ['candidate', 'fast'] } }] }]);
    expect(await screen.findByRole('button', { name: '수정' })).toBeEnabled();
    expect(within(screen.getByRole('region', { name: '스트래글러 자동 이전' })).getByRole('button', { name: '기준 3 60초' })).toBeDisabled(); // 실제 배포 탭은 여러 개 선택(버튼)
  });

  it('the dialog cancel keeps editing; 취소 drops the changes', async () => {
    const fetch = serve(base, () => base);
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    await userEvent.click(within(row).getByRole('radio', { name: '기준 1 180초 (기존)' }));
    await userEvent.click(screen.getByRole('button', { name: '적용 (1)' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '취소' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(row).toHaveTextContent('적용 전');
    await userEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(row).not.toHaveTextContent('적용 전');
    expect(screen.getByRole('button', { name: '수정' })).toBeInTheDocument();
  });

  it('edits test names and the flag switch in 상세설정', async () => {
    const bodies: { changes: unknown[] }[] = [];
    serve(base, (body) => { bodies.push(body); return { ...base, enabled: false }; });
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    await userEvent.click(within(row).getByRole('button', { name: '상세설정' }));
    await userEvent.type(within(row).getByRole('textbox', { name: '추가할 시험 이름' }), 'Bad Name');
    await userEvent.click(within(row).getByRole('button', { name: '시험 이름 추가' }));
    expect(within(row).getByRole('alert')).toHaveTextContent('소문자');
    await userEvent.clear(within(row).getByRole('textbox', { name: '추가할 시험 이름' }));
    await userEvent.type(within(row).getByRole('textbox', { name: '추가할 시험 이름' }), 'straggler-v3');
    await userEvent.click(within(row).getByRole('button', { name: '시험 이름 추가' }));
    await userEvent.click(within(row).getByRole('button', { name: 'straggler-v2 빼기' }));
    await userEvent.click(within(row).getByRole('checkbox', { name: '플래그 켜짐' }));
    await userEvent.click(screen.getByRole('button', { name: '적용 (1)' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
    expect(bodies).toEqual([{ changes: [{ key: base.key, enabled: false, test: { testNames: ['straggler-v3'] } }] }]);
  });

  it('keeps editing when applying fails', async () => {
    serve(base, () => Response.json({ error: 'x' }, { status: 403 }));
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    await userEvent.click(within(row).getByRole('radio', { name: '기준 1 180초 (기존)' }));
    await userEvent.click(screen.getByRole('button', { name: '적용 (1)' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
    expect(await screen.findByText(/write 권한/)).toBeInTheDocument();
    expect(row).toHaveTextContent('적용 전');
    expect(screen.getByRole('button', { name: '적용 (1)' })).toBeInTheDocument();
  });

  it('a test-tab choice sends rollout 100 when the flag had less (GPU-442)', async () => {
    const bodies: { changes: unknown[] }[] = [];
    const legacy = { ...base, test: { rollout: 40, selected: ['candidate', 'fast'], testNames: ['straggler-v2'] } };
    serve(legacy, (body) => { bodies.push(body); return { ...legacy, test: { ...legacy.test, rollout: 100, selected: ['baseline'] } }; });
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(within(row).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    await userEvent.click(within(row).getByRole('radio', { name: '기준 1 180초 (기존)' }));
    await userEvent.click(screen.getByRole('button', { name: '적용 (1)' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
    expect(bodies).toEqual([{ changes: [{ key: base.key, test: { rollout: 100, selected: ['baseline'] } }] }]);
  });

  it('has no explanatory copy', async () => {
    serve(base);
    render(<RecoveryCriteriaPage />);
    await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(document.body).not.toHaveTextContent(/ADR-55|검증|1\/n씩|반영되고|실제 배포 설정을 따릅니다/);
  });

  it('does not offer controls for a misconfigured flag', async () => {
    serve({ ...base, state: 'misconfigured', problem: 'ADR-55 형식이 아닌 전략이 있습니다' });
    render(<RecoveryCriteriaPage />);
    const row = await screen.findByRole('region', { name: '스트래글러 자동 이전' });
    expect(row).toHaveTextContent('설정 확인 필요');
    expect(screen.getByRole('button', { name: '수정' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: '상세설정' })).toBeDisabled();
  });

  it('says when the backend has no Unleash admin token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ status: 'disabled', criteria: [] })));
    render(<RecoveryCriteriaPage />);
    expect(await screen.findByRole('note')).toHaveTextContent('관리 토큰이 설정되지 않아');
  });
});
