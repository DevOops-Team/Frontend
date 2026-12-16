import { groupIncidents } from './grouping';
import type { IncidentEvent } from './types';

export const RECOVERY_VIEWS = [
  { key: 'all', label: '전체' },
  { key: 'attention', label: '확인 필요' },
  { key: 'running', label: '복구 중' },
  { key: 'recovered', label: '복구 완료' },
  { key: 'inactive', label: '복구 미실행' },
] as const;
export type RecoveryView = typeof RECOVERY_VIEWS[number]['key'];
export type RecoveryStatus = Exclude<RecoveryView, 'all'>;
export interface RecoveryGroup {
  key: string;
  jobId?: string;
  events: IncidentEvent[];
  current: IncidentEvent;
  status: RecoveryStatus;
  statusLabel?: string;
  hint: string;
}

const REFERENCE = new Set(['IGNORED', 'STALE', 'OBSERVED']);
const ACTIVE = new Set(['RECEIVED', 'CLAIMED', 'FENCED', 'REQUESTED', 'SUBMITTED',
  'GENERATION_ADVANCED', 'WAITING_FOR_STOP', 'OLD_RUN_STOPPED', 'NEW_RUN_SUBMITTED', 'RESUMING', 'RESUME']);
const PAUSED = new Set(['HOLD', 'REVIEW', 'FAILED', 'WAITING_FOR_FAULT']);

export function recoveryState(event: IncidentEvent) {
  if (event.currentRecoveryState) return event.currentRecoveryState;
  if (event.recoveryState) return event.recoveryState;
  if (event.type === 'recovery.held') return 'HOLD';
  if (event.type === 'recovery.completed') return 'RECOVERED';
  return event.phase || '';
}

export function recoveryResultCluster(event: IncidentEvent, history: IncidentEvent[]) {
  const completed = ['recovery.decided', 'recovery.completed'].includes(event.type)
    && ['RECOVERED', 'COMPLETED'].includes(event.recoveryState || event.phase
      || (event.type === 'recovery.completed' ? 'COMPLETED' : ''));
  if (!completed) return event.cluster;
  if (event.placement?.generation === event.generation && event.placement.cluster) return event.placement.cluster;
  if (!event.jobId || !event.recoveryId || event.generation == null) return '';

  const clusters = new Set(history.filter(entry =>
    entry.jobId === event.jobId && entry.generation === event.generation
    && entry.recoveryId === event.recoveryId && entry.cluster
    && ['job.placement', 'job.placed', 'job.resumed'].includes(entry.type)
  ).map(entry => entry.cluster));
  return clusters.size === 1 ? [...clusters][0] : '';
}

export function isReference(event: IncidentEvent) {
  if (event.type === 'job.completed' || isUserStop(event)) return false;
  return REFERENCE.has(recoveryState(event)) || (event.suggestedAction === 'none' && event.category === 'site');
}

function timestamp(event: IncidentEvent) {
  const time = Date.parse(event.time);
  return Number.isFinite(time) ? time : 0;
}

export function chronological(events: IncidentEvent[]) {
  return [...events].sort((a, b) => timestamp(a) - timestamp(b) || a.id.localeCompare(b.id));
}

function isUserCancellation(event: IncidentEvent) {
  return event.type === 'job.cancelled' || event.reason === 'user_cancelled_before_placement';
}

export function isUserStop(event: IncidentEvent) {
  const reason = event.reason || event.message;
  return isUserCancellation(event) || event.type === 'job.stopped' || (event.type === 'recovery.decided'
    && (reason?.startsWith('user_stop') || ['stop_execution_identity_mismatch', 'stop_recovery_identity_changed',
      'stop_requires_worker_cluster', 'stop_intent_or_identity_unverified'].includes(reason)));
}

