export interface ExternalHoldGuidance { title: string; repair: string; resume: string; submission: string }

const ACCESS: ExternalHoldGuidance = {
 title: '접근 권한·설정을 직접 확인해 주세요',
 repair: 'S3 403이라면 담당자가 AWS IAM·버킷 정책·필요한 KMS 권한을 수정하고, 실제 학습 역할로 해당 객체의 읽기·쓰기를 검증해 주세요. 다른 init 오류라면 원본 오류에 맞는 설정을 수정해 주세요. 이 화면에서는 권한이나 설정을 변경하지 않습니다.',
 resume: '이 사유는 권한 수정만으로 자동 재개되지 않습니다. 수정·검증 후 운영자가 별도 운영 절차로 기존 HOLD의 재검토를 요청해야 합니다. 이 화면에서는 재검토 요청 버튼을 제공하지 않습니다.',
 submission: '같은 복구를 이어갈 수 있는지 먼저 확인해 주세요. 새 작업을 무조건 제출할 필요는 없으며, 기존 작업의 종료·취소 여부와 재검토 결과에 따라 결정합니다.',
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
 resume: '스트래글러 용량 HOLD는 GPU 용량뿐 아니라 최신 분류 근거와 이전 조건도 다시 확인합니다. 새 근거가 유효한 동안 용량이 확보되면 같은 복구를 재개할 수 있지만, 용량 증가만으로 자동 재개를 보장하지 않습니다.',
 submission: '새 작업을 바로 제출할 필요는 없습니다. 기존 HOLD와 실행 세대를 유지하고, 유효한 스트래글러 재사건 또는 운영자 재검토 절차를 통해 재개 조건을 확인해 주세요.',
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
