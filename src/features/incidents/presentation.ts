import { holdReasonLabel } from './hold';
import { ORIGINS, type IncidentEvent } from './types';

const EVENTS: Record<string, string> = {
  'fault.detected': '장애 감지',
  'fault.held': '장애 분류 보류',
  'fault.reclassified': '장애 재분류',
  'fault.injected': '시험 장애 주입',
  'recovery.decided': '복구 판정',
  'recovery.held': '복구 보류',
  'recovery.action': '복구 조치',
  'recovery.completed': '복구 판정',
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

const REASONS: Record<string, string> = {
  user_cancelled_before_placement: '배치 전 사용자 취소',
  'verified placement, restore and first completed step': '배치·체크포인트 복원·첫 완료 step 확인',
  classifier_refuse: '분류기가 자동 복구를 거절함',
};

export function describeIncident(event: IncidentEvent) {
  const type = Object.hasOwn(EVENTS, event.type) ? EVENTS[event.type] : '사건 기록';
  const phase = Object.hasOwn(PHASES, event.phase) ? PHASES[event.phase]
    : event.type === 'recovery.held' ? PHASES.HOLD
      : event.type === 'recovery.completed' ? PHASES.COMPLETED : undefined;
  const cancelledBeforePlacement = event.reason === 'user_cancelled_before_placement' || event.message === 'user_cancelled_before_placement';
  const reason = [event.reason, event.message].filter(Boolean).map(code =>
    Object.hasOwn(REASONS, code) ? REASONS[code] : holdReasonLabel(code),
  ).find(Boolean);
  const message = event.message?.trim();
  // Identifiers and undeclared machine codes remain available in the raw event details.
  const reasonText = reason || (message && message !== event.type && !/^[a-z0-9_.-]+$/i.test(message) ? message : '—');

  const recoveryCompleted = event.type === 'recovery.completed' ||
    (event.type === 'recovery.decided' && (event.phase === 'RECOVERED' || event.phase === 'COMPLETED'));

  return {
    type,
    hideListReason: recoveryCompleted && (!event.origin || event.origin === 'unknown'),
    phase,
    origin: cancelledBeforePlacement || event.type === 'job.cancelled'
      ? '사용자 요청' : ORIGINS[event.origin] || '미확정',
    reason: reasonText,
    location: event.cluster || event.node || (cancelledBeforePlacement ? '배치 전' : '위치 미기록'),
  };
}
