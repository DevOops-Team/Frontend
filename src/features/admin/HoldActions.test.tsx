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
  [503, /조치 API 연결을 확인할 수 없습니다/],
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


it.each([
 ['no_evidence','조회했지만 해당 실행의 장애 근거를 찾지 못했습니다.'],
 ['lookup_failed','증거 조회에 실패했습니다. 연결 상태를 확인한 뒤 다시 요청할 수 있습니다.'],
] as const)('shows %s and retries with a new UUID while preserving the HOLD snapshot',async(resultCode,message)=>{
 const oldID='11111111-1111-4111-8111-111111111111';
 let latest:HoldRequestStatus={requestId:oldID,action:'recheck_fault',state:'completed',resultCode,retryable:true};
 const requests:HoldActionRequest[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='POST'){
   const request=JSON.parse(String(init.body)) as HoldActionRequest;requests.push(request);
   latest={requestId:request.requestId,action:'recheck_fault',state:'published'};
   return Response.json(latest,{status:202});
  }
  return Response.json({...snapshot,reasonCode:'unclassified_job_failure',availableActions:['recheck_fault'],latestRequest:latest});
 }));
 render(<HoldActions sourceEventId={eventId}/>);
 expect(await screen.findByText(message)).toBeInTheDocument();
 await userEvent.click(screen.getByRole('button',{name:'증거 재조회 다시 요청'}));
 await waitFor(()=>expect(requests).toHaveLength(1));
 expect(requests[0].requestId).not.toBe(oldID);
 expect(requests[0]).toMatchObject({generation:2,holdRecordedAt:snapshot.holdRecordedAt,reasonCode:'unclassified_job_failure'});
 expect(await screen.findByText('Kafka 전송 확인 · 증거 결과 대기')).toBeInTheDocument();
});
it.each([
 ['published','새 장애 근거 발행됨 · 복구 완료를 뜻하지 않습니다.'],
 ['execution_inactive','이미 종료·취소되었거나 세대가 바뀐 실행입니다.'],
] as const)('shows %s without offering another request or claiming recovery succeeded',async(resultCode,message)=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,availableActions:['recheck_fault'],
  latestRequest:{requestId:'r',action:'recheck_fault',state:'completed',resultCode,retryable:false,
   ...(resultCode==='published'?{newEventId:'new-fault'}:{})}})));
 render(<HoldActions sourceEventId={eventId}/>);
 expect(await screen.findByText(message)).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'장애 증거 정정 요청'})).toHaveAttribute('aria-disabled','true');
 if(resultCode==='published')expect(screen.getByText('new-fault')).toBeInTheDocument();
});

it.each([
 ['site_heartbeat_alive','연결 상태를 직접 복구해 주세요'],
 ['site_heartbeat_unknown','연결 상태를 직접 복구해 주세요'],
 ['api_attempts_exhausted','연결 상태를 직접 복구해 주세요'],
])('shows external instructions without repair controls for %s',async(reasonCode,title)=>{
 const fetchMock=vi.fn(async()=>Response.json({...snapshot,reasonCode,availableActions:['recheck_after_repair','recheck_fault']}));
 vi.stubGlobal('fetch',fetchMock);
 render(<HoldActions sourceEventId={eventId} historyReason={reasonCode}/>);
 await screen.findByText(title);
 await screen.findByText('현재 HOLD');
 expect(screen.queryByRole('button',{name:'수정 후 재검토 요청'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'장애 증거 정정 요청'})).not.toBeInTheDocument();
 expect(screen.queryByRole('textbox',{name:'수정·검증 내용'})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'최신 상태 조회'})).toBeInTheDocument();
 expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
 ['init_non_transient_failure','수정 후 재검토 요청',1],
 ['straggler_capacity_insufficient','용량 확보 후 이전 재검토',2],
 ['straggler_capacity_unknown','용량 확보 후 이전 재검토',2],
] as const)('submits a scoped operator recheck for %s only after verification and notes',async(reasonCode,label,checks)=>{
 const requests: HoldActionRequest[]=[];
 let latest: HoldRequestStatus | undefined;
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='POST') {
   const body=JSON.parse(String(init.body)) as HoldActionRequest;requests.push(body);
   latest={requestId:body.requestId,action:body.action,state:'accepted'};
   return Response.json(latest,{status:202});
  }
  return Response.json({...snapshot,reasonCode,availableActions:['recheck_after_repair'],latestRequest:latest});
 }));
 const user=userEvent.setup();
 render(<HoldActions sourceEventId={eventId} historyReason={reasonCode}/>);
 const button=await screen.findByRole('button',{name:label});
 await screen.findByRole('textbox',{name:'수정·검증 내용'});
 expect(button).toHaveAttribute('aria-disabled','true');
 await user.type(screen.getByRole('textbox',{name:'수정·검증 내용'}),'담당자 확인: 수정 및 현재 상태 검증 완료');
 await user.click(button);
 expect(requests).toHaveLength(0);
 const confirmations=screen.getAllByRole('checkbox');
 expect(confirmations).toHaveLength(checks);
 for(const box of confirmations)await user.click(box);
 await user.click(button);
 expect(requests).toHaveLength(1);
 expect(requests[0]).toMatchObject({action:'recheck_after_repair',generation:2,reasonCode,holdRecordedAt:snapshot.holdRecordedAt});
 expect(requests[0].note).toContain('[운영자 확인]');
 expect(requests[0].note).toContain('수정 및 현재 상태 검증 완료');
 expect(await screen.findByText('요청 접수')).toBeInTheDocument();
 expect(button).toHaveAttribute('aria-disabled','true');
 await user.click(button);
 expect(requests).toHaveLength(1);
});

it('does not enable a straggler recheck without live backend authorization',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,reasonCode:'straggler_capacity_insufficient',availableActions:[]})));
 render(<HoldActions sourceEventId={eventId} historyReason="straggler_capacity_insufficient"/>);
 const button=await screen.findByRole('button',{name:'용량 확보 후 이전 재검토'});
 await screen.findByText('현재 HOLD');
 expect(button).toHaveAttribute('aria-disabled','true');
 expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

it('sends the projected state version and shows controller rejection without claiming recovery',async()=>{
 let latest: HoldRequestStatus | undefined;
 vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{
  if(init?.method==='POST'){
   expect(JSON.parse(String(init.body)).stateVersion).toBe(7);
   latest={requestId:JSON.parse(String(init.body)).requestId,action:'recheck_after_repair',state:'rejected',message:'상태가 변경되어 요청을 거절했습니다.'};
   return Response.json(latest,{status:202});
  }
  return Response.json({...snapshot,stateVersion:7,observedAt:new Date().toISOString(),projectionFresh:true,
   reasonCode:'config_mismatch',availableActions:['recheck_after_repair'],latestRequest:latest});
 }));
 const user=userEvent.setup();render(<HoldActions sourceEventId={eventId}/>);
 await user.type(await screen.findByRole('textbox',{name:'수정·검증 내용'}),'설정 검증 완료');
 await user.click(screen.getByRole('button',{name:'수정 후 재검토 요청'}));
 expect(await screen.findByText('상태가 변경되어 요청을 거절했습니다.')).toBeInTheDocument();
});