export function classifyRecoveryEvent(event: IncidentEvent): Pick<RecoveryGroup, 'status' | 'hint' | 'statusLabel'> {
  const state = recoveryState(event);
  if (isUserCancellation(event)) return { status: 'inactive', hint: '사용자 취소', statusLabel: '사용자 취소' };
  if (isUserStop(event) || event.type === 'job.completed') {
    return { status: 'inactive', hint: event.type === 'job.completed' ? '학습 완료' : '사용자 취소·중단' };
  }
  if (event.type.startsWith('recovery.') && ['RECOVERED', 'COMPLETED'].includes(state)) {
    return { status: 'recovered', hint: '복구 완료 기록 확인' };
  }
  if (state === 'REJECTED' || event.suggestedAction === 'refuse') return { status: 'inactive', hint: '자동 복구 거절' };
  if (REFERENCE.has(state)) return { status: 'inactive', hint: state === 'STALE' ? '이전 실행의 참고 사건' : state === 'OBSERVED' ? '관찰만 수행' : '추가 복구 없이 기존 판단에 연결' };
  if (PAUSED.has(state) || event.suggestedAction === 'hold' || event.type === 'fault.held') return { status: 'attention', hint: '보류 사유·해결 조건 확인' };
  if (event.type.startsWith('recovery.') && ACTIVE.has(state)) return { status: 'running', hint: '복구 절차 진행 중' };
  return { status: 'attention', hint: '복구 판정·현재 상태 확인 필요' };
}

export function recoveryGroups(events: IncidentEvent[]): RecoveryGroup[] {
  return [...groupIncidents(chronological(events), true)].filter(([, values]) => values.some(e =>
    e.type.startsWith('fault.') || e.type.startsWith('recovery.') ||
    ['job.failed', 'job.init_failed', 'job.cancelled', 'job.stopped'].includes(e.type))).map(([key, values]) => {
    const ordered = chronological(values);
    const closed = ordered.filter(e => isReference(e) && e.type.startsWith('recovery.'));
    const covered = (event: IncidentEvent) => closed.some(e => e.generation === event.generation
      && e.cluster === event.cluster && timestamp(e) >= timestamp(event)
      && [e.recoveryId, e.sourceEventId, e.faultEventId].some(ref => ref &&
        (ref === event.id || ref === event.recoveryId)));
    // Late duplicate/stale decisions must not replace an actual recovery result.
    const relevant = ordered.filter(e => !isReference(e) && e.type !== 'fault.injected'
      && (!covered(e) || ['RECOVERED', 'COMPLETED'].includes(recoveryState(e)))
      && (e.type.startsWith('recovery.') || e.type.startsWith('fault.') || ['job.failed', 'job.init_failed', 'job.cancelled', 'job.stopped', 'job.completed'].includes(e.type)));
    const fallback = ordered.filter(e => e.type !== 'fault.injected');
    const candidates = relevant.length ? relevant : fallback.length ? fallback : ordered;
    const generation = Math.max(...candidates.map(e => e.generation ?? 0));
    const latestGeneration = candidates.filter(e => (e.generation ?? 0) === generation);
    const latest = latestGeneration.at(-1)!;
    const current = latest.jobId && latest.generation != null && classifyRecoveryEvent(latest).status === 'recovered'
      ? latestGeneration.filter(isUserCancellation).at(-1) ?? latest
      : latest;
    return { key, jobId: current.jobId, events: ordered, current, ...classifyRecoveryEvent(current) };
  }).sort((a, b) => timestamp(b.events.at(-1)!) - timestamp(a.events.at(-1)!) || a.key.localeCompare(b.key));
}

export function recoverySteps(event: IncidentEvent) {
  const stage = event.phase;
  // A known stage positions the progress bar. Completion still requires a verified result.
  const completed = classifyRecoveryEvent(event).status === 'recovered';
  const located = event.type.startsWith('recovery.') && !isReference(event)
    && classifyRecoveryEvent(event).status !== 'inactive'
    && (ACTIVE.has(stage) || PAUSED.has(stage));
  const index = ['RESUMING', 'RESUME'].includes(stage) ? 3
    : ['OLD_RUN_STOPPED', 'NEW_RUN_SUBMITTED', 'SUBMITTED'].includes(stage) ? 2
    : ['FENCED', 'REQUESTED', 'GENERATION_ADVANCED', 'WAITING_FOR_STOP'].includes(stage) ? 1 : 0;
  return ['복구 판정', '종료 확인', '재배치·복원', '학습 진행 확인'].map((label, i) => ({
    label, state: completed ? 'complete'
      : located && i === index ? 'current'
      : located && i < index ? 'previous' : 'unknown',
  }));
}
