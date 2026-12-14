import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminPage } from './AdminPage';

afterEach(() => vi.unstubAllGlobals());
async function selectFilter(user: ReturnType<typeof userEvent.setup>, label: string, value: string) {
 const control=screen.getByRole('combobox',{name:label});
 if (control instanceof HTMLSelectElement) await user.selectOptions(control,value);
 else {
  await user.click(control);
  await user.click(within(screen.getByRole('listbox',{name:label})).getByRole('option',{name:value||'전체'}));
 }
}

it('loads real incidents of every origin and opens the selected job flow', async () => {
 const event = { id:'fault1',type:'fault.detected',time:'2026-12-04T01:00:00Z',jobId:'abc123',generation:1,cluster:'eks-a',node:'node-1',source:'classifier',class:'failure',origin:'platform',category:'infra',recoveryId:'r1',phase:'isolate_migrate',reason:'',message:'node lost' };
 const fetchMock = vi.fn(async (url:string) => new Response(JSON.stringify({items:url.includes('includeLifecycle')&&url.includes('jobId=abc123')?[{...event,id:'resume',type:'job.resumed',generation:2,message:'resumed from checkpoint'}]:[event],nextCursor:null})));
 vi.stubGlobal('fetch', fetchMock);
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 expect((await screen.findAllByText('node lost')).length).toBeGreaterThan(0);
 expect(screen.queryByText('목업')).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole('button',{name:'abc123 자세히 보기'}));
 expect(await screen.findByText('resumed from checkpoint')).toBeInTheDocument();
 expect(fetchMock.mock.calls.some(([url])=>url.includes('jobId=abc123')&&url.includes('includeLifecycle=true'))).toBe(true);
});
it('shows a data error without generating a simulated recovery', async () => {
 vi.stubGlobal('fetch', vi.fn(async()=>new Response('{}',{status:502})));
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(/조회 실패|불러오지 못했습니다/);
 expect(screen.queryByText('다음 단계')).not.toBeInTheDocument();
});

it('opens the current EKS GPU Pod job flow inside Admin without going to Training', async()=>{
 const gpu={cluster:'eks-a',clusters:['eks-a','eks-b'],inventoryStatus:'ok',observedAt:new Date().toISOString(),metricsStatus:'no_data',nodes:[{name:'gpu-node',ready:true,readyKnown:true,unschedulable:false,registered:true,product:'T4',capacity:2,allocatable:2,requested:1,unallocated:1,requestsKnown:true,pods:[{namespace:'training',name:'trainer-0',jobId:'abc123',generation:'2',phase:'Running',requested:1}]}],devices:[]};
 const mock=vi.fn(async(url:string)=>new Response(JSON.stringify(url.startsWith('/api/admin/gpus')?gpu:{items:url.includes('jobId=abc123')?[{id:'flow',type:'recovery.completed',origin:'platform',time:'2026-12-04T00:00:00Z',jobId:'abc123',generation:2,message:'actual recovery flow'}]:[],nextCursor:null})));
 vi.stubGlobal('fetch',mock);render(<AdminPage />);
 await userEvent.click(await screen.findByRole('button',{name:'학습·복구 이력 보기'}));
 expect(await screen.findByRole('heading',{name:'abc123 작업 흐름 상세'})).toBeInTheDocument();
 expect(screen.queryByRole('heading',{name:'abc123 작업 전체 흐름'})).not.toBeInTheDocument();
 expect(await within(await screen.findByRole('dialog')).findByText('복구 완료')).toBeInTheDocument();
 expect(screen.getByRole('dialog')).toBeInTheDocument();
 const flow=within(screen.getByRole('dialog'));
 expect(flow.getByRole('combobox',{name:'사건'})).toBeInTheDocument();
 expect(flow.getByRole('combobox',{name:'결과'})).toBeInTheDocument();
 expect(flow.getByRole('combobox',{name:'위치'})).toBeInTheDocument();
 expect(flow.getByRole('textbox',{name:'작업 ID 필터'})).toBeInTheDocument();
 await userEvent.selectOptions(flow.getByRole('combobox',{name:'결과'}),'보류');
 expect(flow.queryByText('복구 완료')).not.toBeInTheDocument();
 await userEvent.selectOptions(flow.getByRole('combobox',{name:'결과'}),'');
 expect(flow.getByText('복구 완료')).toBeInTheDocument();
 expect(screen.getByText(/eks-a.*세대 2/)).toBeInTheDocument();
 expect(mock.mock.calls.some(([url])=>url.includes('/api/admin/incidents?jobId=abc123&includeLifecycle=true'))).toBe(true);
 expect(screen.queryByRole('link',{name:'abc123'})).not.toBeInTheDocument();
});

