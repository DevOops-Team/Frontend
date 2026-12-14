import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { HoldActions } from './HoldActions';
import type { CurrentHold, HoldActionRequest, HoldRequestStatus } from './holdActionsApi';

const eventId = 'fault-original:1';
const url = '/api/admin/holds/fault-original%3A1';
function receipt(body: unknown, init?: ResponseInit) {
  const value = structuredClone(body) as Record<string, unknown>;
  const annotate = (item: Record<string, unknown>) => {
    if (!item.action || !item.state) return;
    item.handler = item.action === 'recheck_after_repair' ? 'controller' : 'classifier';
    if (item.state !== 'published') item.outcome = item.handler === 'controller' ? item.state : item.resultCode === 'published' ? 'new_fault_event' : item.resultCode;
  };
  if (value && typeof value === 'object') { annotate(value); if (value.latestRequest) annotate(value.latestRequest as Record<string, unknown>); }
  return Response.json(value, init);
}
const snapshot: CurrentHold = {
  sourceEventId: eventId, jobId: 'abc123', generation: 2, state: 'HOLD',
  stage: 'RECEIVED', reasonCode: 'unclassified_job_failure', holdRecordedAt: 1796620000,
  blockingEvidence: 'placement', availableActions: ['recheck_fault'],
};

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['recheck_fault', '장애 증거 정정 요청'],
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
      return receipt(latest, { status: 202 });
    }
    expect(path).toBe(url);
    return receipt({ ...snapshot, availableActions: [action], latestRequest: latest });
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
  expect(within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).getByText('HOLD')).toBeInTheDocument();
  const lockedButton = screen.getByRole('button', { name: button });
  expect(lockedButton).not.toBeDisabled();
  await user.click(lockedButton);
  expect(requests).toHaveLength(2);
  expect(requests[1].requestId).toBe(requests[0].requestId);
});

it('accepts a verification note for an after-repair request', async () => {
  let latest: HoldRequestStatus | undefined;
  const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      return receipt({ ...snapshot, reasonCode: 'config_mismatch', availableActions: ['recheck_after_repair'], latestRequest: latest });
    }
    const body = JSON.parse(String(init.body)) as HoldActionRequest;
    expect(body.note).toContain('권한 수정 후 같은 학습 역할로 다운로드 확인');
    latest = { requestId: body.requestId, action: 'recheck_after_repair', state: 'accepted' };
    return receipt(latest, { status: 202 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<HoldActions sourceEventId={eventId} />);

  const submit = await screen.findByRole('button', { name: '수정 후 재검토 요청' });
  expect(submit).not.toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: '수정·검증 내용' }), '권한 수정 후 같은 학습 역할로 다운로드 확인');
  await user.click(submit);
  expect(await screen.findByText('요청 접수')).toBeInTheDocument();
  expect(submit).not.toBeDisabled();
});

it('reuses the request ID after an ambiguous network failure', async () => {
  const sent: HoldActionRequest[] = [];
  const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return receipt(snapshot);
    sent.push(JSON.parse(String(init.body)) as HoldActionRequest);
    if (sent.length === 1) throw new Error('네트워크 연결 실패');
    return receipt({ requestId: sent[1].requestId, action: sent[1].action, state: 'published' }, { status: 202 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<HoldActions sourceEventId={eventId} />);
  const submit = await screen.findByRole('button', { name: '장애 증거 정정 요청' });
  await user.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('네트워크 연결 실패');
  await user.click(submit);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(sent[0]);
});

it.each([401, 503])('never offers unsupported placement/init actions even when the service is unavailable (%s)', async (status) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, {status})));
  render(<HoldActions sourceEventId={eventId} historyReason="old_placement_pending" />);
  await screen.findByText(/현재 HOLD 여부 미확인/);
  expect(screen.queryByRole('button', {name:'배치 정보 다시 확인'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name:'init 실패 증거 다시 확인'})).not.toBeInTheDocument();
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
   return receipt(latest,{status:202});
  }
  return receipt({...snapshot,reasonCode:'unclassified_job_failure',availableActions:['recheck_fault'],latestRequest:latest});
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
 vi.stubGlobal('fetch',vi.fn(async()=>receipt({...snapshot,availableActions:['recheck_fault'],
  latestRequest:{requestId:'r',action:'recheck_fault',state:'completed',resultCode,retryable:false,
   ...(resultCode==='published'?{newEventId:'new-fault'}:{})}})));
 render(<HoldActions sourceEventId={eventId}/>);
 expect(await screen.findByText(message)).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'장애 증거 정정 요청'})).not.toBeDisabled();
 if(resultCode==='published')expect(screen.getByText('new-fault')).toBeInTheDocument();
});

