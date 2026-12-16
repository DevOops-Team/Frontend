import { IncidentTrainingLogs } from './IncidentTrainingLogs';
import { IncidentRawDetails } from './IncidentRawDetails';
import { Badge } from '@astryxdesign/core/Badge';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { HoldActions } from './HoldActions';
import { describeHold } from '../incidents/hold';
import { IncidentFeed } from '../incidents/IncidentFeed';
import type { IncidentEvent } from '../incidents/types';
import { formatDateTime } from '../training/lib/format';

export function HoldDetails({ event, onClose }: { event: IncidentEvent; onClose: () => void }) {
 const hold=describeHold(event);
 const setOpen=(open:boolean)=>{if(!open)onClose();};
 return <Dialog purpose="info" isOpen onOpenChange={setOpen} width={1120}>
  <Layout header={<DialogHeader title="HOLD 사건 상세" onOpenChange={setOpen}/>}
   content={<LayoutContent><div className="admin-hold-detail">
    <section className="admin-hold-panel admin-hold-summary" aria-label="선택한 HOLD 사건">
     <VStack gap={3}>
      <div className="admin-hold-controls-header">
       <Heading level={2}>{hold.label}</Heading><Badge variant="warning" label="보류"/>
      </div>
      <Text color="secondary">{hold.description}</Text>
      <dl className="admin-hold-overview">
       <div><dt>작업·세대</dt><dd>{event.jobId||'작업 미연결'} · {event.generation==null?'세대 미기록':`세대 ${event.generation}`}</dd></div>
       <div><dt>멈춘 단계</dt><dd>{hold.stage}</dd></div>
       <div><dt>클러스터</dt><dd>{event.cluster||'-'}</dd></div>
       <div><dt>HOLD 기록 시각</dt><dd><time dateTime={event.time}>{formatDateTime(event.time)}</time></dd></div>
       {event.node&&<div className="admin-hold-full"><dt>노드</dt><dd><code>{event.node}</code></dd></div>}
      </dl>
     </VStack>
    </section>
    <div className="admin-hold-detail-grid">
     <div className="admin-hold-detail-column">
      <HoldActions key={event.recoveryId||event.id} sourceEventId={event.recoveryId} historyReason={event.reason}/>
     </div>
     <div className="admin-hold-detail-column">
      <section className="admin-hold-panel" aria-label="확인할 증거와 다음 조치">
       <VStack gap={3}><Heading level={3}>확인할 증거와 다음 조치</Heading><Text>{hold.evidence}</Text></VStack>
      </section>
      <section className="admin-hold-panel" aria-label="사건 식별자와 원본 기록">
       <VStack gap={3}>
        <Heading level={3}>사건 식별자·원본 기록</Heading>
        <dl className="admin-hold-identifiers">
         <dt>이벤트 ID</dt><dd className="admin-hold-copy"><code>{event.id}</code></dd>
         {event.recoveryId&&<><dt>복구 ID</dt><dd><code>{event.recoveryId}</code></dd></>}
        </dl>
        <IncidentRawDetails event={event}/><section className="admin-hold-raw"><Heading level={4}>원본 사유·메시지</Heading>
         <div className="admin-hold-raw-content">
          {event.reason&&<div><Text type="supporting">원본 사유</Text><div className="admin-hold-copy"><code>{event.reason === 'other' ? hold.label : event.reason}</code></div></div>}
          {event.message&&event.message!==event.reason&&<div><Text type="supporting">원본 메시지</Text><p>{event.message}</p></div>}
         </div>
        </section>
       </VStack>
      </section>
     </div>
    </div>
    <IncidentTrainingLogs key={event.id} event={event} />
    <section className="admin-hold-panel admin-hold-history" aria-label="관련 사건 이력">
     {event.recoveryId
      ?<IncidentFeed admin recoveryId={event.recoveryId} includeLifecycle title="같은 복구 ID의 사건 이력"/>
      :<div className="admin-hold-history-empty"><Heading level={3}>관련 사건 이력</Heading><Text color="secondary">이 사건에는 연결된 복구 ID가 없습니다.</Text></div>}
    </section>
   </div></LayoutContent>}/>
 </Dialog>;
}