it('keeps the incident filter focused while the request changes', async () => {
 vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({items:[],nextCursor:null}))));
 const user = userEvent.setup();
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 const filter=screen.getByRole('textbox',{name:'작업 ID'});
 await user.type(filter,'abc123');
 expect(filter).toHaveFocus();
 expect(filter).toHaveValue('abc123');
});

it('filters HOLD history, keeps pagination usable, and opens the matching recovery details', async () => {
 const event = {
  id:'held-1',type:'recovery.held',time:'2026-12-04T01:02:03Z',jobId:'abc123',generation:1,
  cluster:'eks-a',node:'node-1',source:'recovery-controller',class:'recovery',origin:'unknown',
  topic:'recovery.decisions',suggestedAction:'',category:'',recoveryId:'recovery-1',
  phase:'OLD_RUN_STOPPED',reason:'stage_timeout',message:'stage deadline exceeded: OLD_RUN_STOPPED',
 };
 const fault = {...event,id:'fault-1',type:'fault.detected',message:'장애 감지'};
 const fetchMock = vi.fn(async (url:string) => url.startsWith('/api/admin/holds/')
 ? new Response('{}', { status: 503 }) : new Response(JSON.stringify(
  url.includes('recoveryId=recovery-1') ? {items:[event],nextCursor:null}
  : url.includes('cursor=older') ? {items:[event],nextCursor:null}
  : {items:[fault],nextCursor:'older'},
 )));
 vi.stubGlobal('fetch', fetchMock);
 const user = userEvent.setup();
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));

 expect(await screen.findByText('abc123')).toBeInTheDocument();
 await selectFilter(user,'결과','보류');
 expect(screen.queryByRole('navigation',{name:'작업별 복구 목록'})).not.toBeInTheDocument();
 expect(screen.getByText('선택한 상태와 조건에 해당하는 작업이 없습니다.')).toBeInTheDocument();
 await user.click(screen.getByRole('button',{name:'이전 기록 더 보기'}));
 expect((await screen.findAllByText('새 JobSet 제출 단계의 복구 확인 정보 부족으로 인해 복구 작업 보류')).length).toBeGreaterThan(0);
 await user.click(screen.getByRole('button',{name:'abc123 상세 조치'}));

 expect(await screen.findByText(/현재 HOLD 여부 미확인/)).toBeInTheDocument();
 expect(screen.getByRole('dialog')).toHaveTextContent('새 JobSet 제출');
 expect(screen.getByRole('dialog')).toHaveTextContent('2차 ACK');
 expect(screen.getByRole('dialog')).toHaveTextContent('held-1');
 expect(await screen.findByRole('heading',{name:'같은 복구 ID의 사건 이력'})).toBeInTheDocument();
 expect(fetchMock.mock.calls.some(([url])=>url.includes('recoveryId=recovery-1&includeLifecycle=true'))).toBe(true);
 expect(screen.queryByRole('button',{name:'재검토 요청'})).not.toBeInTheDocument();
});

