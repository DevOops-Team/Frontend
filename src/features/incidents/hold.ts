import type { IncidentEvent } from './types';

const STAGES: Record<string, string> = {
  RECEIVED: '접수',
  CLAIMED: '복구 권한 확보',
  FENCED: '실행 권한 차단',
  CKPT_INIT: '학습 초기화',
  SUBMITTED: '새 JobSet 제출',
  RESUME: '학습 재개',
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
  other: { label: '보류 사유 확인 필요', action: '원본 메시지 확인' },
  classifier_hold: { label: '분류기 보류 권고', action: '원본 장애 근거 확인', evidence: '분류기가 전달한 실패 원인과 실행 정보를 확인합니다. 이 사유 코드만으로 S3 권한 오류를 확정할 수 없습니다.' },
  recovery_lock_unresolved: { label: '기존 복구 진행', action: '기존 복구와 사건 관계 확인' },
  'another recovery holds job lock': { label: '기존 복구 진행', action: '기존 복구와 사건 관계 확인' },
  collector_unhealthy: { label: '모니터링 수집 상태 확인 불가', action: '수집 경로·원본 장애 근거 확인', evidence: '수집기 상태와 원본 사건의 cause·VPN 터널 상태를 대조합니다. 수집 상태 오류만으로 VPN 단절을 확정하지 않습니다.' },
  vpn_management_path_down: { label: 'VPN 연결 단절', action: 'VPN 관리 경로 복구 확인', evidence: '원본 사건의 management_path 판정·VPN 터널 상태와 현재 정상화 사건을 대조합니다. 학습 종료 여부는 별도 실행·종료 증거로 확인합니다.' },
  job_identity_unresolved: { label: '학습 작업 식별 불가', action: '작업 연결 확인', evidence: '장애 사건의 작업 ID·세대를 실제 실행과 연결할 수 있는지 확인합니다.' },
  straggler_capacity_insufficient: { label: '스트래글러 이전 용량 부족', action: '현재 이전 용량 확인', evidence: '문제 노드를 제외한 가용 GPU와 전체 요청 GPU 수를 대조합니다.' },
  straggler_auto_migration_disabled: { label: '스트래글러 자동 이전 비활성화', action: '자동 이전 정책 확인' },
  straggler_migration_limit: { label: '스트래글러 자동 이전 한도 도달', action: '기존 이전 이력 확인' },
  old_placement_incomplete: { label: '배치 기록 대기', action: '배치 기록 확인', evidence: '같은 작업·세대의 관리 JobSet UID와 워커 클러스터·노드 배치 기록이 들어왔는지 확인합니다.' },
  old_placement_mismatch: { label: '작업·노드 배치 불일치', action: '정정 이벤트 필요', evidence: '실제 배치와 대조한 뒤, 잡 감시기·분류기에서 올바른 작업·세대·클러스터·노드와 새 이벤트 ID를 보내도록 확인합니다.' },
  init_identity_missing: { label: 'init 실패 사건에 실행 UID 누락', action: '정정 이벤트 확인', evidence: 'ckpt-init 발행 경로에서 해당 실행의 Pod UID와 관리 JobSet UID가 포함됐는지 확인합니다.' },
  init_jobset_unverified: { label: 'init 실패의 JobSet 신원 미확인', action: '실행 신원 확인', evidence: '같은 작업·세대의 배치 기록과 실패한 워커 Pod의 UID를 대조합니다.' },
  init_non_transient_failure: { label: '학습 초기화 실패 · 재시도 불가 (상세 원인 미확인)', action: '권한·설정 확인', evidence: '실패 상세에서 S3 403 여부를 확인하고, 실행 역할의 버킷·객체 읽기 권한과 설정을 대조합니다.' },
  restore_baseline_mismatch: { label: '체크포인트 복원 기준 불일치', action: '실패 증거 정정', evidence: '실패 알림의 체크포인트 세대·step을 실제 복원 대상과 대조합니다. 불일치하면 실패 증거를 바로잡습니다.' },
  registration_missing: { label: '작업 등록 누락', action: '등록 기록 확인', evidence: '작업 ID와 세대가 일치하는 등록·펜싱 기록을 확인합니다.' },
  original_jobset_missing: { label: '복구용 원본 JobSet 누락', action: '원본 위치·해시 확인', evidence: '제출 기록의 S3 URI·해시와 저장된 원본 JobSet을 대조합니다.' },
  config_mismatch: { label: '복구 설정 불일치', action: '배포 설정 확인', evidence: '실패 상세에 나온 설정을 실제 JobSet과 배포 설정에 대조합니다.' },
  retry_limit_reached: { label: '연속 복구 한도 초과', action: '반복 실패 원인 확인', evidence: '반복 실패 원인과 기존 실행 종료 여부를 확인한 뒤 새 작업 제출 여부를 결정합니다.' },
  stage_timeout: { label: '복구 확인 정보 부족', action: '누락된 증거 확인' },
  api_attempts_exhausted: { label: 'API 재시도 한도 초과', action: 'API 접근 확인' },
  operation_error: { label: '복구 작업 오류', action: '실패한 호출 확인' },
  unclassified_job_failure: { label: '관련 장애 분류 없음', action: '분류 사건 확인' },
  ambiguous_job_failure: { label: '작업 실패와 연결할 장애 사건을 특정할 수 없음', action: '관련 사건 대조' },
};


