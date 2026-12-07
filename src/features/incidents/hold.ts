import type { IncidentEvent } from './types';

const STAGES: Record<string, string> = {
  WAITING_FOR_FAULT: '장애 분류 대기',
  INIT_FAILED: 'ckpt-init',
  REQUESTED: '옛 실행 종료',
  GENERATION_ADVANCED: '옛 실행 종료',
  WAITING_FOR_STOP: '옛 실행 종료',
  OLD_RUN_STOPPED: '새 JobSet 제출',
  NEW_RUN_SUBMITTED: '새 JobSet 배치',
  RESUMING: '학습 재개',
};

const STOP_EVIDENCE = '같은 RR의 옛 JobSet·Workload·Pod 종료 증거와 1차 ACK를 확인합니다.';
const SUBMISSION_EVIDENCE = '같은 RR과 복구 ID·세대가 일치하는 새 관리 JobSet의 UID와 2차 ACK를 확인합니다.';

const STAGE_EVIDENCE: Record<string, string> = {
  WAITING_FOR_FAULT: '같은 작업·세대·클러스터에서 분류기가 발행한 장애 사건을 확인합니다.',
  REQUESTED: STOP_EVIDENCE,
  GENERATION_ADVANCED: STOP_EVIDENCE,
  WAITING_FOR_STOP: STOP_EVIDENCE,
  OLD_RUN_STOPPED: SUBMISSION_EVIDENCE,
  NEW_RUN_SUBMITTED: SUBMISSION_EVIDENCE,
  RESUMING: '새 JobSet의 배치, 체크포인트 복원 step과 새 세대의 첫 완료 step을 확인합니다.',
};

const REASONS: Record<string, { label: string; action: string; evidence?: string }> = {
  old_placement_incomplete: { label: '배치 기록 대기', action: '배치 기록 확인', evidence: '같은 작업·세대의 관리 JobSet UID와 워커 클러스터·노드 배치 기록이 들어왔는지 확인합니다.' },
  old_placement_mismatch: { label: '작업·노드 배치 불일치', action: '정정 이벤트 필요', evidence: '실제 배치와 대조한 뒤, 잡 감시기·분류기에서 올바른 작업·세대·클러스터·노드와 새 이벤트 ID를 보내도록 확인합니다.' },
  init_identity_missing: { label: 'init 실패 사건에 실행 UID 누락', action: '정정 이벤트 확인', evidence: 'ckpt-init 발행 경로에서 해당 실행의 Pod UID와 관리 JobSet UID가 포함됐는지 확인합니다.' },
  init_jobset_unverified: { label: 'init 실패의 JobSet 신원 미확인', action: '실행 신원 확인', evidence: '같은 작업·세대의 배치 기록과 실패한 워커 Pod의 UID를 대조합니다.' },
  init_non_transient_failure: { label: '재시도 대상이 아닌 init 오류', action: '권한·설정 확인', evidence: '실패 상세에서 S3 403 여부를 확인하고, 실행 역할의 버킷·객체 읽기 권한과 설정을 대조합니다.' },
  restore_baseline_mismatch: { label: '체크포인트 복원 기준 불일치', action: '실패 증거 정정', evidence: '실패 알림의 체크포인트 세대·step을 실제 복원 대상과 대조합니다. 불일치하면 실패 증거를 바로잡습니다.' },
  registration_missing: { label: '작업 등록 누락', action: '등록 기록 확인', evidence: '작업 ID와 세대가 일치하는 등록·펜싱 기록을 확인합니다.' },
  original_jobset_missing: { label: '복구용 원본 JobSet 누락', action: '원본 위치·해시 확인', evidence: '제출 기록의 S3 URI·해시와 저장된 원본 JobSet을 대조합니다.' },
  config_mismatch: { label: '복구 설정 불일치', action: '배포 설정 확인', evidence: '실패 상세에 나온 설정을 실제 JobSet과 배포 설정에 대조합니다.' },
  retry_limit_reached: { label: '연속 복구 한도 초과', action: '반복 실패 원인 확인', evidence: '반복 실패 원인과 기존 실행 종료 여부를 확인한 뒤 새 작업 제출 여부를 결정합니다.' },
  stage_timeout: { label: '단계 마감 초과', action: '누락된 증거 확인' },
  api_attempts_exhausted: { label: 'API 재시도 한도 초과', action: 'API 접근 확인' },
  operation_error: { label: '복구 작업 오류', action: '실패한 호출 확인' },
  unclassified_job_failure: { label: '관련 장애 분류 없음', action: '분류 사건 확인' },
  ambiguous_job_failure: { label: '작업 실패와 연결할 장애 사건을 특정할 수 없음', action: '관련 사건 대조' },
};

export function holdReasonLabel(code: string) {
  return Object.hasOwn(REASONS, code) ? REASONS[code].label : undefined;
}

export function describeHold(event: IncidentEvent) {
  const reason = Object.hasOwn(REASONS, event.reason) ? REASONS[event.reason] : undefined;
  return {
    stage: Object.hasOwn(STAGES, event.phase) ? STAGES[event.phase] : event.phase || '단계 미기록',
    label: reason?.label ?? (event.message === event.type ? '복구 보류' : event.message || '복구 보류'),
    action: reason?.action ?? '상세 확인',
    evidence: reason?.evidence ?? (Object.hasOwn(STAGE_EVIDENCE, event.phase)
      ? STAGE_EVIDENCE[event.phase] : '기록에 남은 사유와 해당 작업의 복구 흐름을 확인합니다.'),
  };
}
