import { holdReasonLabel, heldReasonText, rawHoldCause, holdReasonCode } from './hold';
import { ORIGINS, type IncidentEvent } from './types';

const EVENTS: Record<string, string> = {
  'fault.detected': '장애 감지',
  'fault.held': '장애 분류 보류',
  'fault.reclassified': '장애 재분류',
  'fault.injected': '시험 장애 주입',
  'recovery.decided': '복구 판정',
  'recovery.held': '복구 보류',
  'recovery.action': '복구 조치',
  'recovery.completed': '복구 완료',
  'job.submitted': '작업 제출',
  'job.placed': '클러스터 배치',
  'job.placement': '워커 배치 확인',
  'job.admitted': '실행 승인',
  'job.started': '학습 시작',
  'job.resumed': '학습 재개',
  'job.fenced': '이전 실행 차단',
  'job.failed': '학습 실패',
  'job.init_failed': '학습 초기화 실패',
  'job.cancelled': '사용자 취소',
  'job.stopped': '학습 중단',
  'job.completed': '학습 완료',
  'job.progress': '학습 진행',
  'checkpoint.approved': '체크포인트 승인',
};

type Tone = 'neutral' | 'info' | 'warning' | 'error' | 'success';

const PHASES: Record<string, { label: string; tone: Tone }> = {
  IGNORED: { label: '미실행', tone: 'neutral' },
  STALE: { label: '이전 세대 사건', tone: 'neutral' },
  REJECTED: { label: '복구 거절', tone: 'error' },
  HOLD: { label: '보류', tone: 'warning' },
  REVIEW: { label: '검토 필요', tone: 'warning' },
  COMPLETED: { label: '완료', tone: 'success' },
  RECOVERED: { label: '완료', tone: 'success' },
  FAILED: { label: '실패', tone: 'error' },
  RECEIVED: { label: '접수', tone: 'info' },
  CLAIMED: { label: '복구 권한 확보', tone: 'info' },
  REQUESTED: { label: '복구 요청', tone: 'info' },
  GENERATION_ADVANCED: { label: '실행 세대 전환', tone: 'info' },
  WAITING_FOR_FAULT: { label: '장애 분류 대기', tone: 'warning' },
  WAITING_FOR_STOP: { label: '옛 실행 종료 대기', tone: 'warning' },
  OLD_RUN_STOPPED: { label: '옛 실행 종료 확인', tone: 'info' },
  NEW_RUN_SUBMITTED: { label: '새 JobSet 제출', tone: 'info' },
  RESUMING: { label: '학습 재개 확인 중', tone: 'info' },
  restart_in_place: { label: '같은 클러스터에서 재시작', tone: 'info' },
  isolate_migrate: { label: '장애 노드 격리 후 이전', tone: 'info' },
  evacuate_preemptive: { label: '스팟 회수 전 이전', tone: 'info' },
  refuse: { label: '자동 복구 거절', tone: 'error' },
};

const LIFECYCLE: Record<string,{result:string;origin:string;tone:Tone}> = {
 'job.submitted':{result:'제출',origin:'학습 작업 제출',tone:'neutral'},
 'job.placed':{result:'배치',origin:'클러스터 배치',tone:'neutral'},
 'job.placement':{result:'배치 확인',origin:'워커 배치',tone:'neutral'},
 'job.admitted':{result:'승인',origin:'실행 승인',tone:'neutral'},
 'job.started':{result:'시작',origin:'학습 실행',tone:'neutral'},
 'job.resumed':{result:'재개',origin:'학습 재개',tone:'success'},
 'job.progress':{result:'진행 중',origin:'학습 진행',tone:'neutral'},
 'job.fenced':{result:'차단',origin:'이전 실행 권한 차단',tone:'warning'},
 'job.stopped':{result:'중단',origin:'학습 중단',tone:'neutral'},
 'job.cancelled':{result:'취소',origin:'사용자 요청',tone:'neutral'},
 'job.completed':{result:'완료',origin:'학습 완료',tone:'success'},
 'job.failed':{result:'실패',origin:'학습 실패',tone:'error'},
 'job.init_failed':{result:'실패',origin:'학습 초기화 오류',tone:'error'},
 'checkpoint.approved':{result:'승인',origin:'체크포인트 승인',tone:'neutral'},
};