const REASON_DESCRIPTIONS: Record<string, string> = {
  other: '복구가 보류됐지만, 저장된 사유 코드만으로는 이유를 확인할 수 없습니다. 아래 원본 메시지와 같은 작업의 복구 이력을 확인해 주세요.',
  recovery_lock_unresolved: '다른 복구가 이 작업의 복구 권한을 보유하고 있어 추가 복구를 시작하지 않았습니다. 기존 복구가 이번 장애도 처리하는지 자동으로 재확인하며, 확인되면 해당 복구에 연결합니다.',
  'another recovery holds job lock': '다른 복구가 이 작업의 복구 권한을 보유하고 있어 추가 복구를 시작하지 않았습니다. 기존 복구가 이번 장애도 처리하는지 자동으로 재확인하며, 확인되면 해당 복구에 연결합니다.',
  classifier_hold: '분류기가 자동 재시작 대신 보류를 권고했습니다. 원본 장애 근거에서 구체적인 원인을 확인해야 합니다.',
  collector_unhealthy: '모니터링 수집 상태가 정상이 아니어서 복구를 보류했습니다. 이 사유만으로 VPN 단절이나 학습 종료를 뜻하지 않습니다.',
  vpn_management_path_down: '복구 컨트롤러가 원본 사건을 VPN 관리 경로 단절로 구분해 복구를 보류했습니다. VPN 정상화와 실행 상태를 확인해야 하며, 이 기록만으로 학습 종료를 확정하지 않습니다.',
  job_identity_unresolved: '이 장애가 어떤 학습 작업과 실행 세대에 해당하는지 확인하지 못해 복구를 보류했습니다.',
  old_placement_incomplete: '기존 학습이 어느 클러스터·노드에서 실행됐는지 확인할 배치 기록이 부족해 복구를 보류했습니다.',
  old_placement_mismatch: '장애 사건의 작업·노드 정보가 실제 배치 기록과 맞지 않아 복구를 보류했습니다.',
  init_identity_missing: '학습 준비 단계의 실패 알림에 Pod UID 또는 JobSet UID가 없어 어떤 실행의 실패인지 확인하지 못했습니다.',
  init_jobset_unverified: '학습 준비에 실패한 Pod가 이번 작업의 JobSet에 속하는지 확인하지 못해 복구를 보류했습니다.',
  init_non_transient_failure: '학습 준비 중 자동 재시도로 해결하기 어려운 오류가 확인됐습니다. 접근 권한이나 설정을 확인해야 합니다.',
  restore_baseline_mismatch: '실패 알림의 체크포인트 세대·스텝이 실제 복원 기준과 맞지 않아 다음 복구를 보류했습니다.',
  registration_missing: '복구에 필요한 작업 등록 기록을 찾지 못해 복구를 보류했습니다.',
  original_jobset_missing: '학습을 다시 제출할 원본 JobSet 정보를 찾지 못해 복구를 보류했습니다.',
  config_mismatch: '등록된 복구 설정과 실제 실행 설정이 맞지 않아 복구를 보류했습니다.',
  retry_limit_reached: '연속 자동 복구 횟수가 허용 한도에 도달해 추가 복구를 보류했습니다.',
  stage_timeout: '해당 복구 단계의 확인 마감까지 필요한 결과나 증거를 확보하지 못해 진행을 보류했습니다. 이 기록만으로 기존 실행의 종료나 새 학습의 시작을 확정할 수 없습니다.',
  api_attempts_exhausted: '필요한 API 호출이 정해진 재시도 횟수 안에 성공하지 못해 복구를 보류했습니다.',
  operation_error: '복구 처리 중 오류가 발생해 진행을 보류했습니다. 원본 메시지와 실패한 호출을 확인해야 합니다.',
  unclassified_job_failure: '학습 실패는 확인했지만 같은 실행에 연결할 장애 분류 사건을 찾지 못해 복구를 보류했습니다.',
  ambiguous_job_failure: '학습 실패와 연결될 수 있는 장애 사건을 하나로 특정하지 못해 복구를 보류했습니다.',
  straggler_capacity_insufficient: '느린 노드를 제외하고 학습 그룹 전체를 다시 배치할 GPU 용량이 부족해 이전을 보류했습니다. 이 사유만으로 기존 학습을 중단했다는 뜻은 아닙니다.',
  straggler_auto_migration_disabled: '스트래글러가 감지됐지만 자동 이전 기능이 꺼져 있어 이전을 보류했습니다.',
  straggler_migration_limit: '이 작업에 허용된 스트래글러 자동 이전 횟수를 사용해 추가 이전을 보류했습니다.',
};

