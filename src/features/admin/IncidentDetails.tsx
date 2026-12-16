import { useState } from 'react';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { IncidentFeed } from '../incidents/IncidentFeed';
import { describeIncident } from '../incidents/presentation';
import type { IncidentEvent } from '../incidents/types';
import { formatDateTime } from '../training/lib/format';
import { IncidentRawDetails } from './IncidentRawDetails';

export function IncidentDetails({ event, onClose }: { event: IncidentEvent; onClose: () => void }) {
  const [showRelated, setShowRelated] = useState(false);
  const { type, phase, reason } = describeIncident(event);
  const onOpenChange = (open: boolean) => { if (!open) onClose(); };
  const placement = event.placement?.generation === event.generation ? event.placement : undefined;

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
        <section className="admin-hold-panel admin-incident-evidence" aria-label="사건 메시지와 로그">
          <VStack gap={3}>
            <Heading level={3}>사건 메시지·로그</Heading>
            {reason !== '—' && <Text>{reason}</Text>}
            {event.message && event.message !== event.reason && event.message !== reason &&
              <pre>{event.message}</pre>}
            {event.rawStatus === 'unavailable' && <Text color="secondary">원본 로그를 불러오지 못했습니다.</Text>}
            <IncidentRawDetails event={event} />
            {!event.message && reason === '—' && event.raw == null && event.initDetail == null &&
              !event.initReason && event.rawStatus !== 'unavailable' &&
              <Text color="secondary">기록된 메시지나 원본 로그가 없습니다.</Text>}
            <details className="admin-incident-raw"><summary>원본 기록</summary>
              <dl className="admin-hold-facts">
                <dt>사건 ID</dt><dd><code>{event.id}</code></dd>
                <dt>이벤트 유형</dt><dd><code>{event.type}</code></dd>
                {event.source && <><dt>발행 주체</dt><dd><code>{event.source}</code></dd></>}
                {event.topic && <><dt>토픽</dt><dd><code>{event.topic}</code></dd></>}
                {event.phase && <><dt>원본 단계</dt><dd><code>{event.phase}</code></dd></>}
                {event.reason && <><dt>원본 사유</dt><dd><code>{event.reason}</code></dd></>}
                {event.recoveryId && <><dt>복구 ID</dt><dd><code>{event.recoveryId}</code></dd></>}
              </dl>
            </details>
          </VStack>
        </section>
        {(event.jobId || event.recoveryId) && <details className="admin-incident-raw"
          onToggle={toggle => setShowRelated(toggle.currentTarget.open)}>
          <summary>관련 사건 이력</summary>
          {showRelated && <IncidentFeed admin jobId={event.jobId}
            recoveryId={event.jobId ? undefined : event.recoveryId} includeLifecycle
            title={event.jobId ? `${event.jobId} 작업 전체 흐름` : `${event.recoveryId} 복구 흐름`} />}
        </details>}
      </VStack></LayoutContent>} />
  </Dialog>;
}
