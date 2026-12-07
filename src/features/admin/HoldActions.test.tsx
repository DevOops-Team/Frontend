import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { HoldActions } from './HoldActions';
import type { CurrentHold, HoldActionRequest, HoldRequestStatus } from './holdActionsApi';

const eventId = 'fault-original:1';
const url = '/api/admin/holds/fault-original%3A1';
const snapshot: CurrentHold = {
  sourceEventId: eventId, jobId: 'abc123', generation: 2, state: 'HOLD',
  stage: 'RECEIVED', reasonCode: 'old_placement_pending', holdRecordedAt: 1796620000,
  blockingEvidence: 'placement', availableActions: ['recheck_placement'],
};

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['recheck_placement', '배치 정보 다시 확인'],
  ['recheck_fault', '장애 증거 정정 요청'],
  ['recheck_init', 'init 실패 증거 다시 확인'],
] as const)('submits only the authorized %s action and shows broker acknowledgement', async (action, button) => {
  let latest: HoldRequestStatus | undefined;
  const requests: HoldActionRequest[] = [];
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      expect(path).toBe(url + '/requests');
      expect(new Headers(init.headers).has('Authorization')).toBe(false);
      const request = JSON.parse(String(init.body)) as HoldActionRequest;
      requests.push(request);
      latest = { requestId: request.requestId, action, state: 'published' };
      return Response.json(latest, { status: 202 });
    }
    expect(path).toBe(url);
    return Response.json({ ...snapshot, availableActions: [action], latestRequest: latest });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();

  render(<HoldActions sourceEventId={eventId} />);
  await user.click(await screen.findByRole('button', { name: button }));

  expect(requests).toEqual([{
    requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
    action, generation: snapshot.generation, reasonCode: snapshot.reasonCode, holdRecordedAt: snapshot.holdRecordedAt,
  }]);
  expect(await screen.findByText('Kafka 전송 확인 · 증거 결과 대기')).toBeInTheDocument();
  expect(screen.getByText('현재 HOLD')).toBeInTheDocument();
  const lockedButton = screen.getByRole('button', { name: button });
  expect(lockedButton).toHaveAttribute('aria-disabled', 'true');
  await user.click(lockedButton);
  expect(requests).toHaveLength(1);
});

it('requires a verification note for an after-repair request', async () => {
  let latest: HoldRequestStatus | undefined;
  const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      return Response.json({ ...snapshot, reasonCode: 'config_mismatch', availableActions: ['recheck_after_repair'], latestRequest: latest });
    }
    const body = JSON.parse(String(init.body)) as HoldActionRequest;
    expect(body.note).toBe('권한 수정 후 같은 학습 역할로 다운로드 확인');
    latest = { requestId: body.requestId, action: 'recheck_after_repair', state: 'accepted' };
    return Response.json(latest, { status: 202 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<HoldActions sourceEventId={eventId} />);

  const submit = await screen.findByRole('button', { name: '수정 후 재검토 요청' });
  expect(submit).toHaveAttribute('aria-disabled', 'true');
  await user.type(screen.getByRole('textbox', { name: '수정·검증 내용' }), '권한 수정 후 같은 학습 역할로 다운로드 확인');
  await user.click(submit);
  expect(await screen.findByText('요청 접수')).toBeInTheDocument();
  expect(submit).toHaveAttribute('aria-disabled', 'true');
});

it('reuses the request ID after an ambiguous network failure', async () => {
  const sent: HoldActionRequest[] = [];
  const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json(snapshot);
    sent.push(JSON.parse(String(init.body)) as HoldActionRequest);
    if (sent.length === 1) throw new Error('네트워크 연결 실패');
    return Response.json({ requestId: sent[1].requestId, action: sent[1].action, state: 'published' }, { status: 202 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<HoldActions sourceEventId={eventId} />);
  const submit = await screen.findByRole('button', { name: '배치 정보 다시 확인' });
  await user.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('네트워크 연결 실패');
  await user.click(submit);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(sent[0]);
});

it.each([
  [401, /운영자 인증이 필요합니다/],
  [503, /조치 API가 아직 활성화되지 않았습니다/],
] as const)('shows a disabled placement action before HOLD controls are available (%s)', async (status, message) => {
  const fetchMock = vi.fn(async () => Response.json({}, { status }));
  vi.stubGlobal('fetch', fetchMock);
  render(<HoldActions sourceEventId={eventId} historyReason="old_placement_pending" />);

  const button = screen.getByRole('button', { name: '배치 정보 다시 확인' });
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(await screen.findByText(message)).toBeInTheDocument();
  await userEvent.click(button);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('uses the live allowed action when the historical reason differs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...snapshot, reasonCode: 'init_identity_missing', availableActions: ['recheck_init'],
  })));
  render(<HoldActions sourceEventId={eventId} historyReason="old_placement_pending" />);
  expect(screen.getByRole('button', { name: '배치 정보 다시 확인' })).toHaveAttribute('aria-disabled', 'true');
  const button = await screen.findByRole('button', { name: 'init 실패 증거 다시 확인' });
  expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(screen.queryByRole('button', { name: '배치 정보 다시 확인' })).not.toBeInTheDocument();
});
