import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
 const user = userEvent.setup();
 const event = { id:'fault1',type:'fault.detected',time:'2026-12-04T01:00:00Z',jobId:'abc123',generation:1,cluster:'eks-a',node:'node-1',source:'classifier',class:'failure',origin:'platform',category:'infra',recoveryId:'r1',phase:'isolate_migrate',reason:'',message:'node lost' };
 const fetchMock = vi.fn(async (url: string) => url === '/api/admin/incidents/fault1/logs'
  ? Response.json({status:'available',lines:[{
   time:event.time,cluster:'eks-a',pod:'job-abc123-g0001-workers-0-0',container:'trainer',message:'trainer exited with code 1',
  }]})
  : Response.json({items:[event],nextCursor:null}));
 vi.stubGlobal('fetch', fetchMock);
 render(<AdminPage view="recovery" />);
 expect((await screen.findAllByText('node lost')).length).toBeGreaterThan(0);
 expect(screen.queryByText('목업')).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'abc123 자세히 보기'})).not.toBeInTheDocument();
 const detailsButton=screen.getByRole('button',{name:'fault1 자세히 보기'});
 const eventRow=within(screen.getByRole('list',{name:'세대 1 사건'})).getByRole('listitem');
 expect(eventRow).toHaveTextContent('eks-a');
 expect(eventRow).not.toHaveTextContent('node-1');
 await user.click(detailsButton);
 const dialog=within(screen.getByRole('dialog',{name:'장애 감지 사건 상세'}));
 expect(dialog.getByText('node lost')).toBeVisible();
 expect(dialog.getByText('node-1')).toBeVisible();
 expect(dialog.queryByText('관련 사건 이력')).not.toBeInTheDocument();
 const logBlock = await within(dialog.getByRole('region',{name:'학습 Pod 로그'})).findByLabelText('Loki 로그');
 expect(logBlock.querySelector('code')?.textContent).toContain('job-abc123-g0001-workers-0-0 · trainer\ntrainer exited with code 1');
 expect(dialog.getAllByRole('region').map(section => section.getAttribute('aria-label'))).toEqual([
  '선택한 사건', '사건 상세 근거', '사건 발행 정보', '학습 Pod 로그',
 ]);
 expect(fetchMock.mock.calls.map(([url]) => url).filter(url => url.startsWith('/api/admin/incidents'))).toEqual([
  '/api/admin/incidents?includeLifecycle=true', '/api/admin/incidents/fault1/logs',
 ]);
 const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
 vi.useFakeTimers();
 try {
  await act(async () => fireEvent.click(dialog.getByRole('button', {name:'로그 복사'})));
  expect(writeText).toHaveBeenCalledWith(logBlock.querySelector('code')?.textContent);
  act(() => vi.advanceTimersByTime(2999));
  expect(dialog.getByRole('button', {name:'복사 완료'})).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(dialog.getByRole('button', {name:'로그 복사'})).toBeVisible();
 } finally {
  vi.useRealTimers();
  writeText.mockRestore();
 }
});
it('shows a data error without generating a simulated recovery', async () => {
 vi.stubGlobal('fetch', vi.fn(async()=>new Response('{}',{status:502})));
 render(<AdminPage view="recovery" />);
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
 expect(await within(await screen.findByRole('dialog')).findByRole('cell',{name:'복구 완료'})).toBeInTheDocument();
 expect(screen.getByRole('dialog')).toBeInTheDocument();
 const flow=within(screen.getByRole('dialog'));
 expect(flow.getByRole('combobox',{name:'사건'})).toBeInTheDocument();
 expect(flow.getByRole('combobox',{name:'결과'})).toBeInTheDocument();
 expect(flow.getByRole('combobox',{name:'위치'})).toBeInTheDocument();
 expect(flow.getByRole('textbox',{name:'작업 ID 필터'})).toBeInTheDocument();
 await userEvent.selectOptions(flow.getByRole('combobox',{name:'결과'}),'보류');
 expect(flow.queryByRole('cell',{name:'복구 완료'})).not.toBeInTheDocument();
 await userEvent.selectOptions(flow.getByRole('combobox',{name:'결과'}),'');
 expect(flow.getByRole('cell',{name:'복구 완료'})).toBeInTheDocument();
 expect(screen.getByText(/eks-a.*세대 2/)).toBeInTheDocument();
 expect(mock.mock.calls.some(([url])=>url.includes('/api/admin/incidents?jobId=abc123&includeLifecycle=true'))).toBe(true);
 expect(screen.queryByRole('link',{name:'abc123'})).not.toBeInTheDocument();
});