it('shows pre-placement cancellation as a readable recovery decision and keeps raw fields in details', async () => {
 const event = {
  id:'cancel-result',type:'recovery.decided',time:'2026-12-07T06:50:00Z',jobId:'878e7ffa',generation:1,
  cluster:'',node:'',source:'recovery-controller',class:'recovery',origin:'unknown',topic:'recovery.decisions',
  suggestedAction:'',category:'',recoveryId:'job-878e7ffa-g0001-end',phase:'IGNORED',
  reason:'user_cancelled_before_placement',message:'user_cancelled_before_placement',
 };
 vi.stubGlobal('fetch', vi.fn(async (url:string) =>
  url.startsWith('/api/admin/gpus') ? new Response('{}',{status:502}) : Response.json({items:[event],nextCursor:null}),
 ));
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 await screen.findByRole('heading',{name:'878e7ffa 작업 복구 흐름'});
 const timeline=screen.getByRole('list',{name:'878e7ffa 사건 이력'});
 expect(timeline).toHaveTextContent('사용자 취소');
 expect(timeline).toHaveTextContent('배치 전 취소');
 expect(screen.getByRole('button',{name:'자동 복구 안 함 1'})).toBeInTheDocument();
 await userEvent.click(screen.getByRole('button',{name:'878e7ffa 자세히 보기'}));
 await userEvent.click(screen.getByText('원본 기록'));
 const raw=within(screen.getByText('원본 기록').closest('details')!);
 expect(raw.getByText('IGNORED')).toBeVisible();
 expect(raw.getByText('user_cancelled_before_placement')).toBeVisible();
 expect(screen.queryByRole('button',{name:/상세 조치/})).not.toBeInTheDocument();
});

it('shows an unrecorded action and verified execution for a legacy recovery result', async () => {
 const event = {
  id:'recovered-result',type:'recovery.decided',time:'2026-12-07T06:58:39Z',jobId:'0b24fea4',generation:2,
  cluster:'eks-a',node:'',source:'recovery-controller',class:'recovery',origin:'unknown',topic:'recovery.decisions',
  suggestedAction:'',category:'',recoveryId:'recovery-0b24fea4',phase:'RECOVERED',
  reason:'verified placement, restore and first completed step',message:'verified placement, restore and first completed step',
 };
 vi.stubGlobal('fetch', vi.fn(async (url:string) =>
  url.startsWith('/api/admin/gpus') ? new Response('{}',{status:502}) : Response.json({items:[event],nextCursor:null}),
 ));
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 await screen.findByRole('heading',{name:'0b24fea4 작업 복구 흐름'});
 const flow=screen.getByRole('region',{name:'0b24fea4 복구 흐름'});
 expect(flow).toHaveTextContent('복구 종류 미기록');
 expect(flow).toHaveTextContent('복원 후 학습 재개 확인 완료');
 await userEvent.click(screen.getByRole('button',{name:'0b24fea4 자세히 보기'}));
 expect(await screen.findByText('배치·체크포인트 복원·첫 완료 step 확인')).toBeInTheDocument();
});

it('groups the same job across generations and lists its events chronologically after expansion', async () => {
 const common = {
  jobId:'f3c5825a',cluster:'eks-a',node:'node-a',source:'recovery-controller',class:'recovery',
  origin:'unknown',topic:'recovery.decisions',suggestedAction:'',category:'',reason:'',recoveryId:'recovery-1',
 };
 const newest = {...common,id:'finished',generation:2,type:'recovery.decided',phase:'RECOVERED',
  time:'2026-12-07T07:43:22Z',message:'verified placement, restore and first completed step'};
 const detected = {...common,id:'detected',generation:1,type:'fault.detected',phase:'restart_in_place',
  time:'2026-12-07T07:40:49Z',message:'trainer terminated: Error'};
 const failed = {...common,id:'failed',generation:1,type:'job.failed',phase:'job.failed',
  time:'2026-12-07T07:40:31Z',message:'jobset failed'};
 const fetchMock = vi.fn(async (url:string) => {
  if (url.startsWith('/api/admin/gpus')) return new Response('{}',{status:502});
  if (url.includes('cursor=older')) return Response.json({items:[failed],nextCursor:null});
  return Response.json({items:[newest,detected],nextCursor:'older'});
 });
 vi.stubGlobal('fetch',fetchMock);
 const user = userEvent.setup();
 render(<AdminPage />); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));

 await screen.findByRole('heading',{name:'f3c5825a 작업 복구 흐름'});
 const history=screen.getByRole('list',{name:'f3c5825a 사건 이력'});
 expect(within(history).getAllByRole('listitem')).toHaveLength(2);
 expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent(/세대 1/);
 expect(within(history).getAllByRole('listitem')[1]).toHaveTextContent(/세대 2/);
 expect(screen.getByRole('button',{name:'복구 완료 1'})).toBeInTheDocument();
 await user.click(screen.getByRole('button',{name:'이전 기록 더 보기'}));
 await screen.findByText('jobset failed');
 expect(within(history).getAllByRole('listitem')).toHaveLength(3);
 expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent('학습 실패');
 expect(screen.getByRole('button',{name:'전체 1'})).toBeInTheDocument();
});

