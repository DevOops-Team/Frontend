import { OperationErrorDetails } from './OperationErrorDetails';
import { useEffect, useRef, useState } from 'react';
import { externalHoldGuidance, VPN_HOLD_GUIDANCE } from './holdGuidance';
import { holdReasonLabel, heldReasonText } from '../incidents/hold';
import { formatDateTime } from '../training/lib/format';
import { Badge } from '@astryxdesign/core/Badge';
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
  completed: '증거 재조회 결과 수신',
  rejected: '복구 컨트롤러가 요청을 거절함',
};

const RESULT_MESSAGES = {
  published: '새 장애 근거 발행됨 · 복구 완료를 뜻하지 않습니다.',
  no_evidence: '조회했지만 해당 실행의 장애 근거를 찾지 못했습니다.',
  lookup_failed: '증거 조회에 실패했습니다. 연결 상태를 확인한 뒤 다시 요청할 수 있습니다.',
  execution_inactive: '이미 종료·취소되었거나 세대가 바뀐 실행입니다.',
} as const;

const VPN_RESULTS: Record<string, string> = {
  published: '정상화 근거가 발행됐습니다. 종료·재개 조건은 복구 컨트롤러가 확인합니다.',
  still_down: '아직 VPN 연결이 복구되지 않았습니다. 연결을 복구한 뒤 다시 확인해 주세요.',
  lookup_failed: 'VPN 상태를 조회하지 못했습니다. 연결·권한을 확인한 뒤 다시 요청할 수 있습니다.',
  execution_inactive: '이미 종료·취소되었거나 새 실행으로 바뀐 작업입니다.',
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

// Historical reasons determine which control to preview. Only the live API can enable it.
function previewAction(reason: string): HoldAction | undefined {
  switch (reason) {
    case 'old_placement_mismatch':
    case 'unclassified_job_failure':
      return 'recheck_fault';
    case 'init_non_transient_failure':
    case 'config_mismatch':
    case 'registration_missing':
    case 'api_attempts_exhausted':
    case 'operation_error':
    case 'stage_timeout':
      return 'recheck_after_repair';
    default:
      return 'recheck_fault';
  }
}

export function HoldActions({ sourceEventId, historyReason = '' }: { sourceEventId?: string; historyReason?: string }) {
  const [status, setStatus] = useState<CurrentHold | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(Boolean(sourceEventId));
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [noteDraft, setNoteDraft] = useState<{ version: string; text: string } | null>(null);
  const [confirmationDraft, setConfirmationDraft] = useState<{ version: string; values: string[] } | null>(null);
  const post = useRef<AbortController | null>(null);
  const retry = useRef<HoldActionRequest | null>(null);

  const vpnPublished = useRef<{ source: string; status: HoldRequestStatus; generation: number; recordedAt: number; reason: string } | null>(null);

  const vpnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!sourceEventId) return;
    const id = sourceEventId;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await getCurrentHold(id, abort.signal);
        if (abort.signal.aborted) return;
        const pending = vpnPublished.current;
        if (pending && pending.source === id && next.state === 'HOLD'
          && next.generation === pending.generation && next.holdRecordedAt === pending.recordedAt && next.reasonCode === pending.reason
          && next.vpnRecheck?.requestId !== pending.status.requestId) {
          // PostgreSQL snapshots arrive periodically. Do not unlock a new UUID
          // during the gap after Kafka delivery and before controller intake.
          setStatus({ ...next, latestRequest: pending.status, availableActions: [] });
        } else {
          vpnPublished.current = null;
          setStatus(next);
        }
        setLoadError('');
        if (next.state === 'HOLD' || next.latestRequest?.state === 'accepted' || next.latestRequest?.state === 'published') timer = setTimeout(() => void load(), 10_000);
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

  useEffect(() => () => { post.current?.abort(); if (vpnTimer.current) clearTimeout(vpnTimer.current); }, []);

  const latest = status?.latestRequest;
  const version = status ? `${status.stateVersion}/${status.generation}/${status.reasonCode}/${status.holdRecordedAt}` : '';
  const note = noteDraft?.version === version ? noteDraft.text : '';
  const confirmed = loadError ? null : status;
  const vpn = confirmed?.serviceInterruption?.kind === 'vpn';
  const external = (!confirmed || confirmed.state === 'HOLD') ? (vpn ? VPN_HOLD_GUIDANCE : externalHoldGuidance(confirmed?.reasonCode || historyReason)) : undefined;
  const repairControl = external?.recheck;
  const confirmations = confirmationDraft?.version === version ? confirmationDraft.values : [];
  const verified = !repairControl || repairControl.confirmations.every(value => confirmations.includes(value));
  const actions = confirmed?.state === 'HOLD'
    ? confirmed.availableActions : [];
  const suggestedAction = previewAction(confirmed?.reasonCode || historyReason);
  const visibleActions: HoldAction[] = vpn && confirmed?.state === 'HOLD' ? ['recheck_vpn'] : repairControl && actions.includes('recheck_after_repair') ? ['recheck_after_repair'] : actions.length ? actions : repairControl ? ['recheck_after_repair'] : suggestedAction ? [suggestedAction] : [];
  const unavailableReason = !sourceEventId ? '복구 ID가 없어 현재 상태를 조회할 수 없습니다.'
    : loadError ? `현재 HOLD 여부 미확인 · ${loadError}`
    : !confirmed ? '현재 복구 상태를 확인하는 중입니다.'
    : confirmed.state !== 'HOLD' ? '현재 보류 중인 사건에만 조치를 요청할 수 있습니다.'
    : '최신 상태 반영 또는 재조회 허용 조건을 기다리고 있습니다. 최신 상태를 다시 조회해 주세요.';

  function actionLocked(action: HoldAction) {
    return latest?.state === 'published' ||
      (latest?.state === 'completed' && !latest.retryable) ||
      (latest?.state === 'accepted' && (action === 'recheck_after_repair' || action === 'recheck_vpn'));
  }

  function reload() {
    setChecking(true);
    setRefresh(value => value + 1);
  }

  async function submit(action: HoldAction) {
    if (!sourceEventId || !status || checking || post.current || !actions.includes(action) || actionLocked(action) ||
      (action === 'recheck_after_repair' && (!note.trim() || !verified))) return;
    const previous = retry.current;
    const canRetry = (latest?.state !== 'completed' && latest?.state !== 'expired') && previous?.action === action && previous.generation === status.generation &&
      previous.stateVersion === status.stateVersion && previous.holdRecordedAt === status.holdRecordedAt && previous.reasonCode === status.reasonCode;
    const pendingPublish = action === 'recheck_fault' && latest?.action === action && latest.state === 'accepted';
    const abort = new AbortController();
    post.current = abort;
    setSending(true);
    setSendError('');

    try {
      const request: HoldActionRequest = canRetry ? previous : {
        requestId: pendingPublish ? latest.requestId : crypto.randomUUID(),
        action,
        ...(status.stateVersion ? { stateVersion: status.stateVersion } : {}),
        generation: status.generation,
        reasonCode: status.reasonCode,
        holdRecordedAt: status.holdRecordedAt,
        ...(action === 'recheck_vpn' ? { note: '관리자 화면에서 VPN 현재 상태 재확인 요청' } : action === 'recheck_after_repair' ? { note: repairControl ? `[운영자 확인] ${confirmations.join(' / ')}\n[검증 내용] ${note.trim()}` : note.trim() } : {}),
      };
      retry.current = request;
      const response = await postHoldRequest(sourceEventId, request, abort.signal);
      if (abort.signal.aborted) return;
      if (action === 'recheck_vpn') {
        vpnPublished.current = {
          source: sourceEventId, status: response,
          generation: status.generation, recordedAt: status.holdRecordedAt, reason: status.reasonCode,
        };
        if (vpnTimer.current) clearTimeout(vpnTimer.current);
        vpnTimer.current = setTimeout(() => { vpnPublished.current = null; reload(); }, 900_000);
      }
      setStatus(current => current && { ...current, latestRequest: response });
      retry.current = null;
      setNoteDraft(null);
      setConfirmationDraft(null);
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
    <section className="admin-hold-panel" aria-label="현재 복구 상태">
      <VStack gap={3}>
        <div className="admin-hold-controls-header">
          <div className="admin-hold-title"><Heading level={3}>현재 복구 상태</Heading>{confirmed&&<Badge variant={confirmed.state === 'HOLD' ? 'warning' : 'neutral'} label={confirmed.state === 'HOLD' ? 'HOLD' : `현재 상태 · ${confirmed.state}`} />}</div>
          <button type="button" className="admin-hold-query-button" aria-label="최신 상태 조회" title="최신 상태 조회" aria-disabled={!sourceEventId || checking || sending} disabled={!sourceEventId || checking || sending} onClick={reload}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 4v7h-7" /></svg></button>
        </div>
        {confirmed ? <>
          <dl className="admin-hold-live-facts">
            <div><dt>현재 단계</dt><dd>{confirmed.stage || '단계 미기록'}</dd></div>
            <div><dt>이전 세대</dt><dd>{confirmed.generation ? `세대 ${confirmed.generation}` : '세대 미확인'}</dd></div>
            {confirmed.reasonCode && <div className="admin-hold-full"><dt>현재 사유</dt><dd>{confirmed.state === 'HOLD' ? heldReasonText(holdReasonLabel(vpn && confirmed.reasonCode === 'collector_unhealthy' ? 'vpn_management_path_down' : confirmed.reasonCode, confirmed.stage, confirmed.initFailureCode) || confirmed.reasonCode) : holdReasonLabel(confirmed.reasonCode, confirmed.stage, confirmed.initFailureCode) || confirmed.reasonCode}</dd></div>}
            {confirmed.blockingEvidence && <div className="admin-hold-full"><dt>확인할 증거</dt><dd>{Object.hasOwn(EVIDENCE, confirmed.blockingEvidence) ? EVIDENCE[confirmed.blockingEvidence] : confirmed.blockingEvidence}</dd></div>}
            {confirmed.observedAt && <div className="admin-hold-full"><dt>상태 확인 시각</dt><dd>{formatDateTime(confirmed.observedAt)}{confirmed.projectionFresh === false && ' · 갱신 대기'}</dd></div>}
            {confirmed.lastCheck && <div className="admin-hold-full"><dt>마지막 확인</dt><dd>{confirmed.lastCheck}</dd></div>}
          </dl>
          {['operation_error', 'api_attempts_exhausted'].includes(confirmed.reasonCode) && <OperationErrorDetails error={confirmed.operationError}/>}
          {!external && actions.length === 0 && visibleActions.length === 0 && <p role="status" className="admin-hold-feedback">{unavailableReason}</p>}
        </> : <Text color="secondary">{visibleActions.length ? '최신 상태를 확인한 후 요청 가능 여부를 표시합니다.' : unavailableReason}</Text>}
      </VStack>
      {!confirmed && loadError && <a href="/login">운영자 로그인</a>}
    </section>
    <section className="admin-hold-panel" aria-label={external ? "외부 조치 안내" : "재조회·재검토 요청"}>
      <VStack gap={3}>
        <Heading level={3}>{external ? '외부 조치 안내' : '재조회·재검토 요청'}</Heading>
        {external && <div className="admin-hold-action">
          <strong>{external.title}</strong>
          <Text>{external.repair}</Text>
          <div className="admin-hold-resume-guidance"><Heading level={4}>수정 후 재개</Heading><Text>{external.resume}</Text></div>
          <Text>{external.submission}</Text>
        </div>}
        {!external && visibleActions.length === 0 && <Text color="secondary">현재 이 사건에서 실행 가능한 요청이 없습니다.</Text>}
        {visibleActions.map(action => {
          const currentAction = action === 'recheck_after_repair' && repairControl ? repairControl : HOLD_ACTIONS[action];
          const allowed = actions.includes(action);
          const repair = action === 'recheck_after_repair';
          const locked = actionLocked(action);
          const pendingPublish = allowed && action === 'recheck_fault' && latest?.action === action && latest.state === 'accepted';
          return <div className="admin-hold-action" key={action}>
            <Text>{currentAction.description}</Text>
            {repair && allowed && repairControl && <fieldset className="admin-hold-repair-confirmations">
              <legend>운영자 확인</legend>
              {repairControl.confirmations.map(value => <label key={value}>
                <input type="checkbox" checked={confirmations.includes(value)} disabled={sending || locked}
                  onChange={event => setConfirmationDraft({ version, values: event.target.checked ? [...confirmations, value] : confirmations.filter(item => item !== value) })} />
                <span>{value}</span>
              </label>)}
            </fieldset>}
            {repair && allowed && <label className="admin-hold-note">
              <span className="admin-visually-hidden">수정·검증 내용</span>
              <textarea value={note} onChange={event => setNoteDraft({ version, text: event.target.value })}
                maxLength={250} rows={3} disabled={sending || locked} placeholder={repairControl?.placeholder || '수정·검증 결과를 입력해 주세요'} />
            </label>}
            <div className="admin-hold-action-footer"><button type="button" className="admin-hold-request-button" aria-disabled={!allowed || checking || sending || locked || (repair && (!note.trim() || !verified))} disabled={!allowed || checking || sending || locked || (repair && (!note.trim() || !verified))} onClick={() => void submit(action)}>{pendingPublish ? '같은 요청 다시 전송' : latest?.state === 'completed' && latest.retryable && latest.action === action ? '증거 재조회 다시 요청' : currentAction.label}</button></div>
            {!allowed && <p role="status" className="admin-hold-feedback">{unavailableReason}</p>}
          </div>;
        })}
        {sendError && <p role="alert" className="admin-hold-feedback">{sendError}</p>}
      </VStack>
    </section>
    {latest && <section className="admin-hold-panel" aria-label="최근 요청 결과">
      <VStack gap={3}>
        <Heading level={3}>최근 요청 결과</Heading>
        <div className="admin-hold-request-status" role="status">
          <div><strong>{latest.state === 'published' && (latest.action === 'recheck_after_repair' || latest.action === 'recheck_vpn') ? 'Kafka 전송 확인 · 복구 컨트롤러 검토 대기' : REQUEST_STATUS[latest.state]}</strong> · {HOLD_ACTIONS[latest.action].label}</div>
          <div>요청 ID <code>{latest.requestId}</code></div>
          {latest.message && <Text>{latest.message}</Text>}
          {latest.handler === 'classifier' && latest.state === 'completed' && latest.resultCode && <Text>{RESULT_MESSAGES[latest.resultCode as keyof typeof RESULT_MESSAGES]}</Text>}
          {latest.action === 'recheck_vpn' && latest.resultCode && VPN_RESULTS[latest.resultCode] && <Text>{VPN_RESULTS[latest.resultCode]}</Text>}
          {latest.handler === 'controller' && latest.action !== 'recheck_vpn' && latest.state === 'consumed' && <Text>재검토 요청이 처리되었습니다. 실제 복구 진행·완료는 현재 복구 상태에서 확인해 주세요.</Text>}
          {latest.state === 'completed' && latest.resultCode === 'published' && latest.newEventId && <div>새 장애 사건 ID <code>{latest.newEventId}</code></div>}
          {latest.resultAt && <Text type="supporting">결과 발생 시각 · {formatDateTime(latest.resultAt)}</Text>}
        </div>
      </VStack>
    </section>}
  </section>;
}