it('keeps the incident filter focused while the request changes', async () => {
 vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(
  url.includes('view=counts') ? {counts:{all:0,attention:0,running:0,recovered:0,inactive:0}} : {jobs:[]},
 )));
 const user = userEvent.setup();
 render(<AdminPage view="recovery" />);
 const filter=screen.getByRole('textbox',{name:'작업 ID'});
 await user.type(filter,'abc123');
 expect(filter).toHaveFocus();
 expect(filter).toHaveValue('abc123');
});

it('loads older HOLD history automatically and opens the matching recovery details', async () => {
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
 render(<AdminPage view="recovery" />);

 expect(await screen.findByText('abc123')).toBeInTheDocument();

 const jobs = screen.getByRole('navigation', { name: '작업별 복구 목록' });
 const pagination = within(jobs.parentElement!).getByRole('navigation', { name: '복구 작업 목록 페이지' });
 expect(jobs).not.toContainElement(pagination);
 expect(within(pagination).getByRole('status')).toHaveTextContent('1 / 1');
 expect(fetchMock.mock.calls.some(([url]) => url.includes('cursor=older'))).toBe(true);
 expect((await screen.findAllByText('새 JobSet 제출 단계의 복구 확인 정보 부족으로 인해 복구 작업 보류')).length).toBeGreaterThan(0);
 const history = within(screen.getByRole('region',{name:'abc123 사건 이력'}));
 expect(screen.queryByRole('button',{name:'abc123 상세 조치'})).not.toBeInTheDocument();
 await user.click(history.getByRole('button',{name:'held-1 상세 조치'}));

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
  reason:'user_cancelled_before_placement',message:'user_cancelled_before_placement',rawStatus:'unavailable',
 };
 vi.stubGlobal('fetch', vi.fn(async (url:string) =>
  url.startsWith('/api/admin/gpus') ? new Response('{}',{status:502}) : Response.json({items:[event],nextCursor:null}),
 ));
 render(<AdminPage view="recovery" />);
 await screen.findByRole('heading',{name:'878e7ffa 작업 복구 흐름'});
 const timeline=screen.getByRole('region',{name:'878e7ffa 사건 이력'});
 expect(timeline).toHaveTextContent('사용자 취소');
 expect(timeline).not.toHaveTextContent('배치 전 취소');
 expect(screen.getByRole('button',{name:'복구 미실행 1'})).toBeInTheDocument();
 await userEvent.click(within(timeline).getByRole('button',{name:'cancel-result 자세히 보기'}));
 const dialog=within(screen.getByRole('dialog'));
 expect(dialog.getByLabelText('선택한 사건')).toHaveTextContent('배치 전 취소');
 const raw=within(dialog.getByRole('region',{name:'사건 발행 정보'}));
 expect(raw.getByRole('heading',{name:'사건 발행 정보'})).toBeVisible();
 expect(dialog.queryByRole('region',{name:'사건 상세 근거'})).not.toBeInTheDocument();
 expect(dialog.queryByText('원본 로그를 불러오지 못했습니다.')).not.toBeInTheDocument();
 expect(raw.getByText('IGNORED')).toBeVisible();
 expect(raw.getByText('user_cancelled_before_placement')).toBeVisible();
 expect(screen.queryByRole('button',{name:/상세 조치/})).not.toBeInTheDocument();
});

it('opens only the selected row in a dialog and exposes its linked original log', async () => {
 const common = {jobId:'sample-job',node:'',source:'job-watcher',class:'recovery',origin:'platform',topic:'job.lifecycle',
  suggestedAction:'',category:'',reason:'',recoveryId:'preview-recovery',phase:''};
 const events = [
  {...common,id:'submitted-row',type:'job.submitted',generation:1,cluster:'',time:'2026-12-16T02:00:35Z',message:'submission metadata'},
  {...common,id:'resumed-row',type:'job.resumed',generation:2,cluster:'eks-b',time:'2026-12-16T02:03:10Z',
   message:'',raw:{log_line:'trainer resumed in generation 2'},rawSourceEventId:'resumed-row'},
  {...common,id:'decision-row',type:'recovery.decided',generation:2,cluster:'eks-b',time:'2026-12-16T02:04:32Z',phase:'RECOVERED',message:''},
  {...common,id:'cancelled-row',type:'job.cancelled',generation:2,cluster:'eks-b',time:'2026-12-16T02:05:00Z',
   reason:'user',message:'user',raw:null,rawStatus:'not_recorded'},
 ];
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:events,nextCursor:null})));
 const user=userEvent.setup();
 render(<AdminPage view="recovery"/>);

 await user.click(await screen.findByRole('button',{name:'resumed-row 자세히 보기'}));
 const resumed=within(screen.getByRole('dialog',{name:'학습 재개 사건 상세'}));
 expect(resumed.getByLabelText('선택한 사건')).toHaveTextContent('세대2');
 expect(resumed.getByLabelText('선택한 사건')).toHaveTextContent('eks-b');
 expect(resumed.queryByText('submission metadata')).not.toBeInTheDocument();
 const evidence = within(resumed.getByRole('region',{name:'사건 상세 근거'}));
 await user.click(evidence.getByText('원본 raw · init 오류 상세'));
 expect(evidence.getByText(/trainer resumed in generation 2/)).toBeVisible();
 await user.keyboard('{Escape}');

 await user.click(screen.getByRole('button',{name:'submitted-row 자세히 보기'}));
 const submitted=within(screen.getByRole('dialog',{name:'작업 제출 사건 상세'}));
 expect(submitted.getByLabelText('선택한 사건')).toHaveTextContent('세대1');
 expect(within(submitted.getByRole('region',{name:'사건 상세 근거'})).getByText('submission metadata')).toBeVisible();
 expect(submitted.queryByText(/trainer resumed in generation 2/)).not.toBeInTheDocument();
 await user.keyboard('{Escape}');

 await user.click(screen.getByRole('button',{name:'cancelled-row 자세히 보기'}));
 const cancelled=within(screen.getByRole('dialog',{name:'사용자 취소 사건 상세'}));
 expect(cancelled.queryByRole('region',{name:'사건 상세 근거'})).not.toBeInTheDocument();
 expect(cancelled.getByRole('region',{name:'사건 발행 정보'})).toHaveTextContent('job.cancelled');
});

