import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { HoldActions } from './HoldActions';
import type { CurrentHold, HoldActionRequest } from './holdActionsApi';

const id = 'vpn-original';
const state: CurrentHold = {
  sourceEventId: id, jobId: 'job', generation: 1, state: 'HOLD', stateVersion: 7,
  stage: 'HOLD', reasonCode: 'collector_unhealthy', holdRecordedAt: 100,
  availableActions: ['recheck_vpn'], projectionFresh: true,
  serviceInterruption: { kind: 'vpn', blocked: true },
};
const oldID = '11111111-1111-4111-8111-111111111111';
afterEach(() => vi.unstubAllGlobals());

it('uses the existing HOLD API with the original generation and audit note', async () => {
  const requests: HoldActionRequest[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    expect(path).toBe(`/api/admin/holds/${id}${init?.method === 'POST' ? '/requests' : ''}`);
    if (init?.method !== 'POST') return Response.json(state); // snapshot propagation deliberately delayed
    const body = JSON.parse(String(init.body)) as HoldActionRequest;
    requests.push(body);
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
    return Response.json({ requestId: body.requestId, action: 'recheck_vpn', handler: 'controller', state: 'published' }, {status: 202});
  }));
  const user = userEvent.setup();
  render(<HoldActions sourceEventId={id} />);
  const button = await screen.findByRole('button', { name: 'VPN 상태 재확인' });
  await user.click(button);
  expect(requests).toEqual([{
    requestId: expect.stringMatching(/^[a-f0-9-]{36}$/), action: 'recheck_vpn', stateVersion: 7,
    generation: 1, reasonCode: 'collector_unhealthy', holdRecordedAt: 100,
    note: '관리자 화면에서 VPN 현재 상태 재확인 요청',
  }]);
  await screen.findByText('Kafka 전송 확인 · 복구 컨트롤러 검토 대기');
  await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
  await user.click(button);
  expect(requests).toHaveLength(1);
  expect(within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).getByText('HOLD')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('shows the pending controller snapshot and prevents a second request', async () => {
  const fetchMock = vi.fn(async () => Response.json({ ...state, stateVersion: 8, availableActions: [],
    vpnRecheck: { requestId: oldID, pending: true, expiresAt: Math.floor(Date.now()/1000)+900 },
    latestRequest: { requestId: oldID, action: 'recheck_vpn', handler: 'controller', state: 'accepted', outcome: 'accepted' },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<HoldActions sourceEventId={id} />);
  expect(await screen.findByText('요청 접수')).toBeInTheDocument();
  expect(screen.getByRole('button', {name:'VPN 상태 재확인'})).toHaveAttribute('aria-disabled', 'true');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
  ['still_down', '아직 VPN 연결이 복구되지 않았습니다. 연결을 복구한 뒤 다시 확인해 주세요.'],
  ['lookup_failed', 'VPN 상태를 조회하지 못했습니다. 연결·권한을 확인한 뒤 다시 요청할 수 있습니다.'],
] as const)('shows %s and permits a new query UUID after authoritative completion', async (resultCode, message) => {
  const requests: HoldActionRequest[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as HoldActionRequest; requests.push(body);
      return Response.json({requestId:body.requestId,action:'recheck_vpn',handler:'controller',state:'published'}, {status:202});
    }
    return Response.json({...state,
      vpnRecheck:{requestId:oldID,pending:false,expiresAt:Math.floor(Date.now()/1000)+900,resultCode},
      latestRequest:{requestId:oldID,action:'recheck_vpn',handler:'controller',state:'consumed',outcome:'consumed',resultCode,retryable:true},
    });
  }));
  render(<HoldActions sourceEventId={id} />);
  expect(await screen.findByText(message)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name:'VPN 상태 재확인'}));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0].requestId).not.toBe(oldID);
  expect(requests[0].generation).toBe(1);
});

it('describes published normalization as evidence, keeping current HOLD visible', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({...state,availableActions:[],
    latestRequest:{requestId:oldID,action:'recheck_vpn',handler:'controller',state:'consumed',outcome:'consumed',resultCode:'published'},
  })));
  render(<HoldActions sourceEventId={id} />);
  expect(await screen.findByText('정상화 근거가 발행됐습니다. 종료·재개 조건은 복구 컨트롤러가 확인합니다.')).toBeInTheDocument();
  expect(within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).getByText('HOLD')).toBeInTheDocument();
  expect(screen.getByRole('button', {name:'VPN 상태 재확인'})).toHaveAttribute('aria-disabled','true');
});

it('does not enable a VPN button from historical reason text alone', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({...state, serviceInterruption:undefined, availableActions:[]})));
  render(<HoldActions sourceEventId={id} historyReason="collector_unhealthy" />);
  await within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).findByText('HOLD');
  expect(screen.queryByRole('button', {name:'VPN 상태 재확인'})).not.toBeInTheDocument();
});

it.each(['IGNORED','RECOVERED','REJECTED'])('never offers a query on %s history', async (currentState) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({...state, state:currentState, availableActions:[]})));
  render(<HoldActions sourceEventId={id} />);
  await screen.findByText(`현재 상태 · ${currentState}`);
  expect(screen.queryByRole('button', {name:'VPN 상태 재확인'})).not.toBeInTheDocument();
});

it('shows execution_inactive as a finished query without implying resume', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({...state, availableActions:[],
    latestRequest:{requestId:oldID,action:'recheck_vpn',handler:'controller',state:'consumed',outcome:'consumed',resultCode:'execution_inactive'},
  })));
  render(<HoldActions sourceEventId={id} />);
  expect(await screen.findByText('이미 종료·취소되었거나 새 실행으로 바뀐 작업입니다.')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'VPN 상태 재확인'})).toHaveAttribute('aria-disabled','true');
  expect(within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).getByText('HOLD')).toBeInTheDocument();
});

it('shows VPN outage as the current reason only for an explicit VPN snapshot', async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json(state)));
 render(<HoldActions sourceEventId={id} />);
 expect(await screen.findByText('VPN 연결 단절로 인해 복구 작업 보류')).toBeInTheDocument();
 expect(screen.queryByText('모니터링 수집 상태 확인 불가로 인해 복구 작업 보류')).not.toBeInTheDocument();
});
it('keeps a collector-only snapshot generic', async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...state,serviceInterruption:undefined,availableActions:[]})));
 render(<HoldActions sourceEventId={id} />);
 expect(await screen.findByText('모니터링 수집 상태 확인 불가로 인해 복구 작업 보류')).toBeInTheDocument();
 expect(screen.queryByText('VPN 연결 단절로 인해 복구 작업 보류')).not.toBeInTheDocument();
});