it('offers event/result/cause selects, combines filters, and removes the HOLD checkbox',async()=>{
 const common={time:'2026-12-08T00:00:00Z',generation:2,cluster:'eks-a',node:'',source:'recovery-controller',
  class:'recovery',origin:'unknown',topic:'recovery.action',suggestedAction:'',category:'',recoveryId:'',reason:'',message:''};
 const completed={...common,id:'c',jobId:'completed-job',type:'recovery.decided',phase:'RECOVERED'};
 const ignored={...common,id:'i',jobId:'ignored-job',type:'recovery.decided',phase:'IGNORED'};
 const held={...common,id:'h',jobId:'held-job',type:'recovery.held',phase:'RECEIVED'};
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.startsWith('/api/admin/gpus')?new Response('{}',{status:502}):Response.json({items:[completed,ignored,held],nextCursor:null})));
 const user=userEvent.setup();
 render(<AdminPage/>); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 await screen.findByText('completed-job');
 expect(screen.getByRole('combobox',{name:'사건'})).toBeInTheDocument();
 expect(screen.getByRole('combobox',{name:'결과'})).toBeInTheDocument();
 expect(screen.getByRole('combobox',{name:'원인·사유'})).toBeInTheDocument();
 expect(screen.queryByLabelText('원인 구분')).not.toBeInTheDocument();
 expect(screen.queryByRole('checkbox',{name:'HOLD만 보기'})).not.toBeInTheDocument();
 await selectFilter(user,'사건','복구 판정');
 expect(screen.getByText('completed-job')).toBeInTheDocument();
 expect(screen.getByText('ignored-job')).toBeInTheDocument();
 expect(screen.queryByText('held-job')).not.toBeInTheDocument();
 await selectFilter(user,'결과','완료');
 expect(screen.getByText('completed-job')).toBeInTheDocument();
 expect(screen.queryByText('ignored-job')).not.toBeInTheDocument();
 await selectFilter(user,'사건','');
 await selectFilter(user,'결과','보류');
 expect(screen.getByText('held-job')).toBeInTheDocument();
 expect(screen.queryByText('completed-job')).not.toBeInTheDocument();
 await selectFilter(user,'결과','');
 expect(screen.getByText('completed-job')).toBeInTheDocument();
 expect(screen.getByText('ignored-job')).toBeInTheDocument();
});

it('combines location and KST time inputs and rejects reversed ranges',async()=>{
 const common={generation:1,node:'',source:'classifier',class:'fault',origin:'platform',topic:'gpu.fault',
 suggestedAction:'restart_in_place',category:'infra',recoveryId:'',reason:'',message:'',type:'fault.detected',phase:'restart_in_place'};
 const items=[
 {...common,id:'a',jobId:'inside-a',cluster:'eks-a',time:'2026-12-08T00:05:00Z'},
 {...common,id:'b',jobId:'inside-b',cluster:'eks-b',time:'2026-12-08T00:05:00Z'},
 {...common,id:'late',jobId:'outside-a',cluster:'eks-a',time:'2026-12-08T00:11:00Z'},
 ];
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.startsWith('/api/admin/gpus')?new Response('{}',{status:502}):Response.json({items,nextCursor:null})));
 render(<AdminPage/>); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 await screen.findByText('inside-a');
 const user=userEvent.setup();
 await selectFilter(user,'위치','eks-a');
 expect(screen.queryByText('inside-b')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('발생 시각 시작'),{target:{value:'2026-12-08T09:00:00'}});
 fireEvent.change(screen.getByLabelText('발생 시각 종료'),{target:{value:'2026-12-08T09:10:00'}});
 expect(screen.getByText('inside-a')).toBeInTheDocument();
 expect(screen.queryByText('outside-a')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('발생 시각 시작'),{target:{value:'2026-12-08T10:00:00'}});
 expect(screen.getByText('시작 시각은 종료 시각보다 늦을 수 없습니다.')).toBeInTheDocument();
 expect(screen.queryByRole('table',{name:'전체 장애·복구 사건'})).not.toBeInTheDocument();
});

