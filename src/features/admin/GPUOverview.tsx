import { useEffect, useState, type CSSProperties } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Selector } from '@astryxdesign/core/Selector';
import { Heading, Text } from '@astryxdesign/core/Text';
import { formatDateTime } from '../training/lib/format';
import '../incidents/incidents.css';
import './gpu.css';

interface Pod { namespace: string; name: string; jobId: string; generation: string; phase: string; requested: number }
export interface GPUJobSelection extends Pod { cluster: string }
interface Node { requestsKnown?: boolean; readyKnown?: boolean; name: string; ready: boolean; unschedulable: boolean; registered: boolean; product: string; capacity: number; allocatable: number; requested: number; unallocated: number; pods: Pod[] }
interface Device { node: string; uuid: string; index: string; product: string; sampledAt: string; utilization: number | null; memoryUsedMiB: number | null; memoryFreeMiB: number | null; temperature: number | null }
interface Snapshot { inventoryStatus?: string; clusters?: string[]; cluster: string; observedAt: string; metricsStatus: string; nodes: Node[]; devices: Device[] }
const telemetry: Record<string,string> = {
 no_data: '사용률·메모리·온도 지표가 없습니다. GPU 및 수집기 등록 상태를 확인하세요.',
 partial: '일부 지표가 누락되었거나 오래되어 표시하지 않습니다.',
 error: 'GPU 센서 지표를 조회하지 못했습니다. 노드의 GPU 요청량과 센서 사용률은 별도로 수집합니다.',
 unconfigured: 'GPU 센서 수집 연결이 설정되지 않았습니다.',
};
const measure = (value: number | null, unit: string) => value == null ? '수집 안 됨' : `${value.toLocaleString()}${unit}`;