it.each([
 ['site_heartbeat_alive','연결 상태를 직접 복구해 주세요'],
 ['site_heartbeat_unknown','연결 상태를 직접 복구해 주세요'],
 ['api_attempts_exhausted','연결 상태를 직접 복구해 주세요'],
])('shows external instructions and the authorized recheck for %s',async(reasonCode,title)=>{
 const action=reasonCode==='api_attempts_exhausted'?'recheck_after_repair':'recheck_fault';
 const fetchMock=vi.fn(async()=>receipt({...snapshot,reasonCode,availableActions:[action]}));
 vi.stubGlobal('fetch',fetchMock);
 render(<HoldActions sourceEventId={eventId} historyReason={reasonCode}/>);
 await screen.findByText(title);
 await within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).findByText('HOLD');
 const button=screen.getByRole('button',{name:action==='recheck_after_repair'?'수정 후 재검토 요청':'장애 증거 정정 요청'});
 if(action==='recheck_after_repair'){
  expect(button).not.toBeDisabled();
  expect(screen.getByRole('textbox',{name:'수정·검증 내용'})).toBeInTheDocument();
 }else expect(button).not.toBeDisabled();
 expect(screen.getByRole('button',{name:'최신 상태 조회'})).toBeInTheDocument();
 expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
 ['init_non_transient_failure','수정 후 재검토 요청',1],
 ['straggler_capacity_insufficient','용량 확보 후 이전 재검토',2],
 ['straggler_capacity_unknown','용량 확보 후 이전 재검토',2],
] as const)('submits a scoped operator recheck for %s without blocking on optional verification inputs',async(reasonCode,label,checks)=>{
 const requests: HoldActionRequest[]=[];
 let latest: HoldRequestStatus | undefined;
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='POST') {
   const body=JSON.parse(String(init.body)) as HoldActionRequest;requests.push(body);
   latest={requestId:body.requestId,action:body.action,state:'accepted'};
   return receipt(latest,{status:202});
  }
  return receipt({...snapshot,reasonCode,availableActions:['recheck_after_repair'],latestRequest:latest});
 }));
 const user=userEvent.setup();
 render(<HoldActions sourceEventId={eventId} historyReason={reasonCode}/>);
 const button=await screen.findByRole('button',{name:label});
 await screen.findByRole('textbox',{name:'수정·검증 내용'});
 expect(button).not.toBeDisabled();
 await user.type(screen.getByRole('textbox',{name:'수정·검증 내용'}),'담당자 확인: 수정 및 현재 상태 검증 완료');
 await user.click(button);
 expect(requests).toHaveLength(1);
 const confirmations=screen.getAllByRole('checkbox');
 expect(confirmations).toHaveLength(checks);
 for(const box of confirmations)await user.click(box);
 await user.click(button);
 expect(requests).toHaveLength(2);
 expect(requests[0]).toMatchObject({action:'recheck_after_repair',generation:2,reasonCode,holdRecordedAt:snapshot.holdRecordedAt});
 expect(requests[0].note).toContain('[운영자 확인]');
 expect(requests[0].note).toContain('수정 및 현재 상태 검증 완료');
 expect(await screen.findByText('요청 접수')).toBeInTheDocument();
 expect(button).not.toBeDisabled();
 await user.click(button);
 expect(requests).toHaveLength(3);
 expect(requests[2].requestId).toBe(requests[0].requestId);
});

it('enables a straggler recheck without live backend authorization',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>receipt({...snapshot,reasonCode:'straggler_capacity_insufficient',availableActions:[]})));
 render(<HoldActions sourceEventId={eventId} historyReason="straggler_capacity_insufficient"/>);
 const button=await screen.findByRole('button',{name:'용량 확보 후 이전 재검토'});
 await within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).findByText('HOLD');
 expect(button).not.toBeDisabled();
 expect(screen.getAllByRole('checkbox')).toHaveLength(2);
});