it('shows selection placeholders with date labels that omit the timezone suffix',()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[],nextCursor:null})));
 render(<AdminPage/>); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveAttribute('placeholder','선택');
 expect(screen.getByRole('textbox',{name:'발생 시각 종료'})).toHaveAttribute('placeholder','선택');
 expect(screen.queryByLabelText('발생 시각 시작 (KST)')).not.toBeInTheDocument();
});

it('places a labeled job search in the main filter row',()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[],nextCursor:null})));
 render(<AdminPage/>); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 const search=screen.getByRole('textbox',{name:'작업 ID'});
 expect(search).toHaveAttribute('placeholder','작업 id 검색');
 expect(search.closest('.admin-incident-filters')).not.toBeNull();
 expect(screen.getByText('작업 ID')).toBeInTheDocument();
 expect(screen.queryByText('작업 ID 필터')).not.toBeInTheDocument();
 expect(search.parentElement?.querySelector('svg')).toHaveAttribute('aria-hidden','true');
});

it('keeps filter titles inert while the selector control remains clickable',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[],nextCursor:null})));
 const user=userEvent.setup();
 render(<AdminPage/>); fireEvent.click(screen.getByRole('tab',{name:'장애복구'}));
 const control=screen.getByRole('combobox',{name:'사건'});
 await user.click(screen.getByText('사건',{selector:'.admin-incident-select > span'}));
 expect(control).not.toHaveFocus();
 await user.selectOptions(control, '장애 감지');
 expect(control).toHaveValue('장애 감지');
 expect(screen.queryByText('불러온 기록에서 필터링합니다. 이전 기록 더 보기로 조회 범위를 넓힐 수 있습니다.')).not.toBeInTheDocument();
});

it('separates GPU and incident views with keyboard accessible tabs', async()=>{
 const mock=vi.fn(async(url:string)=>Response.json(url.startsWith('/api/admin/gpus')?{}:{items:[],nextCursor:null}));
 vi.stubGlobal('fetch',mock);
 render(<AdminPage/>);
 const gpu=screen.getByRole('tab',{name:'GPU 현황'});
 const recovery=screen.getByRole('tab',{name:'장애복구'});
 expect(gpu).toHaveAttribute('aria-selected','true');
 expect(screen.getByRole('tabpanel',{name:'GPU 현황'})).toBeVisible();
 expect(screen.queryByRole('textbox',{name:'작업 ID'})).not.toBeInTheDocument();
 expect(mock.mock.calls.some(call=>String(call[0]).includes('/api/admin/incidents'))).toBe(false);
 fireEvent.keyDown(gpu,{key:'ArrowRight'});
 expect(recovery).toHaveFocus();
 expect(recovery).toHaveAttribute('aria-selected','true');
 expect(screen.getByRole('textbox',{name:'작업 ID'})).toBeInTheDocument();
 await userEvent.type(screen.getByRole('textbox',{name:'작업 ID'}),'abc123');
 fireEvent.keyDown(recovery,{key:'Home'});
 expect(gpu).toHaveFocus();
 expect(screen.queryByRole('textbox',{name:'작업 ID'})).not.toBeInTheDocument();
 await userEvent.click(recovery);
 expect(screen.getByRole('textbox',{name:'작업 ID'})).toHaveValue('abc123');
});
