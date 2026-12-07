import { useEffect, useRef, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import {
  getCurrentHold, HOLD_ACTIONS, HoldRequestError, postHoldRequest,
  type CurrentHold, type HoldAction, type HoldActionRequest, type HoldRequestStatus,
} from './holdActionsApi';

const REQUEST_STATUS: Record<HoldRequestStatus['state'], string> = {
  accepted: '요청 접수',
  published: 'Kafka 전송 확인 · 증거 결과 대기',
  consumed: '복구 컨트롤러가 요청을 처리함',
  expired: '요청 기한 만료',
};

const EVIDENCE: Record<string, string> = {
  old_execution_stop: '옛 실행 종료',
  new_jobset_submission: '새 JobSet 제출',
  training_progress: '학습 진행',
  restore_and_first_step: '체크포인트 복원 및 첫 완료 step',
  placement: '실제 배치',
  current_recovery_identity: '현재 복구·세대·클러스터·JobSet 신원',
  evidence_provenance: '증거 시각',
  fault_classification: '장애 분류',
};

export function HoldActions({ sourceEventId }: { sourceEventId: string }) {
  const [status, setStatus] = useState<CurrentHold | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [noteDraft, setNoteDraft] = useState<{ version: string; text: string } | null>(null);
  const post = useRef<AbortController | null>(null);
  const retry = useRef<HoldActionRequest | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await getCurrentHold(sourceEventId, abort.signal);
        if (abort.signal.aborted) return;
        setStatus(next);
        setLoadError('');
        if (next.state === 'HOLD') timer = setTimeout(() => void load(), 10_000);
      } catch (error) {
        if (!abort.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : '현재 복구 상태를 불러오지 못했습니다.');
        }
      } finally {
        if (!abort.signal.aborted) setChecking(false);
      }
    }
    void load();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [sourceEventId, refresh]);

  useEffect(() => () => post.current?.abort(), []);

  const latest = status?.latestRequest;
  const version = status ? `${status.generation}/${status.reasonCode}/${status.holdRecordedAt}` : '';
  const note = noteDraft?.version === version ? noteDraft.text : '';
  const confirmed = !loadError && status;
  const actions = confirmed && status.state === 'HOLD' ? status.availableActions : [];

  function actionLocked(action: HoldAction) {
    return latest?.state === 'published' || (latest?.state === 'accepted' && action === 'recheck_after_repair');
  }

  function reload() {
    setChecking(true);
    setRefresh(value => value + 1);
  }

  async function submit(action: HoldAction) {
    if (!status || checking || post.current || !actions.includes(action) || actionLocked(action) ||
      (action === 'recheck_after_repair' && !note.trim())) return;
    const previous = retry.current;
    const canRetry = previous?.action === action && previous.generation === status.generation &&
      previous.holdRecordedAt === status.holdRecordedAt && previous.reasonCode === status.reasonCode;
    const pendingPublish = action !== 'recheck_after_repair' && latest?.action === action && latest.state === 'accepted';
    const abort = new AbortController();
    post.current = abort;
    setSending(true);
    setSendError('');

    try {
      const request: HoldActionRequest = canRetry ? previous : {
        requestId: pendingPublish ? latest.requestId : crypto.randomUUID(),
        action,
        generation: status.generation,
        reasonCode: status.reasonCode,
        holdRecordedAt: status.holdRecordedAt,
        ...(action === 'recheck_after_repair' ? { note: note.trim() } : {}),
      };
      retry.current = request;
      const response = await postHoldRequest(sourceEventId, request, abort.signal);
      if (abort.signal.aborted) return;
      setStatus(current => current && { ...current, latestRequest: response });
      retry.current = null;
      setNoteDraft(null);
      reload();
    } catch (error) {
      if (abort.signal.aborted) return;
      setSendError(error instanceof Error ? error.message : '요청을 확인하지 못했습니다.');
      if (error instanceof HoldRequestError && error.status === 409) {
        retry.current = null;
        reload();
      }
    } finally {
      post.current = null;
      if (!abort.signal.aborted) setSending(false);
    }
  }

  return <section className="admin-hold-controls" aria-label="현재 복구 상태와 조치">
    <VStack gap={3}>
      <div className="admin-hold-controls-header">
        <Heading level={3}>현재 복구 상태와 조치</Heading>
        <Button label="최신 상태 조회" size="sm" variant="secondary" isDisabled={checking || sending} onClick={reload} />
      </div>
      {checking && !status && <Text color="secondary">현재 복구 상태를 확인하는 중입니다.</Text>}
      {loadError && <p role="status" className="admin-hold-feedback">현재 HOLD 여부 미확인 · {loadError}</p>}
      {confirmed && <VStack gap={2}>
        <div className="admin-hold-controls-header">
          <Badge variant={status.state === 'HOLD' ? 'warning' : 'neutral'} label={status.state === 'HOLD' ? '현재 HOLD' : `현재 상태 · ${status.state}`} />
          <Text type="supporting">원래 세대 {status.generation || '미확인'} · <code>{status.stage || '단계 미기록'}</code></Text>
        </div>
        {status.reasonCode && <Text type="supporting">현재 사유 <code>{status.reasonCode}</code></Text>}
        {status.blockingEvidence && <Text>확인할 증거 · {Object.hasOwn(EVIDENCE, status.blockingEvidence) ? EVIDENCE[status.blockingEvidence] : status.blockingEvidence}</Text>}
        {status.lastCheck && <Text type="supporting">마지막 확인 · {status.lastCheck}</Text>}
        {actions.length === 0 && status.state === 'HOLD' && <Text type="supporting">현재 실행할 수 있는 운영자 조치가 없습니다.</Text>}
      </VStack>}
      {latest && <div className="admin-hold-request-status" role="status">
        <div><strong>{REQUEST_STATUS[latest.state]}</strong> · {HOLD_ACTIONS[latest.action].label}</div>
        <div>요청 ID <code>{latest.requestId}</code></div>
      </div>}
      {actions.map(action => {
        const currentAction = HOLD_ACTIONS[action];
        const repair = action === 'recheck_after_repair';
        const locked = actionLocked(action);
        const pendingPublish = !repair && latest?.action === action && latest.state === 'accepted';
        return <div className="admin-hold-action" key={action}>
          <Text>{currentAction.description}</Text>
          {repair && <label className="admin-hold-note">
            <span>수정·검증 내용</span>
            <textarea value={note} onChange={event => setNoteDraft({ version, text: event.target.value })}
              maxLength={250} rows={3} disabled={sending || locked} placeholder="예: 권한 수정 후 학습 계정으로 S3 읽기 성공 확인" />
          </label>}
          <div><Button label={pendingPublish ? '같은 요청 다시 전송' : currentAction.label}
            isDisabled={checking || sending || locked || (repair && !note.trim())}
            onClick={() => void submit(action)} /></div>
        </div>;
      })}
      {sendError && <p role="alert" className="admin-hold-feedback">{sendError}</p>}
    </VStack>
  </section>;
}
