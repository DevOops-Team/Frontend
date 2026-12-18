import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { RecoveryCriteria as Criteria } from '../types';
import { RecoveryCriteria } from './RecoveryCriteria';

function stub(body: unknown, status = 200) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); });

const straggler = {
  key: 'recovery.straggler_policy', title: '스트래글러 자동 이전',
  baseline: '느려진 상태가 180초 이상', candidate: '느려진 상태가 120초 이상',
} as const;

describe('RecoveryCriteria (ADR-55)', () => {
  it('names a criterion from the options list (GPU-439)', async () => {
    stub({
      jobId: 'j1', flagStatus: 'available', lastRecoveryStatus: 'available',
      flags: [{ key: straggler.key, title: straggler.title, assigned: 'fast', options: [
        { name: 'baseline', label: '180초 (기존)', text: '180초 이상' },
        { name: 'candidate', label: '120초', text: '120초 이상' },
        { name: 'fast', label: '60초', text: '60초 이상' }] }],
      lastRecovery: { recoveryId: 'e1', criteria: { [straggler.key]: 'baseline' } },
    } satisfies Criteria);
    render(<RecoveryCriteria jobId="j1" live={false} />);
    const item = within(await screen.findByRole('list', { name: '기준별 배정' })).getByRole('listitem');
    expect(item).toHaveTextContent('60초 (기준 3)');
    expect(item).toHaveTextContent('60초 이상');
    expect(item).toHaveTextContent('실제 복구에 쓴 기준은 「180초 (기존)」입니다.');
  });

  it('shows the assigned criterion and the one the last recovery used', async () => {
    const body: Criteria = {
      jobId: 'j1', testName: 'straggler-v2', flagStatus: 'available',
      flags: [{ ...straggler, assigned: 'candidate' }],
      lastRecoveryStatus: 'available', lastRecovery: { recoveryId: 'e1', criteria: { [straggler.key]: 'candidate' } },
    };
    const fetch = stub(body);
    render(<RecoveryCriteria jobId="j1" live={false} />);
    const item = within(await screen.findByRole('list', { name: '기준별 배정' })).getByRole('listitem');
    expect(fetch).toHaveBeenCalledWith('/api/jobs/j1/recovery-criteria');
    expect(screen.getByText('straggler-v2')).toBeInTheDocument();
    expect(item).toHaveTextContent('스트래글러 자동 이전');
    expect(item).toHaveTextContent('배정된 기준신규 기준');
    expect(item).toHaveTextContent('120초 이상');
    expect(item).toHaveTextContent('마지막 복구에 쓴 기준신규 기준');
  });

  it('says the actual recovery wins when the assignment changed since', async () => {
    stub({
      jobId: 'j1', flagStatus: 'available', flags: [{ ...straggler, assigned: 'baseline' }],
      lastRecoveryStatus: 'available', lastRecovery: { recoveryId: 'e1', criteria: { [straggler.key]: 'candidate' } },
    } satisfies Criteria);
    render(<RecoveryCriteria jobId="j1" live={false} />);
    expect(await screen.findByText(/실제 복구에 쓴 기준은 「신규 기준」/)).toBeInTheDocument();
  });

  it('explains baseline when the flag server is down and when there was no recovery', async () => {
    stub({
      jobId: 'j1', flagStatus: 'unavailable', flags: [{ ...straggler, assigned: 'baseline' }], lastRecoveryStatus: 'no_recovery',
    } satisfies Criteria);
    render(<RecoveryCriteria jobId="j1" live={false} />);
    expect(await screen.findByText(/플래그 서버가 응답하지 않아/)).toBeInTheDocument();
    expect(screen.getByText('아직 자동 복구가 없었습니다.')).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('배정된 기준기존 기준');
  });
});