const INIT_FAILURES: Record<string, { label: string; description: string }> = {
  init_s3_access_denied: { label: 'S3 접근 권한 오류 (403/AccessDenied)', description: '학습 파일 다운로드가 S3 접근 거부로 실패했습니다. 실행 역할·버킷 정책·필요한 KMS 권한을 수정하고 실제 접근 성공을 확인해야 합니다.' },
  init_s3_credentials_invalid: { label: 'S3 인증 정보 오류', description: 'S3 요청의 자격 증명 만료·키 오류 또는 서명 불일치가 확인됐습니다. 실행 역할과 자격 증명 전달을 확인해야 합니다.' },
  init_s3_object_missing: { label: 'S3 버킷·객체 없음 (404)', description: '다운로드 대상 버킷이나 객체를 찾지 못했습니다. 입력 경로와 실제 업로드 여부를 확인해야 합니다.' },
  init_s3_connection_failed: { label: 'S3 연결 실패·시간 초과', description: 'S3 다운로드의 연결 실패 또는 시간 초과가 확인됐습니다. 재시도 여부는 원본 transient 판정과 복컨 정책을 따릅니다.' },
  init_download_transient: { label: '학습 파일 다운로드 일시 오류', description: '생산자가 일시 오류로 보고한 다운로드 실패입니다. 권한 오류로 단정하지 않으며, 재시도 결과와 현재 보류 사유를 확인해야 합니다.' },
  init_world_size_mismatch: { label: '학습 프로세스 수 설정 불일치', description: '학습 프로세스 수(world size)가 승인된 설정과 일치하지 않습니다. 설정을 수정해야 합니다.' },
  init_config_mismatch: { label: '학습 초기화 설정 불일치', description: '실행 설정과 체크포인트에 기록된 설정이 일치하지 않습니다. 원본 설정을 대조하고 수정해야 합니다.' },
  init_registration_missing: { label: '학습 작업 등록 정보 없음', description: 'DynamoDB에서 이번 실행의 작업 등록을 찾지 못했습니다. 등록 정보를 먼저 확인해야 합니다.' },
  init_ddb_connection_failed: { label: 'DynamoDB 연결 실패', description: '학습 초기화 중 DynamoDB에 연결하지 못했습니다. S3 권한 오류와 구분해 연결 경로를 확인해야 합니다.' },
  init_generation_mismatch: { label: '학습 초기화 세대 불일치', description: '이번 init의 세대와 현재 실행 권한의 세대가 일치하지 않습니다.' },
  init_owner_conflict: { label: '학습 실행 소유권 충돌', description: '이번 init이 현재 실행 권한을 확보하지 못했습니다.' },
  init_download_stalled: { label: '학습 파일 다운로드 진행 정지', description: '다운로드 진행이 정지된 것으로 보고됐습니다. 네트워크와 저장소 응답을 확인해야 합니다.' },
  init_download_too_slow: { label: '학습 파일 다운로드 예상 시간 초과', description: '다운로드 예상 시간이 허용된 준비 시간을 초과했습니다.' },
  init_checkpoint_corrupt: { label: '체크포인트 무결성 오류', description: '복원하려던 체크포인트의 무결성 오류가 보고됐습니다. 이전 승인본 등 복컨의 복원 판단을 확인해야 합니다.' },
  init_nontransient_unknown: { label: '학습 초기화 실패 · 재시도 불가 (상세 원인 미확인)', description: '비일시 오류라는 근거만 남아 있습니다. S3 권한 오류나 특정 설정 오류로 단정할 수 없어 원본 init 기록 확인이 필요합니다.' },
};
const INIT_CAUSE_REASONS = new Set(['', 'hold', 'classifier_hold', 'init_non_transient_failure', 'config_mismatch', 'registration_missing', 'generation_mismatch', 'owner_conflict']);
export function initFailurePresentation(reason: string, code?: string) {
  return INIT_CAUSE_REASONS.has(typeof reason === 'string' ? reason.toLowerCase() : '') && typeof code === 'string' && Object.hasOwn(INIT_FAILURES, code) ? INIT_FAILURES[code] : undefined;
}

