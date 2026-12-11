export interface ExternalHoldGuidance {
 title: string; repair: string; resume: string; submission: string;
 recheck?: { label: string; description: string; confirmations: string[]; placeholder: string };
}

const ACCESS: ExternalHoldGuidance = {
 title: '접근 권한·설정을 직접 확인해 주세요',
 repair: 'S3 403이라면 담당자가 AWS IAM·버킷 정책·필요한 KMS 권한을 수정하고, 실제 학습 역할로 해당 객체의 읽기·쓰기를 검증해 주세요. 다른 init 오류라면 원본 오류에 맞는 설정을 수정해 주세요. 이 화면에서는 권한이나 설정을 변경하지 않습니다.',
 resume: '권한 수정만으로 자동 재개되지 않습니다. 실제 학습 역할로 실패했던 S3 접근이 성공하는지 검증한 뒤 아래 버튼으로 기존 HOLD의 재검토를 요청해 주세요. 요청 접수는 복구 완료를 뜻하지 않습니다.',
 submission: '같은 복구를 이어갈 수 있는지 먼저 확인해 주세요. 새 작업을 무조건 제출할 필요는 없으며, 기존 작업의 종료·취소 여부와 재검토 결과에 따라 결정합니다.',
 recheck: {
  label: '수정 후 재검토 요청',
  description: '권한·설정 수정과 접근 검증 내용을 기록하고, 복구 컨트롤러에 기존 HOLD를 1회 재검토해 달라고 요청합니다.',
  confirmations: ['실제 학습 역할로 실패했던 접근 또는 설정 검증에 성공했음을 확인했습니다.'],
  placeholder: '예: S3 읽기 권한 수정 후 같은 학습 역할로 실패했던 객체 다운로드 성공 확인',
 },
};
const CONNECTION: ExternalHoldGuidance = {
 title: '연결 상태를 직접 복구해 주세요',
 repair: '담당자가 VPN 터널·라우팅·방화벽·EKS API 주소와 자격 증명을 확인하고 실제 조회 성공을 검증해 주세요. 이 화면에서는 네트워크나 클러스터 설정을 변경하지 않습니다.',
 resume: '컨트롤러는 지원되는 HOLD에서 하트비트와 기존 RR의 종료·제출 증거를 다시 확인합니다. VPN 연결 복구만으로 모든 HOLD가 해제되지는 않습니다. site 하트비트 보류가 남거나 재확인 대상이 아닌 오류라면 운영자가 해당 복구의 재개 조건을 확인해 주세요.',
 submission: '기존 복구를 우선 유지하며 새 작업을 바로 제출하지 마세요. 유효한 옛 실행 종료 증거가 확인된 뒤 기존 복구를 이어갈 수 있는지 확인합니다.',
};
const CAPACITY: ExternalHoldGuidance = {
 title: '배치 가능한 GPU 용량을 확보해 주세요',
 repair: '담당자가 정상 GPU 노드를 확보하거나, 점검이 끝난 노드의 cordon·스케줄링 제한을 확인해 주세요. 새 노드 생성은 용량 확보 방법 중 하나이며, 이 화면에서는 노드를 생성하거나 격리를 해제하지 않습니다.',
 resume: '용량 확보 후에도 같은 학습이 여전히 느리고 이전이 필요한지 확인해 주세요. 아래 운영자 재검토 요청을 사용하면 새 분류기 사건을 기다리지 않고 기존 HOLD를 재검토할 수 있습니다. 복컨이 현재 용량·실행 신원·이전 한도 등 조건을 다시 검사하며, 강제로 HOLD를 해제하지 않습니다.',
 submission: '새 작업을 바로 제출할 필요는 없습니다. 기존 HOLD와 실행 세대를 유지하고, 유효한 스트래글러 재사건 또는 운영자 재검토 절차를 통해 재개 조건을 확인해 주세요.',
 recheck: {
  label: '용량 확보 후 이전 재검토',
  description: '확보한 GPU 용량과 현재 지연 상태를 기록하고, 같은 복구 ID로 이전 조건을 다시 검사해 달라고 요청합니다.',
  confirmations: ['문제 노드를 제외하고 학습 그룹을 배치할 GPU 용량을 확보했음을 확인했습니다.', '현재도 같은 학습이 느리고 이전이 필요함을 확인했습니다.'],
  placeholder: '예: 예비 GPU 확보, 문제 노드 제외 후 요청 GPU 수 수용 가능 확인. 현재 지연과 이전 필요성 확인 결과',
 },
};

export function externalHoldGuidance(reason: string): ExternalHoldGuidance | undefined {
 switch(reason.trim().toLowerCase()) {
  case 'init_non_transient_failure': return ACCESS;
  case 'site_heartbeat_alive':
  case 'site_heartbeat_unknown':
  case 'api_attempts_exhausted': return CONNECTION;
  case 'straggler_capacity_insufficient':
  case 'straggler_capacity_unknown': return CAPACITY;
  default: return undefined;
 }
}

export const VPN_HOLD_GUIDANCE: ExternalHoldGuidance = {
 title: 'VPN 연결 단절 · 관리 경로를 확인해 주세요',
 repair: '담당자가 VPN 터널·라우팅·EKS API 연결을 복구해 주세요. 이 화면에서는 네트워크 설정을 변경하지 않습니다.',
 resume: '자동 정상화 감지는 계속 동작합니다. 정상화 기록이 누락됐거나 분류기가 재시작했다면 아래 버튼으로 현재 상태를 다시 확인할 수 있습니다.',
 submission: '버튼은 복구 완료 승인이 아닙니다. 실제 정상화와 기존 실행의 종료·재개 조건을 복구 컨트롤러가 확인합니다. 새 작업을 바로 제출하지 마세요.',
};
