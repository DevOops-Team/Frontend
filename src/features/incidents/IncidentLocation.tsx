import type { IncidentEvent } from './types';
import { describeIncident } from './presentation';

const labels = {
 same_node_name: '이전 배치와 같은 노드명',
 different_node: '다른 노드로 재배치',
 unknown: '이전 배치 정보 부족 · 비교 불가',
};

export function IncidentLocation({event}:{event:IncidentEvent}) {
 const placement=event.placement;
 return <div className="incident-location">
  <span>{describeIncident(event).location}</span>
  {placement?.evidence==='node_name'&&placement.nodes.length>0?<div className="admin-table-secondary">
   {placement.cluster!==event.cluster&&<div>복구 후 클러스터: {placement.cluster}</div>}
   {placement.nodes.map(node=><div key={node.name}><code>{node.name}</code><div>{labels[node.relation]||'노드 비교 불가'}</div></div>)}
   <details><summary>배치 비교 근거</summary>
    <div>이후 배치: 세대 {placement.generation} · <code>{placement.sourceEventId}</code></div>
    {placement.previousSourceEventId&&<div>이전 배치: {placement.previousCluster} · {placement.previousNodes?.join(', ')} · <code>{placement.previousSourceEventId}</code></div>}
    <div>관측된 노드 이름·클러스터 비교입니다. Node UID·Pod UID가 없어 동일 물리 노드나 Pod 교체 여부는 확인할 수 없습니다.</div>
   </details>
  </div>:event.node?<div className="admin-table-secondary"><code>{event.node}</code><div>사건 기록 노드 · 복구 후 배치 비교 불가</div></div>:event.type.startsWith('recovery.')?<div className="admin-table-secondary">복구 후 노드 확인 불가</div>:null}
 </div>;
}