export function heldReasonText(cause: string) {
  if (cause === '기존 복구 진행') return '기존 복구 진행으로 추가 복구 보류';
  if (cause === 'other' || cause === '보류 사유 확인 필요') return '보류 사유 확인 필요';
  const last=cause.match(/[가-힣](?=[^가-힣]*$)/)?.[0];
  const ending=last ? (last.charCodeAt(0)-0xac00)%28 : 0;
  return `${cause}${ending && ending!==8 ? '으로' : '로'} 인해 복구 작업 보류`;
}
export function rawHoldCause(event: IncidentEvent) {
  if (!INIT_CAUSE_REASONS.has(typeof event.reason === 'string' ? event.reason.toLowerCase() : '') || (event.initFailureCode !== 'init_nontransient_unknown' && initFailurePresentation(event.reason, event.initFailureCode))) return undefined;
  const detail=event.initDetail;
  const raw=event.raw;
  const value=detail && typeof detail==='object' && 'error' in detail ? detail.error
    : raw && typeof raw==='object' && 'log_line' in raw ? raw.log_line : undefined;
  return typeof value==='string' && value.trim() ? value.trim().replace(/\s+/g,' ').slice(0,240) : undefined;
}

export function holdStageLabel(stage?: string) {
  if (!stage || ['HOLD', 'REVIEW'].includes(stage)) return '단계 미기록';
  return Object.hasOwn(STAGES, stage) ? STAGES[stage] : stage;
}

export function holdReasonLabel(code: string, stage?: string, initFailureCode?: string) {
  const key = code.toLowerCase();
  const init = initFailurePresentation(key, initFailureCode);
  if (init) return init.label;
  if (key === 'stage_timeout') {
    const label = holdStageLabel(stage);
    return label === '단계 미기록' ? '복구 확인 정보 부족 (단계 미기록)' : `${label} 단계의 복구 확인 정보 부족`;
  }
  return Object.hasOwn(REASONS, key) ? REASONS[key].label : undefined;
}

export function holdReasonCode(event: IncidentEvent) {
  const code = typeof event.reason === 'string' ? event.reason.toLowerCase() : '';
  if ((!code || code === 'other') && event.message?.trim() === 'another recovery holds job lock') return 'recovery_lock_unresolved';
  return event.vpnIncident && code === 'collector_unhealthy' ? 'vpn_management_path_down' : code;
}

export function describeHold(event: IncidentEvent) {
  const code = holdReasonCode(event);
  const reason = Object.hasOwn(REASONS, code) ? REASONS[code] : undefined;
  const init = initFailurePresentation(code, event.initFailureCode);
  const rawCause = rawHoldCause(event);
  return {
    stage: holdStageLabel(event.phase),
    label: heldReasonText(rawHoldCause(event) || holdReasonLabel(code, event.phase, event.initFailureCode) || event.reason || (event.message === event.type ? '보류 사유 미기록' : event.message || '보류 사유 미기록')),
    description: rawCause ? '원본 오류로 인해 복구 작업을 보류했습니다. 아래 원본 raw·init 상세를 확인하고 해당 오류의 해결 근거를 검증해 주세요.' : init?.description ?? (code === 'stage_timeout'
      ? `${holdStageLabel(event.phase) === '단계 미기록' ? '해당 복구' : holdStageLabel(event.phase)} 단계에서 정해진 시간 안에 필요한 결과나 증거를 확인하지 못해 진행을 보류했습니다. 이 기록만으로 기존 실행의 종료나 새 학습의 시작을 확정할 수 없습니다.`
      : Object.hasOwn(REASON_DESCRIPTIONS, code) ? REASON_DESCRIPTIONS[code]
      : '보류 사유에 대한 추가 확인이 필요합니다. 아래 원본 메시지와 같은 작업의 복구 이력을 확인해 주세요.'),
    action: reason?.action ?? '상세 확인',
    evidence: reason?.evidence ?? (Object.hasOwn(STAGE_EVIDENCE, event.phase)
      ? STAGE_EVIDENCE[event.phase] : '기록에 남은 사유와 해당 작업의 복구 흐름을 확인합니다.'),
  };
}
