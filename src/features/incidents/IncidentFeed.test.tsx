import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { IncidentFeed } from './IncidentFeed';
afterEach(()=>vi.unstubAllGlobals());
it('training uses the job-scoped refusal endpoint and hides non-refusal responses', async()=>{
 const fetchMock=vi.fn(async()=>new Response(JSON.stringify({items:[
  {id:'u',type:'fault.detected',topic:'gpu.fault',category:'app',suggestedAction:'refuse',origin:'user',time:'2026-12-04T00:00:00Z',generation:1,jobId:'abc123',message:'batch size too large'},
  {id:'p',type:'job.failed',origin:'platform',time:'2026-12-04T00:00:00Z',message:'private node failure'},
 ],nextCursor:null})));
 vi.stubGlobal('fetch',fetchMock);
 render(<IncidentFeed jobId="abc123" title="사용자 오류·거절 사유" />);
 expect(await screen.findByText('batch size too large')).toBeInTheDocument();
 expect(screen.queryByText('private node failure')).not.toBeInTheDocument();
 expect(fetchMock).toHaveBeenCalledWith('/api/jobs/abc123/incidents',expect.anything());
});

it('the training right timeline never requests or renders infrastructure and normal lifecycle events', async()=>{
 const { RunPage }=await import('../training/components/RunOverview');
 const fetchMock=vi.fn(async(url:string)=>{
  // GPU-368: 학습 화면 타임라인은 /timeline만 읽는다 (사용자에게 보여 줄 사건만 서버가 골라 줌)
  const body=url.endsWith('/timeline')?[{time:'2026-12-04T00:00:00Z',generation:1,kind:'failed',message:'reduce batch size'}]:
   url.endsWith('/files')?[]:
   {id:'abc123',name:'demo',model:'gpt2',strategy:'ddp',gpus:1,status:'FAILED',generation:1,jobsetName:'job-abc123-g0001',queue:'queue-light',phase:'Failed',recoveryCount:1,createdAt:'2026-12-04T00:00:00Z',updatedAt:'2026-12-04T00:00:00Z',progress:null,statusMessage:'private infrastructure failure'};
  return new Response(JSON.stringify(body));
 });
 vi.stubGlobal('fetch',fetchMock);
 render(<RunPage id="abc123" onBack={()=>{}} />);
 expect(await screen.findByRole('heading',{name:'타임라인'})).toBeInTheDocument();
 expect(await screen.findByText('reduce batch size')).toBeInTheDocument();
 expect(screen.queryByText('private infrastructure failure')).not.toBeInTheDocument();
 expect(screen.queryByRole('heading',{name:'실행 기록'})).not.toBeInTheDocument();
 expect(fetchMock.mock.calls.some(([url])=>url.endsWith('/events'))).toBe(false);
 expect(fetchMock.mock.calls.some(([url])=>url.endsWith('/incidents'))).toBe(false);
});

it('HOLD-only keeps the same seven incident columns and its detail action', async()=>{
 const held={id:'held-1',type:'recovery.held',topic:'recovery.action',suggestedAction:'hold',
  jobId:'held-job',generation:2,time:'2026-12-07T00:00:00Z',cluster:'eks-a',node:'node-a',
  source:'controller',class:'infra',origin:'platform',category:'infra',recoveryId:'recovery-1',
  phase:'OLD_RUN_STOPPED',reason:'stage_timeout',message:'Waiting for stop evidence'};
 const fault={...held,id:'fault-1',jobId:'fault-job',type:'fault.detected',message:'Other fault'};
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({items:[held,fault],nextCursor:null}))));
 const onSelect=vi.fn();
 const {rerender}=render(<IncidentFeed admin title="장애·복구 기록" onSelect={onSelect} />);
 await screen.findByRole('button',{name:'held-job 상세 조치'});
 const headers=()=>screen.getAllByRole('columnheader').map(header=>header.textContent);
 expect(headers()).toEqual(['작업·세대','사건','결과','원인·사유','위치','발생 시각','상세']);
 expect(screen.getByText('fault-job')).toBeInTheDocument();
 const action=screen.getByRole('button',{name:'held-job 상세 조치'});
 expect(action).toHaveTextContent(/^상세 조치$/);
 expect(action).toHaveAttribute('data-hold','true');
 const time=document.querySelector('time');
 expect(time?.children).toHaveLength(2);
 expect(time?.children[0].textContent).toMatch(/^\d{4}-\d{2}-\d{2}$/);
 expect(time?.children[1].textContent).toMatch(/^\d{2}:\d{2}:\d{2}$/);
 rerender(<IncidentFeed admin resultFilter="보류" title="장애·복구 기록" onSelect={onSelect} />);
 expect(headers()).toEqual(['작업·세대','사건','결과','원인·사유','위치','발생 시각','상세']);
 expect(screen.queryByText('fault-job')).not.toBeInTheDocument();
 expect(screen.getByText('eks-a')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'held-job 상세 조치'}));
 expect(onSelect).toHaveBeenCalledWith(held);
 rerender(<IncidentFeed admin title="장애·복구 기록" onSelect={onSelect} />);
 expect(headers()).toHaveLength(7);
 expect(screen.getByText('fault-job')).toBeInTheDocument();
});

