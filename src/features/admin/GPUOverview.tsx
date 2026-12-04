import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Grid } from '@astryxdesign/core/Grid';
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
 const requestsKnown=snapshot?.nodes.every(node=>node.requestsKnown!==false);
 const totals=snapshot?.nodes.reduce((sum,node)=>({capacity:sum.capacity+node.capacity,allocatable:sum.allocatable+node.allocatable,requested:sum.requested+node.requested,unallocated:sum.unallocated+node.unallocated}),{capacity:0,allocatable:0,requested:0,unallocated:0});
 return <Card padding={5}><VStack gap={4}>
  <HStack gap={3} vAlign="center"><StackItem size="fill"><Heading level={2}>EKS GPU 현황</Heading></StackItem><Button label="새로고침" aria-label="GPU 현황 새로고침" variant="secondary" size="sm" onClick={()=>setRefresh(n=>n+1)} /></HStack>
  {error&&<Banner status="error" role="alert" title="GPU 현황 조회 실패" description={snapshot?`${error} 아래는 마지막으로 확인한 값입니다.`:error} />}
  {!snapshot&&!error&&<Text color="secondary">GPU 현황을 불러오는 중입니다.</Text>}
  {snapshot&&<Selector label="EKS 클러스터" width={240} value={snapshot.cluster} onChange={onCluster} options={(snapshot.clusters??[snapshot.cluster]).map(value=>({value,label:value}))} />}
  {snapshot&&inventoryMessages[snapshot.inventoryStatus??'']&&<Text color="secondary">{inventoryMessages[snapshot.inventoryStatus??'']}</Text>}
  {snapshot&&available&&totals&&<>
   <Text type="supporting">{snapshot.cluster} · 조회 시각 <time dateTime={snapshot.observedAt}>{formatDateTime(snapshot.observedAt)}</time> · 읽기 전용 · 15초마다 갱신</Text>
   <Grid columns={{minWidth:160}} gap={3}>{[['등록 GPU',totals.capacity],['할당 가능 총량',totals.allocatable],['컨테이너 요청량',requestsKnown?totals.requested:'미확인'],['미할당 참고',requestsKnown?totals.unallocated:'미확인']].map(([label,value])=><Card key={label} padding={3}><VStack gap={1}><Text type="supporting">{label}</Text><Text type="large" weight="semibold">{typeof value==='number'?`${value}개`:value}</Text></VStack></Card>)}</Grid>
   <Text color="secondary">수량은 EKS에서 수집한 NVIDIA GPU 리소스 단위입니다. 요청량은 배치된 비종료 Pod의 컨테이너 요청 합계이며, 미할당은 이 기준의 참고 값입니다. GPU init/sidecar 예약은 확정할 수 없어 미확인으로 표시합니다. 실제 사용률이나 배치 가능성을 보장하지 않습니다.</Text>
   {snapshot.nodes.length===0?<Text>등록된 GPU 노드가 없습니다.</Text>:<div className="incident-table-wrap" role="region" aria-label="EKS 노드 GPU 현황" tabIndex={0}>
    <table className="incident-table gpu-table"><caption>노드별 GPU 등록 및 할당 요청 현황</caption><thead><tr>{['노드','상태','GPU 모델','총량 / 할당 가능','요청 / 미할당','GPU 요청 Pod·작업'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
     <tbody>{snapshot.nodes.map(node=><tr key={node.name}>
      <th scope="row">{node.name}</th><td>{node.readyKnown===false?'상태 미확인':node.ready?'Ready':'NotReady'}{node.unschedulable&&<div>배치 중지</div>}</td><td>{node.registered?(node.product||'모델 미확인'):'GPU 미등록'}</td>
      <td>{node.capacity} / {node.allocatable}</td><td>{node.requestsKnown===false?'미확인':`${node.requested} / ${node.unallocated}`}</td>
      <td>{node.pods.length===0?'없음':<ul>{node.pods.map(pod=><li key={`${pod.namespace}/${pod.name}`}>{pod.jobId?<Button label={`${pod.namespace}/${pod.name} · ${pod.jobId} 흐름 보기`} variant="ghost" size="sm" onClick={()=>onOpenJob?.({...pod,cluster:snapshot.cluster})} />:<code>{pod.namespace}/{pod.name}</code>}<div>컨테이너 요청 {pod.requested}개 · {pod.phase||'상태 미확인'}{pod.generation&&` · 세대 ${pod.generation}`}{!pod.jobId&&' · 작업 ID 미확인'}</div></li>)}</ul>}</td>
     </tr>)}</tbody>
    </table>
   </div>}
   {telemetry[snapshot.metricsStatus]&&<Text color="secondary">{telemetry[snapshot.metricsStatus]}</Text>}
   {snapshot.devices.length>0&&<div className="incident-table-wrap" role="region" aria-label="GPU 센서 현황" tabIndex={0}><table className="incident-table gpu-table"><caption>GPU별 센서 값 · 최근 120초 이내 수집 값만 표시</caption>
    <thead><tr>{['노드·GPU','사용률','메모리 사용 / 여유','온도','최근 유효 수집'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{snapshot.devices.map(device=><tr key={`${device.node}/${device.uuid}/${device.index}`}><th scope="row">{device.node} · GPU {device.index}<div><code>{device.uuid}</code></div><div>{device.product}</div></th><td>{measure(device.utilization,'%')}</td><td>{measure(device.memoryUsedMiB,' MiB')} / {measure(device.memoryFreeMiB,' MiB')}</td><td>{measure(device.temperature,' °C')}</td><td>{device.sampledAt.startsWith('0001')?'없음':formatDateTime(device.sampledAt)}</td></tr>)}</tbody>
   </table></div>}
  </>}
 </VStack></Card>;
}
