import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { HoldActions } from './HoldActions';
import { describeHold } from '../incidents/hold';
import { IncidentFeed } from '../incidents/IncidentFeed';
import type { IncidentEvent } from '../incidents/types';
import { formatDateTime } from '../training/lib/format';

export function HoldDetails({ event, onClose }: { event: IncidentEvent; onClose: () => void }) {
  const hold = describeHold(event);
  const [copyStatus, setCopyStatus] = useState('');
  const setOpen = (open: boolean) => { if (!open) onClose(); };

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(label + ' 복사 완료');
    } catch {
      setCopyStatus('복사할 수 없습니다. 표시된 값을 선택해 복사해 주세요.');
    }
  }

  return <Dialog purpose="info" isOpen onOpenChange={setOpen} width={1024}>
    <Layout
      header={<DialogHeader title="HOLD 사건 상세" onOpenChange={setOpen} />}
      content={<LayoutContent><VStack gap={4}>
        <Heading level={2}>{hold.label}</Heading>
        <HoldActions key={event.recoveryId || event.id} sourceEventId={event.recoveryId} historyReason={event.reason} />
        <Text color="secondary">선택한 HOLD 사건 이력</Text>
        <dl className="admin-hold-facts">
          <dt>작업·세대</dt><dd>{event.jobId || '작업 미연결'} · 세대 {event.generation ?? '미확정'}</dd>
          <dt>HOLD 기록 시각</dt><dd><time dateTime={event.time}>{formatDateTime(event.time)}</time></dd>
          <dt>멈춘 단계</dt><dd>{hold.stage}</dd>
          <dt>이벤트 ID</dt><dd><code>{event.id}</code> <Button label="이벤트 ID 복사" size="sm" variant="secondary" onClick={() => void copy('이벤트 ID', event.id)} /></dd>
          {event.reason && <><dt>원본 사유</dt><dd><code>{event.reason}</code> <Button label="사유 복사" size="sm" variant="secondary" onClick={() => void copy('사유', event.reason)} /></dd></>}
          {event.recoveryId && <><dt>복구 ID</dt><dd><code>{event.recoveryId}</code></dd></>}
        </dl>
        <span role="status">{copyStatus}</span>
        <Heading level={3}>확인할 증거와 다음 조치</Heading>
        <Text>{hold.evidence}</Text>
        {event.message && event.message !== hold.label && event.message !== event.type &&
          <Text color="secondary">{event.message}</Text>}
        {event.recoveryId
          ? <IncidentFeed admin recoveryId={event.recoveryId} includeLifecycle title="같은 복구 ID의 사건 이력" />
          : <Text color="secondary">이 사건에는 연결된 복구 ID가 없습니다.</Text>}
      </VStack></LayoutContent>}
    />
  </Dialog>;
}
