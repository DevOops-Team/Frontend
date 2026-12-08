import { useEffect, useRef, useState } from 'react';
import { GPUOverview, type GPUJobSelection } from './GPUOverview';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { describeIncident, EVENT_FILTER_OPTIONS, RESULT_FILTER_OPTIONS } from '../incidents/presentation';
import { IncidentFeed } from '../incidents/IncidentFeed';
import { ORIGINS, type IncidentEvent } from '../incidents/types';
import { HoldDetails } from './HoldDetails';
import './gpu.css';

export function AdminPage(){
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
 return <Layout height="fill" contentWidth={1440} header={<LayoutHeader hasDivider>
  <Heading level={1}>장애·복구 관리</Heading>
 </LayoutHeader>} content={<LayoutContent><div className="admin-dashboard">
  <GPUOverview onClusterChange={()=>setGPUJob(null)} onOpenJob={job=>{setSelected(null);setGPUJob(job);}} />
  <section className="admin-section" aria-label="장애·복구 사건">
   <IncidentFeed admin locationFilter={locationFilter} timeFrom={timeFrom} timeTo={timeTo} eventFilter={eventFilter} resultFilter={resultFilter} origin={origin} jobId={jobId.trim()} title="전체 장애·복구 사건" onSelect={event=>{setGPUJob(null);setSelected(event);}}
    filters={<div className="admin-incident-filter-layout" role="group" aria-label="장애·복구 필터"><div className="admin-incident-filters">
     <Selector label="사건" width={180} value={eventFilter} onChange={value=>{setEventFilter(value);clearDetail();}} options={EVENT_FILTER_OPTIONS} />
     <Selector label="결과" width={180} value={resultFilter} onChange={value=>{setResultFilter(value);clearDetail();}} options={RESULT_FILTER_OPTIONS} />
     <Selector label="원인·사유" width={180} value={origin} onChange={value=>{setOrigin(value);clearDetail();}} options={[{value:'',label:'전체'},...Object.entries(ORIGINS).map(([value,label])=>({value,label}))]} />
     <Selector label="위치" width={180} value={locationFilter} onChange={value=>{setLocationFilter(value);clearDetail();}} options={[
      {value:'',label:'전체'},...['eks-a','eks-b','eks-c','onprem'].map(value=>({value,label:value})),
      {value:'__unrecorded__',label:'클러스터 미기록'},
     ]} />
     <label className="admin-incident-time">발생 시각 시작 (KST)
      <input type="datetime-local" step="1" value={timeFrom} max={timeTo||undefined} onChange={e=>{setTimeFrom(e.target.value);clearDetail();}} />
     </label>
     <label className="admin-incident-time">발생 시각 종료 (KST)
      <input type="datetime-local" step="1" value={timeTo} min={timeFrom||undefined} onChange={e=>{setTimeTo(e.target.value);clearDetail();}} />
     </label>
    </div>
    <div className="admin-incident-filter-bottom">
     <Text type="supporting">불러온 기록에서 필터링합니다. 이전 기록 더 보기로 조회 범위를 넓힐 수 있습니다.</Text>
     <div className="admin-incident-job-filter"><TextInput label="작업 ID 필터" value={jobId} onChange={value=>{setJobId(value);clearDetail();}} placeholder="예: abc123" /></div>
    </div>
    </div>} />
  </section>
  <div ref={detail} className="admin-details">
  {gpuJob&&<Dialog purpose="info" isOpen onOpenChange={open=>{if(!open)setGPUJob(null);}} width={1200}>
   <Layout header={<DialogHeader title={`${gpuJob.jobId} 작업 흐름 상세`} onOpenChange={open=>{if(!open)setGPUJob(null);}} />} content={<LayoutContent><VStack gap={3}>
    <Text>선택한 GPU 작업: {gpuJob.cluster} · {gpuJob.namespace}/{gpuJob.name} · 세대 {gpuJob.generation||'미확인'}</Text>
    <IncidentFeed key={`${gpuJob.cluster}/${gpuJob.jobId}`} admin jobId={gpuJob.jobId} includeLifecycle title={`${gpuJob.jobId} 작업 전체 흐름`} />
   </VStack></LayoutContent>} />
  </Dialog>}
  {selected?.type==='recovery.held'&&<HoldDetails key={selected.id} event={selected} onClose={()=>setSelected(null)} />}
  {selected&&selectedDisplay&&selected.type!=='recovery.held'&&<VStack gap={3}>
   <Card padding={4}><VStack gap={2}>
    <Heading level={2}>{selectedDisplay.type}{selectedDisplay.phase&&` · ${selectedDisplay.phase.label}`}</Heading>
    <Text>{selectedDisplay.reason}</Text>
    <details className="admin-incident-raw"><summary>원본 기록</summary>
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
 </div></LayoutContent>} />;
}