export function GPUOverview({onOpenJob,onClusterChange}: {onOpenJob?: (job: GPUJobSelection)=>void;onClusterChange?:()=>void}) {
 const [cluster,setCluster]=useState('');
 return <GPUClusterPanel key={cluster} cluster={cluster} onCluster={value=>{setCluster(value);onClusterChange?.();}} onOpenJob={onOpenJob} />;
}
const inventoryMessages:Record<string,string>={
 no_data:'클러스터 수집 데이터가 없습니다. EKS 미구축 또는 수집 미연결 여부를 확인하세요.',
 stale:'클러스터 지표가 오래되어 현재 GPU 수량으로 표시하지 않습니다.',
 unavailable:'클러스터 상태 수집기가 응답하지 않습니다. 현재 수량을 확인할 수 없습니다.',
 error:'클러스터 지표 조회에 실패했습니다. 현재 수량을 확인할 수 없습니다.',
 unconfigured:'EKS GPU 모니터링 연결이 설정되지 않았습니다.',
 partial:'일부 노드·예약 지표가 누락되었습니다. 확인된 노드만 표시하고 미확정 요청량은 숨깁니다.',
};
function GPUClusterPanel({cluster,onCluster,onOpenJob}: {cluster:string;onCluster:(cluster:string)=>void;onOpenJob?: (job:GPUJobSelection)=>void}) {
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();let timer:ReturnType<typeof setTimeout>;
  function schedule(){timer=setTimeout(()=>{if(document.hidden)schedule();else void load();},15000);}
  async function load(){
   try{
    const response=await fetch(`/api/admin/gpus${cluster?`?cluster=${encodeURIComponent(cluster)}`:''}`,{signal:abort.signal});
    if(!response.ok)throw new Error(`GPU 현황을 불러오지 못했습니다 (HTTP ${response.status}).`);
    const result:Snapshot=await response.json();
    if(!result.cluster?.startsWith('eks-'))throw new Error('EKS GPU 조회 API 배포를 확인하세요.');
    if(!Array.isArray(result.nodes)||!Array.isArray(result.devices)||!result.observedAt)throw new Error('GPU 현황 응답 형식을 확인할 수 없습니다.');
    if(!abort.signal.aborted){setSnapshot(result);setError('');}
   }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'GPU 현황을 불러오지 못했습니다.');}
   finally{if(!abort.signal.aborted)schedule();}
  }
  void load();return()=>{abort.abort();clearTimeout(timer);};
 },[refresh,cluster]);
 const available=snapshot && ([undefined,'ok'].includes(snapshot.inventoryStatus)||(snapshot.inventoryStatus==='partial'&&snapshot.nodes.length>0));
 const requestsKnown=snapshot?.nodes.filter(node=>node.readyKnown!==false&&node.ready&&!node.unschedulable).every(node=>node.requestsKnown!==false);
 const readyNodes=snapshot?.nodes.filter(node=>node.readyKnown!==false&&node.ready)??[];
 const schedulableNodes=readyNodes.filter(node=>!node.unschedulable);
 const registeredCapacity=snapshot?.nodes.reduce((sum,node)=>sum+node.capacity,0)??0;
 const readyCapacity=readyNodes.reduce((sum,node)=>sum+node.capacity,0);
 const totals=schedulableNodes.reduce((sum,node)=>({capacity:sum.capacity+node.capacity,allocatable:sum.allocatable+node.allocatable,requested:sum.requested+node.requested,unallocated:sum.unallocated+node.unallocated}),{capacity:0,allocatable:0,requested:0,unallocated:0});
 const requestPercent = totals && requestsKnown && totals.allocatable > 0
  ? Math.round(totals.requested / totals.allocatable * 100)
  : null;
 const ready = snapshot?.nodes.filter(node=>node.readyKnown!==false&&node.ready).length ?? 0;
 const blocked = snapshot?.nodes.filter(node=>node.unschedulable).length ?? 0;

 return <section className="admin-section" aria-label="EKS GPU 현황">
  <Card padding={5}><VStack gap={4}>
   <div className="admin-section-header">
    <VStack gap={1}>
     <Heading level={2}>EKS GPU 현황</Heading>
     {snapshot&&<Text type="supporting">
      조회 시각 <time dateTime={snapshot.observedAt}>{formatDateTime(snapshot.observedAt)}</time> · 15초마다 갱신
     </Text>}
    </VStack>
    <div className="admin-gpu-controls">
     {snapshot&&<Selector label="EKS 클러스터" width={160} value={snapshot.cluster} onChange={onCluster} options={(snapshot.clusters??[snapshot.cluster]).map(value=>({value,label:value}))} />}
     <button type="button" className="incident-refresh" aria-label="GPU 현황 새로고침" title="새로고침" onClick={()=>setRefresh(n=>n+1)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
       <path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 4v7h-7" />
      </svg>
     </button>
    </div>
   </div>
   {error&&<Banner status="error" role="alert" title="GPU 현황 조회 실패" description={snapshot?`${error} 아래는 마지막으로 확인한 값입니다.`:error} />}
   {!snapshot&&!error&&<Text color="secondary">GPU 현황을 불러오는 중입니다.</Text>}
   {snapshot&&inventoryMessages[snapshot.inventoryStatus??'']&&<Text color="secondary">{inventoryMessages[snapshot.inventoryStatus??'']}</Text>}
   {available&&totals&&<>
    <dl className="admin-gpu-stats">
     {[
      {label:'Ready GPU',value:readyCapacity,tone:'registered'},
      {label:'할당 가능 총량',value:totals.allocatable,tone:'allocatable'},
      {label:'컨테이너 요청량',value:requestsKnown?totals.requested:null,tone:'requested'},
      {label:'미할당 참고',value:requestsKnown?totals.unallocated:null,tone:'unallocated'},
     ].map(({label,value,tone})=>{
      const percent=value===null||readyCapacity<=0?0:Math.min(100,Math.max(0,value/readyCapacity*100));
      const ringStyle={'--gpu-ring-fill':`${percent}%`} as CSSProperties;
      return <div key={label} className="admin-gpu-stat">
       <dt><Text type="supporting" color="secondary">{label}</Text></dt>
       <dd className="admin-gpu-ring" data-tone={tone} style={ringStyle}>
        <span className="admin-gpu-ring-value" data-unknown={value===null||undefined}>{value===null?'미확인':`${value}개`}</span>
       </dd>
      </div>;
     })}
    </dl>
    <Text type="supporting" color="secondary">원형 게이지는 Ready GPU {readyCapacity}개 기준입니다. Kubernetes 등록 총량 {registeredCapacity}개에는 NotReady 노드가 남아 있을 수 있습니다. 할당 가능·요청·미할당 수는 Ready이며 배치가 허용된 노드만 집계합니다.</Text>
    <div className="admin-gpu-overview">
     <div className="admin-gpu-panel">
      <div className="admin-gpu-panel-header">
       <Heading level={3}>할당 가능 총량 대비 요청</Heading>
       {requestPercent!==null&&<Text weight="semibold" hasTabularNumbers>{requestPercent}%</Text>}
      </div>
      {requestPercent!==null?<ProgressBar label="할당 가능 총량 대비 GPU 요청 비율" isLabelHidden value={Math.min(requestPercent,100)} variant="accent" />:
       <Text type="supporting" color="secondary">비율을 계산할 수 없습니다.</Text>}
      <Text type="supporting" color="secondary">배치된 비종료 Pod의 컨테이너 요청 기준입니다. 실제 GPU 사용률은 아래 센서 현황에서 확인할 수 있습니다.</Text>
     </div>
     <div className="admin-gpu-panel">
      <Heading level={3}>노드 상태</Heading>
      <div className="admin-node-summary">
       <Badge variant="success" label={`Ready ${ready} / ${snapshot.nodes.length}`} />
       <Badge variant={snapshot.nodes.length>ready?'warning':'neutral'} label={`NotReady·미확인 ${snapshot.nodes.length-ready}`} />
       <Badge variant={blocked>0?'warning':'neutral'} label={`배치 중지 ${blocked}`} />
      </div>
     </div>
    </div>
   </>}
  </VStack></Card>
  {available&&<div className="admin-section">
   <Card padding={5}><VStack gap={3}>
    <Heading level={2}>노드별 GPU와 작업</Heading>
    {snapshot.nodes.length===0?<Text>등록된 GPU 노드가 없습니다.</Text>:<div className="incident-table-wrap admin-table-wrap" role="region" aria-label="EKS 노드 GPU 현황" tabIndex={0}>
     <table className="incident-table admin-table gpu-table"><caption>요청량과 미할당 수는 참고 값이며, GPU init·sidecar 예약을 확인할 수 없으면 미확인으로 표시합니다.</caption>
      <thead><tr>{['노드','상태','GPU 모델','총량 / 할당 가능','요청 / 미할당','GPU 요청 Pod·작업','상세'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{snapshot.nodes.map(node=><tr key={node.name}>
       <th scope="row">{node.name}</th>
       <td><div className="admin-node-badges">
        <Badge variant={node.readyKnown===false?'neutral':node.ready?'success':'error'} label={node.readyKnown===false?'상태 미확인':node.ready?'Ready':'NotReady'} />
        {node.unschedulable&&<Badge variant="warning" label="배치 중지" />}
       </div></td>
       <td>{node.registered?(node.product||'모델 미확인'):'GPU 미등록'}</td>
       <td className="admin-numeric gpu-count-cell">{node.capacity} / {node.allocatable}</td><td className="admin-numeric gpu-count-cell">{node.requestsKnown===false?'미확인':`${node.requested} / ${node.unallocated}`}</td>
       <td>{node.pods.length===0?'없음':<ul>{node.pods.map(pod=><li key={`${pod.namespace}/${pod.name}`}>
        <code>{pod.namespace}/{pod.name}{pod.jobId&&` · ${pod.jobId}`}</code>
        <div className="admin-table-secondary">컨테이너 요청 {pod.requested}개 · {pod.phase||'상태 미확인'}{pod.generation&&` · 세대 ${pod.generation}`}{!pod.jobId&&' · 작업 ID 미확인'}</div>
       </li>)}</ul>}</td>
       <td className="gpu-detail-cell">{node.pods.length===0?'—':<ul>{node.pods.map(pod=><li key={`${pod.namespace}/${pod.name}`}>
        {pod.jobId?<button type="button" className="incident-event-action gpu-history-action" onClick={()=>onOpenJob?.({...pod,cluster:snapshot.cluster})}>학습·복구 이력 보기</button>:<span className="admin-table-secondary">작업 ID 미확인</span>}
       </li>)}</ul>}</td>
      </tr>)}</tbody>
     </table>
    </div>}
   </VStack></Card>
   <Card padding={5}><VStack gap={3}>
    <Heading level={2}>GPU 센서 현황</Heading>
    {telemetry[snapshot.metricsStatus]&&<Text color="secondary">{telemetry[snapshot.metricsStatus]}</Text>}
    {snapshot.devices.length>0&&<div className="incident-table-wrap admin-table-wrap" role="region" aria-label="GPU 센서 현황" tabIndex={0}>
     <table className="incident-table admin-table gpu-table"><caption>최근 120초 이내 수집한 센서 값</caption>
      <thead><tr>{['노드·GPU','사용률','메모리 사용 / 여유','온도','최근 유효 수집'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{snapshot.devices.map(device=><tr key={`${device.node}/${device.uuid}/${device.index}`}>
       <th scope="row">{device.node} · GPU {device.index}<div className="admin-table-secondary"><code>{device.uuid}</code> · {device.product}</div></th>
       <td className="admin-numeric">{measure(device.utilization,'%')}</td><td className="admin-numeric">{measure(device.memoryUsedMiB,' MiB')} / {measure(device.memoryFreeMiB,' MiB')}</td>
       <td className="admin-numeric">{measure(device.temperature,' °C')}</td><td>{device.sampledAt.startsWith('0001')?'없음':formatDateTime(device.sampledAt)}</td>
      </tr>)}</tbody>
     </table>
    </div>}
    {snapshot.devices.length===0&&!telemetry[snapshot.metricsStatus]&&<Text color="secondary">표시할 GPU 센서 값이 없습니다.</Text>}
   </VStack></Card>
  </div>}
 </section>;
}
