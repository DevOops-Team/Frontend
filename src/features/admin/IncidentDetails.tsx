import { IncidentTrainingLogs } from './IncidentTrainingLogs';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { describeIncident } from '../incidents/presentation';
import type { IncidentEvent } from '../incidents/types';
import { formatDateTime } from '../training/lib/format';
import { hasIncidentRawDetails } from './incidentRawEvidence';
import { IncidentRawDetails } from './IncidentRawDetails';

export function IncidentDetails({ event, onClose }: { event: IncidentEvent; onClose: () => void }) {
  const { type, phase } = describeIncident(event);
  const onOpenChange = (open: boolean) => { if (!open) onClose(); };
  const placement = event.placement?.generation === event.generation ? event.placement : undefined;
  const message = event.message?.trim();
  const reason = event.reason?.trim();
  const eventLabels = ['-', '—', event.type, event.phase, type, phase?.label];
  const diagnosticReason = reason && !eventLabels.includes(reason) && !/^[a-z0-9_.-]+$/i.test(reason)
    ? reason : undefined;
  const evidenceMessage = message && !eventLabels.includes(message) && (message !== reason || diagnosticReason)
    ? message : diagnosticReason;

  return <Dialog purpose="info" isOpen onOpenChange={onOpenChange} width={960}>
    <Layout header={<DialogHeader title={`${type} 사건 상세`} onOpenChange={onOpenChange} />}
      content={<LayoutContent><VStack gap={4}>
        <section className="admin-hold-panel" aria-label="선택한 사건">
          <VStack gap={3}>
            <Heading level={3}>사건 정보</Heading>
            <dl className="admin-hold-overview">
              <div><dt>작업 ID</dt><dd>{event.jobId || '작업 미연결'}</dd></div>
              <div><dt>세대</dt><dd>{event.generation ?? '미기록'}</dd></div>
              <div><dt>발생 시각</dt><dd><time dateTime={event.time}>{formatDateTime(event.time)}</time></dd></div>
              <div><dt>결과</dt><dd>{phase?.label || '미기록'}</dd></div>
              <div><dt>클러스터</dt><dd>{event.cluster || '-'}</dd></div>
              {event.node && <div><dt>노드</dt><dd>{event.node}</dd></div>}
              {placement?.nodes.length ? <div className="admin-hold-full"><dt>배치 확인 노드</dt>
                <dd>{placement.nodes.map(node => node.name).join(', ')}</dd></div> : null}
            </dl>
          </VStack>
        </section>
        {(evidenceMessage || hasIncidentRawDetails(event)) &&
        <section className="admin-hold-panel admin-incident-evidence" aria-label="사건 상세 근거">
          <VStack gap={3}>
            <Heading level={3}>사건 상세 근거</Heading>
            {evidenceMessage && <pre>{evidenceMessage}</pre>}
            {event.rawStatus === 'unavailable' && <Text color="secondary">원본 로그를 불러오지 못했습니다.</Text>}
            <IncidentRawDetails event={event} />
          </VStack>
        </section>}
        <section className="admin-hold-panel" aria-label="사건 발행 정보">
          <VStack gap={3}>
            <Heading level={3}>사건 발행 정보</Heading>
            <dl className="admin-hold-facts">
              <dt>사건 ID</dt><dd><code>{event.id}</code></dd>
              <dt>이벤트 유형</dt><dd><code>{event.type}</code></dd>
              {event.source && <><dt>발행 주체</dt><dd><code>{event.source}</code></dd></>}
              {event.topic && <><dt>토픽</dt><dd><code>{event.topic}</code></dd></>}
              {event.phase && <><dt>원본 단계</dt><dd><code>{event.phase}</code></dd></>}
              {event.reason && <><dt>원본 사유</dt><dd><code>{event.reason}</code></dd></>}
              {event.recoveryId && <><dt>복구 ID</dt><dd><code>{event.recoveryId}</code></dd></>}
            </dl>
          </VStack>
        </section>
        <IncidentTrainingLogs key={event.id} event={event} />
      </VStack></LayoutContent>} />
  </Dialog>;
}