export const EVENT_FILTER_OPTIONS = [
  { value: '', label: '전체' },
  ...[...new Set([...Object.entries(EVENTS)
    .map(([, label]) => label), '사용자 취소', '사용자 중단', '사용자 중단 요청 확인', '사건 기록', '정상화'])]
    .map(label => ({ value: label, label })),
];
export const RESULT_FILTER_OPTIONS = [
  { value: '', label: '전체' },
  ...[...new Set([...Object.values(PHASES).map(phase => phase.label), ...Object.values(LIFECYCLE).map(entry=>entry.result), '배치 전 취소', '중단 기록 완료', '중단 요청 연결', '실행 정보 불일치', '기존 복구 연결', '정상화'])]
    .map(label => ({ value: label, label })),
];

export interface IncidentRangeFilter { jobFilter?: string; locationFilter?: string; timeFrom?: string; timeTo?: string }

export function incidentRangeError({ timeFrom = '', timeTo = '' }: IncidentRangeFilter) {
  for (const value of [timeFrom, timeTo].filter(Boolean)) {
    const stamp = new Date(value + 'Z');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value) ||
        !Number.isFinite(stamp.getTime()) || stamp.toISOString().slice(0, value.length) !== value)
      return '발생 시각을 올바르게 입력해 주세요.';
  }
  const start = timeFrom ? Date.parse(timeFrom + '+09:00') : undefined;
  const end = timeTo ? Date.parse(timeTo + '+09:00') : undefined;
  if ((start !== undefined && !Number.isFinite(start)) || (end !== undefined && !Number.isFinite(end)))
    return '발생 시각을 올바르게 입력해 주세요.';
  if (start !== undefined && end !== undefined && start > end)
    return '시작 시각은 종료 시각보다 늦을 수 없습니다.';
  return '';
}

export function matchesIncident(event: IncidentEvent, eventFilter = '', resultFilter = '', range: IncidentRangeFilter = {}) {
  if (incidentRangeError(range)) return false;
  if (range.jobFilter?.trim() && !event.jobId?.includes(range.jobFilter.trim())) return false;
  if (range.locationFilter === '__unrecorded__' ? Boolean(event.cluster) :
      Boolean(range.locationFilter && event.cluster !== range.locationFilter)) return false;
  if (range.timeFrom || range.timeTo) {
    const stamp = Date.parse(event.time);
    if (!Number.isFinite(stamp)) return false;
    if (range.timeFrom && stamp < Date.parse(range.timeFrom + '+09:00')) return false;
    if (range.timeTo && stamp > Date.parse(range.timeTo + '+09:00')) return false;
  }
  const display = describeIncident(event, { recoverySummary: true });
  return (!eventFilter || display.type === eventFilter) &&
    (!resultFilter || display.phase?.label === resultFilter);
}

const REASONS: Record<string, string> = {
  existing_recovery_linked: '동일 실행의 사건을 기존 복구에서 처리 중입니다.',
  execution_generation_superseded: '현재 실행보다 이전 세대에서 발생한 사건입니다.',
  'another recovery holds job lock': '기존 복구 진행',
  user_cancelled_before_placement: '배치 전 사용자 취소',
  'verified placement, restore and first completed step': '배치·체크포인트 복원·첫 완료 step 확인',
  classifier_refuse: '분류기가 자동 복구를 거절함',
};