it('sends the projected state version and shows controller rejection without claiming recovery',async()=>{
 let latest: HoldRequestStatus | undefined;
 vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{
  if(init?.method==='POST'){
   expect(JSON.parse(String(init.body)).stateVersion).toBe(7);
   latest={requestId:JSON.parse(String(init.body)).requestId,action:'recheck_after_repair',state:'rejected',message:'상태가 변경되어 요청을 거절했습니다.'};
   return receipt(latest,{status:202});
  }
  return receipt({...snapshot,stateVersion:7,observedAt:new Date().toISOString(),projectionFresh:true,
   reasonCode:'config_mismatch',availableActions:['recheck_after_repair'],latestRequest:latest});
 }));
 const user=userEvent.setup();render(<HoldActions sourceEventId={eventId}/>);
 await user.type(await screen.findByRole('textbox',{name:'수정·검증 내용'}),'설정 검증 완료');
 await user.click(screen.getByRole('button',{name:'수정 후 재검토 요청'}));
 expect(await screen.findByText('상태가 변경되어 요청을 거절했습니다.')).toBeInTheDocument();
});


it.each(['ambiguous_job_failure','classifier_hold','new_hold_reason'])('offers read-only evidence recheck for %s without a repair approval',async(reasonCode)=>{
 const requests:HoldActionRequest[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{
  if(init?.method==='POST'){
   requests.push(JSON.parse(String(init.body)));
   return receipt({requestId:requests[0].requestId,action:'recheck_fault',state:'published'});
  }
  return receipt({...snapshot,reasonCode,availableActions:['recheck_fault']});
 }));
 render(<HoldActions sourceEventId={eventId} historyReason={reasonCode}/>);
 const button=await screen.findByRole('button',{name:'장애 증거 정정 요청'});
 await waitFor(()=>expect(button).not.toBeDisabled());
 await userEvent.click(button);
 expect(requests).toHaveLength(1);
 expect(requests[0]).toMatchObject({action:'recheck_fault',generation:snapshot.generation,reasonCode});
 expect(screen.queryByRole('textbox',{name:'수정·검증 내용'})).not.toBeInTheDocument();
});
it('keeps a visible recheck enabled while the server validates the request',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>receipt({...snapshot,reasonCode:'ambiguous_job_failure',availableActions:[]})));
 render(<HoldActions sourceEventId={eventId} historyReason="ambiguous_job_failure"/>);
 const button=await screen.findByRole('button',{name:'장애 증거 정정 요청'});
 expect(button).not.toBeDisabled();
});

it('submits a repair review without notes without claiming repairs were verified', async () => {
  const requests: HoldActionRequest[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return receipt({...snapshot, reasonCode:'init_non_transient_failure',availableActions:[]});
    requests.push(JSON.parse(String(init.body)));
    return receipt({requestId:requests[0].requestId,action:'recheck_after_repair',state:'accepted'},{status:202});
  }));
  render(<HoldActions sourceEventId={eventId} historyReason="init_non_transient_failure"/>);
  await within(screen.getByRole('heading',{name:'현재 복구 상태'}).parentElement!).findByText('HOLD');
  await userEvent.click(screen.getByRole('button',{name:'수정 후 재검토 요청'}));
  expect(requests).toHaveLength(1);
  expect(requests[0].note).toBe('운영자 화면에서 현재 상태 재검토 요청. 수정·검증 내용 미입력.');
});

it('keeps controls enabled but sends only one HTTP request while a submission is in flight', async () => {
  let finish: ((response: Response)=>void) | undefined;
  let count=0;
  let sent: HoldActionRequest | undefined;
  vi.stubGlobal('fetch',vi.fn(async (_url:string,init?:RequestInit)=>{
    if(init?.method!=='POST')return receipt(snapshot);
    count++;
    sent=JSON.parse(String(init.body));
    return new Promise<Response>(resolve=>{finish=resolve;});
  }));
  render(<HoldActions sourceEventId={eventId}/>);
  const button=await screen.findByRole('button',{name:'장애 증거 정정 요청'});
  await userEvent.click(button);
  await userEvent.click(button);
  expect(button).not.toBeDisabled();
  expect(count).toBe(1);
  finish!(receipt({requestId:sent!.requestId,action:'recheck_fault',state:'published'},{status:202}));
  await waitFor(()=>expect(button).toHaveAttribute('aria-busy','false'));
});

it('shows the server rejection for an enabled request without claiming success', async () => {
  vi.stubGlobal('fetch',vi.fn(async (_url:string,init?:RequestInit)=>init?.method==='POST'
    ? Response.json({error:'현재 실행은 재검토 대상이 아닙니다.'},{status:409})
    : receipt({...snapshot,availableActions:[]})));
  render(<HoldActions sourceEventId={eventId}/>);
  await userEvent.click(await screen.findByRole('button',{name:'장애 증거 정정 요청'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('HOLD 상태가 바뀌었거나 이미 요청이 진행 중입니다.');
  expect(screen.queryByText('요청 접수')).not.toBeInTheDocument();
});