it('groups unlinked detection and HOLD by explicit IDs, including in the HOLD filter', async()=>{
 const fault={id:'unlinked-fault',type:'fault.detected',time:'2026-12-07T00:00:00Z',
  generation:null,cluster:'eks-a',node:'node-a',origin:'unknown',topic:'gpu.fault',recoveryId:'',phase:'',reason:'',message:'signal'};
 const held={...fault,id:'unlinked-held',type:'recovery.held',time:'2026-12-07T00:00:10Z',
  sourceEventId:fault.id,recoveryId:fault.id,phase:'RECEIVED',recoveryState:'HOLD'};
 const unrelated={...fault,id:'unrelated',message:'separate signal'};
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items:[held,unrelated,fault],nextCursor:null})));
 const onSelect=vi.fn();
 const {rerender}=render(<IncidentFeed admin title="연결 사건" onSelect={onSelect} />);
 const group=await screen.findByRole('button',{name:'작업 미연결 사건 2건'});
 expect(screen.queryByText('undefined')).not.toBeInTheDocument();
 fireEvent.click(group);
 const history=screen.getByRole('list',{name:'작업 미연결 사건 이력'});
 const entries=within(history).getAllByRole('listitem');
 expect(entries[0]).toHaveTextContent('장애 감지');
 expect(entries[1]).toHaveTextContent('복구 보류');
 expect(entries[1]).toHaveTextContent('보류');
 rerender(<IncidentFeed admin resultFilter="보류" title="연결 사건" onSelect={onSelect} />);
 expect(screen.getByRole('button',{name:'작업 미연결 사건 2건'})).toHaveAttribute('aria-expanded','true');
 expect(screen.queryByText('separate signal')).not.toBeInTheDocument();
 expect(within(history).getAllByRole('listitem')).toHaveLength(2);
 fireEvent.click(within(history).getByRole('button',{name:'unlinked-held 상세 조치'}));
 expect(onSelect).toHaveBeenCalledWith(held);
});

it('hides checkpoint and progress telemetry from admin history while retaining published recovery actions', async()=>{
 const base={jobId:'history-job',generation:1,time:'2026-12-14T00:00:00Z',origin:'platform',cluster:'eks-a',reason:'',recoveryId:'r1'};
 const items=[
 {...base,id:'fault',type:'fault.detected',message:'actual fault'},
 {...base,id:'request',type:'recovery.action',phase:'REQUESTED',message:'recovery submitted'},
 {...base,id:'stop',type:'job.stopped',message:'actual stop'},
 {...base,id:'ckpt',type:'checkpoint.approved',message:'checkpoint telemetry'},
 {...base,id:'progress',type:'job.progress',message:'progress telemetry'},
 ];
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({items,nextCursor:null})));
 const {rerender}=render(<IncidentFeed admin recoveryOverview includeLifecycle title="사건"/>);
 const history=await screen.findByRole('region',{name:'history-job 사건 이력'});
 expect(history).toHaveTextContent('recovery submitted');
 expect(history).toHaveTextContent('actual fault');
 expect(history).toHaveTextContent('actual stop');
 expect(screen.queryByText('checkpoint telemetry')).not.toBeInTheDocument();
 expect(screen.queryByText('progress telemetry')).not.toBeInTheDocument();
 rerender(<IncidentFeed admin jobId="history-job" includeLifecycle title="작업 이력"/>);
 expect(await screen.findByText('recovery submitted')).toBeInTheDocument();
 expect(screen.queryByText('checkpoint telemetry')).not.toBeInTheDocument();
 expect(screen.queryByText('progress telemetry')).not.toBeInTheDocument();
});