const RECOVERY_RESTART_ACTIONS: Record<string, string> = {
  RETRY_GROUP: '학습 그룹 재시작',
  QUARANTINE_AND_RETRY: '문제 노드 제외 후 재배치',
  FENCE_AND_EVACUATE: '다른 클러스터로 대피',
  restartInPlace: '학습 그룹 재시작',
  moveToSpare: '문제 노드 제외 후 재배치',
  evacuateCluster: '다른 클러스터로 대피',
  moveToOtherCluster: '다른 클러스터로 이전',
};
const RECOVERY_ACTIONS: Record<string, string> = {
  ...RECOVERY_RESTART_ACTIONS,
  HOLD: '복구 보류', NEEDS_CONFIG_FIX: '설정 수정 필요', NONE: '복구 실행 안 함',
};
const RECOVERY_EXECUTION: Record<string, string> = {
  RECEIVED: '접수 · 아직 실행 전', CLAIMED: '복구 권한 확보 · 아직 재배치 전',
  REQUESTED: '재배치 요청됨 · 재개 완료 전', GENERATION_ADVANCED: '세대 변경 · 옛 실행 종료 확인 중',
  OLD_RUN_STOPPED: '옛 실행 종료 확인 · 새 실행 제출 대기',
  NEW_RUN_SUBMITTED: '새 실행 제출됨 · 학습 재개 확인 전',
  RESUMING: '복원 후 학습 진행 확인 중',
  RECOVERED: '복원 후 학습 재개 확인 완료', COMPLETED: '복구 완료',
  IGNORED: '미실행', STALE: '옛 세대 사건 · 미실행', REJECTED: '복구 거절 · 미실행',
  HOLD: '보류 · 실행 완료 아님', REVIEW: '검토 대기 · 실행 완료 아님',
  FAILED: '복구 실패', OBSERVED: '관찰만 수행 · 미실행',
};

function recoveryDecision(event: IncidentEvent) {
  if (event.type !== 'recovery.decided' && event.type !== 'recovery.completed') return;
  const action = event.recoveryAction || (Object.hasOwn(RECOVERY_ACTIONS, event.phase) ? event.phase : '');
  const terminal = ['RECOVERED', 'COMPLETED', 'IGNORED', 'STALE', 'REJECTED', 'HOLD', 'FAILED', 'OBSERVED'];
  const state = event.recoveryState && terminal.includes(event.recoveryState) ? event.recoveryState
    : Object.hasOwn(RECOVERY_EXECUTION, event.phase) ? event.phase
      : event.recoveryState || (event.type === 'recovery.completed' ? 'COMPLETED' : '');
  const label = Object.hasOwn(RECOVERY_ACTIONS, action) ? RECOVERY_ACTIONS[action] : '복구 종류 미기록';
  const resumed = (state === 'RECOVERED' || state === 'COMPLETED') && Object.hasOwn(RECOVERY_RESTART_ACTIONS, action);
  return {
    action: label,
    execution: resumed ? `${label} · 학습 재개 확인 완료`
      : Object.hasOwn(RECOVERY_EXECUTION, state) ? RECOVERY_EXECUTION[state] : '실행 상태 미기록',
  };
}


function userStopPresentation(event: IncidentEvent) {
  if (event.type !== 'recovery.decided') return;
  const state = event.recoveryState || event.phase;
  const code = event.reason || event.message;
  if (state === 'STALE' && code === 'stop_execution_identity_mismatch') {
    return {
      type: '사용자 중단 요청 확인',
      result: '실행 정보 불일치',
      reason: '취소 사건의 세대·JobSet UID·클러스터가 현재 실행 기록과 일치하지 않음',
    };
  }
  if (state !== 'IGNORED') return;
  if (code === 'user_cancelled_before_placement') {
    return { type: '사용자 취소', result: '배치 전 취소' };
  }
  if (code === 'user_stop_linked_to_recovery') {
    return { type: '사용자 중단', result: '중단 요청 연결', reason: '진행 중인 복구에 사용자 중단 요청 연결' };
  }
  if (code === 'user_stop_recorded_without_active_rr') {
    return { type: '사용자 중단', result: '중단 기록 완료' };
  }
}

