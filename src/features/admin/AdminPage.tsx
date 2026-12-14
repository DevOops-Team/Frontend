import { IncidentRawDetails } from './IncidentRawDetails';
import { useEffect, useId, useRef, useState } from 'react';
import { GPUOverview, type GPUJobSelection } from './GPUOverview';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { describeIncident, EVENT_FILTER_OPTIONS, RESULT_FILTER_OPTIONS } from '../incidents/presentation';
import { IncidentFeed } from '../incidents/IncidentFeed';
import { ORIGINS, type IncidentEvent } from '../incidents/types';
import { IncidentDateTimeFilter } from './IncidentDateTimeFilter';
import { HoldDetails } from './HoldDetails';
import './gpu.css';

function IncidentFilter({label,value,onChange,options}: {label:string;value:string;onChange:(value:string)=>void;options:ReadonlyArray<{value:string;label:string}>}) {
 const id=useId();
 return <div className="admin-incident-select">
  <span id={id}>{label}</span>
  <select aria-labelledby={id} value={value} onChange={event=>onChange(event.target.value)}>
   {options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
  </select>
 </div>;
}

function JobFlow({job,refreshKey}: {job:GPUJobSelection;refreshKey:number}) {
 const [eventFilter,setEventFilter]=useState('');
 const [resultFilter,setResultFilter]=useState('');
 const [locationFilter,setLocationFilter]=useState('');
 const [timeFrom,setTimeFrom]=useState('');
 const [timeTo,setTimeTo]=useState('');
 const [jobFilter,setJobFilter]=useState('');
 return <IncidentFeed admin refreshKey={refreshKey} hideRefresh jobId={job.jobId} includeLifecycle hideTitle title={`${job.jobId} 작업 전체 흐름`}
  eventFilter={eventFilter} resultFilter={resultFilter} locationFilter={locationFilter} timeFrom={timeFrom} timeTo={timeTo} jobFilter={jobFilter}
  filters={<div className="admin-incident-filter-layout" role="group" aria-label="작업 흐름 필터">
   <div className="admin-incident-filters">
    <IncidentFilter label="사건" value={eventFilter} onChange={setEventFilter} options={EVENT_FILTER_OPTIONS} />
    <IncidentFilter label="결과" value={resultFilter} onChange={setResultFilter} options={RESULT_FILTER_OPTIONS} />
    <IncidentFilter label="위치" value={locationFilter} onChange={setLocationFilter} options={[{value:'',label:'전체'},...['eks-a','eks-b','eks-c','onprem'].map(value=>({value,label:value})),{value:'__unrecorded__',label:'클러스터 미기록'}]} />
    <IncidentDateTimeFilter label="발생 시각 시작" value={timeFrom} max={timeTo} onChange={setTimeFrom} />
    <IncidentDateTimeFilter label="발생 시각 종료" value={timeTo} min={timeFrom} onChange={setTimeTo} />
   </div>
   <div className="admin-incident-filter-bottom"><div className="admin-incident-job-filter admin-incident-job-search">
    <input type="text" aria-label="작업 ID 필터" placeholder="작업 ID 필터" value={jobFilter} onChange={event=>setJobFilter(event.target.value)} />
   </div></div>
  </div>} />;
}

export function AdminPage(){
 const [activeTab,setActiveTab]=useState<'gpu'|'recovery'>('gpu');
 const tabsId=useId();
 const [flowRefresh,setFlowRefresh]=useState(0);
 const [origin,setOrigin]=useState('');
 const [eventFilter,setEventFilter]=useState('');
 const [resultFilter,setResultFilter]=useState('');
 const [locationFilter,setLocationFilter]=useState('');
 const [timeFrom,setTimeFrom]=useState('');
 const [timeTo,setTimeTo]=useState('');
 const [jobId,setJobId]=useState('');
 const [selected,setSelected]=useState<IncidentEvent|null>(null);
 const [gpuJob,setGPUJob]=useState<GPUJobSelection|null>(null);
 const detail=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(selected&&selected.type!=='recovery.held')detail.current?.scrollIntoView?.({block:'start'});},[selected]);
 const selectedDisplay=selected?describeIncident(selected):null;
 const clearDetail=()=>{setSelected(null);setGPUJob(null);};
 return <div className="training-overview-page admin-recovery-page">
  <header className="training-overview-header"><div className="training-overview-intro"><h1>장애복구 관리</h1><p>GPU 자원과 학습 작업의 장애·복구 상태를 확인합니다.</p></div></header>
  <main className="training-overview-content"><div className="admin-dashboard">
  <div className="admin-recovery-tabs" role="tablist" aria-label="장애복구 관리 보기">
   {([{id:'gpu',label:'GPU 현황'},{id:'recovery',label:'장애복구'}] as const).map(tab=><button key={tab.id} type="button" role="tab" id={`${tabsId}-tab-${tab.id}`} aria-controls={`${tabsId}-panel-${tab.id}`} aria-selected={activeTab===tab.id} tabIndex={activeTab===tab.id?0:-1}
    onClick={()=>{setActiveTab(tab.id);clearDetail();}}
    onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'gpu':event.key==='End'?'recovery':activeTab==='gpu'?'recovery':'gpu';setActiveTab(next);clearDetail();document.getElementById(`${tabsId}-tab-${next}`)?.focus();}}>{tab.label}</button>)}
  </div>
  <div role="tabpanel" id={`${tabsId}-panel-gpu`} aria-labelledby={`${tabsId}-tab-gpu`} hidden={activeTab!=='gpu'}>
  {activeTab==='gpu'&&<GPUOverview onClusterChange={()=>setGPUJob(null)} onOpenJob={job=>{setSelected(null);setGPUJob(job);}} />}
  </div>
  <div role="tabpanel" id={`${tabsId}-panel-recovery`} aria-labelledby={`${tabsId}-tab-recovery`} hidden={activeTab!=='recovery'}>
  {activeTab==='recovery'&&<section className="admin-section" aria-label="장애·복구 사건">
   <IncidentFeed admin recoveryOverview includeLifecycle locationFilter={locationFilter} timeFrom={timeFrom} timeTo={timeTo} eventFilter={eventFilter} resultFilter={resultFilter} origin={origin} jobId={jobId.trim()} title="전체 장애·복구 사건" onSelect={event=>{setGPUJob(null);setSelected(event);}}
    filters={<div className="admin-incident-filter-layout" role="group" aria-label="장애·복구 필터"
     onClickCapture={event=>{if((event.target as HTMLElement).closest('label')?.closest('.admin-incident-filters')){event.preventDefault();event.stopPropagation();}}}><div className="admin-incident-filters">
     <IncidentFilter label="사건" value={eventFilter} onChange={value=>{setEventFilter(value);clearDetail();}} options={EVENT_FILTER_OPTIONS} />
     <IncidentFilter label="결과" value={resultFilter} onChange={value=>{setResultFilter(value);clearDetail();}} options={RESULT_FILTER_OPTIONS} />
     <IncidentFilter label="원인·사유" value={origin} onChange={value=>{setOrigin(value);clearDetail();}} options={[{value:'',label:'전체'},...Object.entries(ORIGINS).map(([value,label])=>({value,label}))]} />
     <IncidentFilter label="위치" value={locationFilter} onChange={value=>{setLocationFilter(value);clearDetail();}} options={[
      {value:'',label:'전체'},...['eks-a','eks-b','eks-c','onprem'].map(value=>({value,label:value})),
      {value:'__unrecorded__',label:'클러스터 미기록'},
     ]} />
     <IncidentDateTimeFilter label="발생 시각 시작" value={timeFrom} max={timeTo} onChange={value=>{setTimeFrom(value);clearDetail();}} />
     <IncidentDateTimeFilter label="발생 시각 종료" value={timeTo} min={timeFrom} onChange={value=>{setTimeTo(value);clearDetail();}} />
     <div className="admin-incident-job-field">
      <span id={`${tabsId}-job-search-label`}>작업 ID</span>
      <div className="admin-incident-job-search">
       <input type="text" aria-labelledby={`${tabsId}-job-search-label`} placeholder="작업 id 검색" value={jobId} onChange={event=>{setJobId(event.target.value);clearDetail();}} />
       <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
      </div>
     </div>
    </div>
    </div>} />
  </section>}
  </div>
  <div ref={detail} className="admin-details">
  {gpuJob&&<Dialog purpose="info" isOpen onOpenChange={open=>{if(!open)setGPUJob(null);}} width={1200}>
   <Layout header={<DialogHeader title={`${gpuJob.jobId} 작업 흐름 상세`} endContent={<button type="button" className="incident-refresh" aria-label={`${gpuJob.jobId} 작업 전체 흐름 새로고침`} title="새로고침" onClick={()=>setFlowRefresh(n=>n+1)}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 4v7h-7" /></svg>
   </button>} onOpenChange={open=>{if(!open)setGPUJob(null);}} />} content={<LayoutContent><VStack gap={3}>
    <Text>선택한 GPU 작업: {gpuJob.cluster} · {gpuJob.namespace}/{gpuJob.name} · 세대 {gpuJob.generation||'미확인'}</Text>
    <JobFlow key={`${gpuJob.cluster}/${gpuJob.jobId}`} job={gpuJob} refreshKey={flowRefresh} />
   </VStack></LayoutContent>} />
  </Dialog>}
  {selected?.type==='recovery.held'&&<HoldDetails key={selected.id} event={selected} onClose={()=>setSelected(null)} />}
  {selected&&selectedDisplay&&selected.type!=='recovery.held'&&<VStack gap={3}>
   <Card padding={4}><VStack gap={2}>
    <Heading level={2}>{selectedDisplay.type}{selectedDisplay.phase&&` · ${selectedDisplay.phase.label}`}</Heading>
    <Text>{selectedDisplay.reason}</Text>
    <IncidentRawDetails event={selected}/><details className="admin-incident-raw"><summary>원본 기록</summary>
     <dl className="admin-hold-facts">
      <dt>사건 ID</dt><dd><code>{selected.id}</code></dd>
      <dt>이벤트 유형</dt><dd><code>{selected.type}</code></dd>
      {selected.phase&&<><dt>원본 단계</dt><dd><code>{selected.phase}</code></dd></>}
      {selected.reason&&<><dt>원본 사유</dt><dd><code>{selected.reason}</code></dd></>}
      {selected.message&&selected.message!==selected.reason&&<><dt>원본 메시지</dt><dd>{selected.message}</dd></>}
      {selected.recoveryId&&<><dt>복구 ID</dt><dd><code>{selected.recoveryId}</code></dd></>}
     </dl>
    </details>
   </VStack></Card>
   {selected.jobId||selected.recoveryId?<IncidentFeed key={selected.id} admin jobId={selected.jobId} recoveryId={selected.jobId?undefined:selected.recoveryId} includeLifecycle title={selected.jobId?`${selected.jobId} 작업 전체 흐름`:`${selected.recoveryId} 복구 흐름`} />:<Text>연결된 작업·복구 ID가 없어 이 사건만 표시합니다. 노드나 시각만으로 다른 작업을 연결하지 않습니다.</Text>}
  </VStack>}
  </div>
 </div></main></div>;
}