it('shows an unknown cause and verified execution for a legacy recovery result', async () => {
 const event = {
  id:'recovered-result',type:'recovery.decided',time:'2026-12-07T06:58:39Z',jobId:'0b24fea4',generation:2,
  cluster:'eks-a',node:'',source:'recovery-controller',class:'recovery',origin:'unknown',topic:'recovery.decisions',
  suggestedAction:'',category:'',recoveryId:'recovery-0b24fea4',phase:'RECOVERED',
  reason:'verified placement, restore and first completed step',message:'verified placement, restore and first completed step',
 };
 vi.stubGlobal('fetch', vi.fn(async (url:string) =>
  url.startsWith('/api/admin/gpus') ? new Response('{}',{status:502}) : Response.json({items:[event],nextCursor:null}),
 ));
 render(<AdminPage view="recovery" />);
 await screen.findByRole('heading',{name:'0b24fea4 작업 복구 흐름'});
 const flow=screen.getByRole('region',{name:'0b24fea4 복구 흐름'});
 expect(flow).toHaveTextContent('미확정');
 expect(flow).toHaveTextContent('복원 후 학습 재개 확인 완료');
 await userEvent.click(screen.getByRole('button',{name:'recovered-result 자세히 보기'}));
 const evidence = within(screen.getByRole('region',{name:'사건 상세 근거'}));
 expect(evidence.getByText('verified placement, restore and first completed step')).toBeVisible();
});

it('groups the same job across generations and lists the newest events after loading its history', async () => {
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
 render(<AdminPage view="recovery" />);

 await screen.findByRole('heading',{name:'f3c5825a 작업 복구 흐름'});
 const history=screen.getByRole('region',{name:'f3c5825a 사건 이력'});
 expect(within(history).getAllByRole('list').map(list => list.getAttribute('aria-label'))).toEqual(['세대 2 사건', '세대 1 사건']);
 expect(screen.getByRole('button',{name:'복구 완료 1'})).toBeInTheDocument();
 expect(fetchMock.mock.calls.some(([url]) => url.includes('cursor=older'))).toBe(true);
 expect(within(history).getAllByRole('listitem')).toHaveLength(3);
 expect(within(history).getAllByRole('listitem').at(-1)).toHaveTextContent('학습 실패');
 expect(screen.getByRole('button',{name:'전체 1'})).toBeInTheDocument();
});