export function describeIncident(event: IncidentEvent, { recoverySummary = false } = {}) {
  if (event.vpnIncident && event.reason === 'collector_unhealthy') event = { ...event, reason: 'vpn_management_path_down' };
  const historicalHold = event.type === 'recovery.held';
  const projectedLinked = historicalHold && event.currentRecoveryState === 'IGNORED' && event.currentRecoveryReason === 'existing_recovery_linked';
  const projectedStale = historicalHold && event.currentRecoveryState === 'STALE' && event.currentRecoveryReason === 'execution_generation_superseded';
  const resolved = projectedLinked || projectedStale;
  if (resolved) event = { ...event, type: 'recovery.decided', phase: event.currentRecoveryState!,
    recoveryState: event.currentRecoveryState, reason: event.currentRecoveryReason!, message: '' };
  const linked = (event.recoveryState || event.phase) === 'IGNORED' && event.reason === 'existing_recovery_linked';
  const vpnClosed = ['recovery.decided', 'recovery.completed'].includes(event.type)
    && (event.recoveryState || event.phase) === 'IGNORED'
    && event.reason === 'management_path_recovered_without_restart';
  // Data 022 classifies this exact envelope as recovery only when
  // site_evidence.state=recovered. Do not infer normalization from dedup_key.
  const normalized = ['fault.detected', 'fault.reclassified'].includes(event.type) && ['classifier', 'site'].includes(event.source)
    && event.category === 'site' && event.suggestedAction === 'none' && event.class === 'recovery';
  const userStop = userStopPresentation(event);
  const resultPhase = event.type === 'recovery.held' || event.type === 'fault.held' ? 'HOLD' : (event.type === 'recovery.decided' || event.type === 'recovery.completed')
    ? event.recoveryState || event.phase : event.phase;
  const completed = event.type === 'recovery.decided' && ['RECOVERED', 'COMPLETED'].includes(resultPhase);
  const type = normalized ? '정상화' : userStop?.type || (completed ? '복구 완료'
    : Object.hasOwn(EVENTS, event.type) ? EVENTS[event.type] : '사건 기록');
  const lifecycle = LIFECYCLE[event.type];
  const phase = Object.hasOwn(PHASES, resultPhase) ? PHASES[resultPhase]
    : event.type === 'recovery.held' ? PHASES.HOLD
      : event.type === 'recovery.completed' ? PHASES.COMPLETED : lifecycle ? {label:lifecycle.result,tone:lifecycle.tone} : undefined;
  const cancelledBeforePlacement = event.reason === 'user_cancelled_before_placement' || event.message === 'user_cancelled_before_placement';
  const reason = [holdReasonCode(event), event.message].map(code => code?.trim()).filter(Boolean).map(code =>
    code && Object.hasOwn(REASONS, code) ? REASONS[code] : holdReasonLabel(code || '', event.phase, event.initFailureCode),
  ).find(Boolean);
  const message = event.message?.trim();
  const held = resultPhase === 'HOLD';
  // A missing translation must not hide the evidence explaining a HOLD.
  const rawReason = event.reason?.trim();
  const reasonText = (held ? rawHoldCause(event) : undefined) || reason || (held
    ? rawReason || (message && message !== event.type ? message : '보류 사유 미기록')
    : message && message !== event.type && !/^[a-z0-9_.-]+$/i.test(message) ? message : '—');

  const decision = recoverySummary && !vpnClosed && !normalized && !linked && !resolved && !cancelledBeforePlacement && !held ? recoveryDecision(event) : undefined;

  return {
    type,
    hideListReason: false,
    phase: vpnClosed ? { label: '완료', tone: 'success' as const } : normalized ? { label: '정상화', tone: 'success' as const } : linked ? { label: '기존 복구 연결', tone: 'neutral' as const } : userStop ? { label: userStop.result, tone: 'neutral' as const } : phase,
    origin: vpnClosed ? 'VPN 복구' : normalized ? '사이트 정상화' : userStop ? '사용자 요청' : decision ? decision.action : cancelledBeforePlacement || event.type === 'job.cancelled'
      ? '사용자 요청' : held && (!event.origin || event.origin === 'unknown') ? '복구 보류' : lifecycle?.origin || ORIGINS[event.origin] || '미확정',
    reason: vpnClosed ? 'VPN 복구(재시작 없이 해제)' : normalized ? '사이트 연결 정상화 신호 수신 · HOLD 해제 여부는 복구 컨트롤러 결과를 확인해 주세요.' : userStop ? userStop.reason || userStop.result : decision ? decision.execution : held ? heldReasonText(reasonText) : reasonText,
    location: event.cluster || (cancelledBeforePlacement ? '배치 전' : '위치 미기록'),
  };
}