it('shows six jobs per page without losing rows across the 100-job batch boundary', async () => {
 const jobs = Array.from({length: 112}, (_, index) => {
  const jobId = `job-${index}`;
  return {key:`job:${jobId}`,jobId,status:'attention',current:{
   id:`event-${index}`,jobId,type:'fault.detected',generation:1,
   time:new Date(Date.UTC(2026,11,7,1,0,101-index)).toISOString(),category:'infra',cluster:'eks-a',
  }};
 });
 const fetchMock = vi.fn(async (url: string) => {
  const query = new URL(url, 'https://preview.invalid').searchParams;
  if (query.get('view') === 'counts') return Response.json({counts:{all:112,attention:112,running:0,recovered:0,inactive:0}});
  if (query.get('view') === 'history') {
   const selected = jobs.find(job => job.key === query.get('key'));
   return Response.json({items:selected ? [selected.current] : []});
  }
  const offset = Number(query.get('offset'));
  return Response.json({jobs:jobs.slice(offset,offset+100)});
 });
 vi.stubGlobal('fetch',fetchMock);
 const user = userEvent.setup();
 render(<AdminPage view="recovery" />);
 const page = () => within(screen.getByRole('navigation',{name:'복구 작업 목록 페이지'}));
 const visibleJobs = () => within(screen.getByRole('navigation',{name:'작업별 복구 목록'})).getAllByRole('button');
 const matchingCalls = (view: string) => fetchMock.mock.calls.filter(([url]) => url.includes(`view=${view}`));
 await screen.findByRole('button',{name:'전체 112'});
 expect(page().getByRole('status')).toHaveTextContent('1 / 19');
 expect(visibleJobs()).toHaveLength(6);
 for (let index=0; index<15; index++) {
  await user.click(page().getByRole('button',{name:'다음 페이지'}));
 }
 expect(page().getByRole('status')).toHaveTextContent('16 / 19');
 expect(matchingCalls('jobs')).toHaveLength(1);
 await user.click(page().getByRole('button',{name:'다음 페이지'}));
 await screen.findByRole('heading',{name:'job-96 작업 복구 흐름'});
 expect(page().getByRole('status')).toHaveTextContent('17 / 19');
 expect(visibleJobs().map(button => button.querySelector('code')?.textContent)).toEqual(
  ['job-96','job-97','job-98','job-99','job-100','job-101'],
 );
 await user.click(page().getByRole('button', {name: '다음 페이지'}));
 expect(screen.getByRole('heading',{name:'job-102 작업 복구 흐름'})).toBeVisible();
 await user.click(page().getByRole('button', {name: '다음 페이지'}));
 expect(visibleJobs()).toHaveLength(4);
 expect(page().getByRole('button',{name:'다음 페이지'})).toBeDisabled();
 expect(matchingCalls('jobs').map(([url]) => new URL(url, 'https://preview.invalid').searchParams.get('offset'))).toEqual(['0','100']);
 expect(matchingCalls('counts')).toHaveLength(1);
});

it('shows only cause, cluster, time and job filters on the recovery overview',()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[],nextCursor:null})));
 render(<AdminPage view="recovery"/>);
 expect(screen.getByRole('combobox',{name:'장애 원인'})).toBeInTheDocument();
 expect(screen.getByRole('combobox',{name:'클러스터'})).toBeInTheDocument();
 expect(screen.queryByRole('combobox',{name:'사건'})).not.toBeInTheDocument();
 expect(screen.queryByRole('combobox',{name:'결과'})).not.toBeInTheDocument();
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
 render(<AdminPage view="recovery" />);
 await screen.findByText('inside-a');
 const user=userEvent.setup();
 await selectFilter(user,'클러스터','eks-a');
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
 render(<AdminPage view="recovery" />);
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveAttribute('placeholder','선택');
 expect(screen.getByRole('textbox',{name:'발생 시각 종료'})).toHaveAttribute('placeholder','선택');
 expect(screen.queryByLabelText('발생 시각 시작 (KST)')).not.toBeInTheDocument();
});

it('places a labeled job search in the main filter row',()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[],nextCursor:null})));
 render(<AdminPage view="recovery" />);
 const search=screen.getByRole('textbox',{name:'작업 ID'});
 expect(search).toHaveAttribute('placeholder','작업 ID 검색');
 expect(search.closest('.admin-incident-filters')).not.toBeNull();
 expect(screen.getByText('작업 ID')).toBeInTheDocument();
 expect(screen.queryByText('작업 ID 필터')).not.toBeInTheDocument();
 expect(search.parentElement?.querySelector('svg')).toHaveAttribute('aria-hidden','true');
});

it('uses the sidebar-selected view and preserves filters across view changes', async()=>{
 vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(
  url.includes('view=counts') ? {counts:{all:0,attention:0,running:0,recovered:0,inactive:0}} : {jobs:[]},
 )));
 const {rerender}=render(<AdminPage/>);
 expect(screen.getByRole('region',{name:'GPU 현황'})).toBeVisible();
 expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
 expect(screen.queryByRole('textbox',{name:'작업 ID'})).not.toBeInTheDocument();
 rerender(<AdminPage view="recovery"/>);
 await userEvent.type(screen.getByRole('textbox',{name:'작업 ID'}),'abc123');
 rerender(<AdminPage view="gpu"/>);
 expect(screen.queryByRole('textbox',{name:'작업 ID'})).not.toBeInTheDocument();
 rerender(<AdminPage view="recovery"/>);
 expect(screen.getByRole('textbox',{name:'작업 ID'})).toHaveValue('abc123');
});
