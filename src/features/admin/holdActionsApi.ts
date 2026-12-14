export interface RecoveryReference {
 id:string; jobId:string; sourceEventId:string; sourceCategory?:string; source?:string;
 state?:string; stage?:string; reason?:string; relocationRequest?:string;
 sourceGeneration:number; generation:number; cluster?:string;
}
export interface RecoveryContext {
 observedAt:string; currentOwnerId?:string; currentOwnerStatus:string; currentOwner?:RecoveryReference;
 relatedStatus:string; relatedRecoveryId?:string; relatedRecovery?:RecoveryReference; linkSource?:string;
}
export const HOLD_ACTIONS = {
  recheck_vpn: {
    label: 'VPN 상태 재확인',
    description: '모니터링에 VPN과 EKS 연결 상태를 다시 조회해 달라고 요청합니다. 복구 완료 승인이나 강제 재개가 아닙니다.',
  },
  recheck_fault: {
    label: '장애 증거 정정 요청',
    description: '분류기에 원본 장애 신호와 작업·세대·노드를 다시 대조해 달라고 요청합니다.',
  },
  recheck_after_repair: {
    label: '수정 후 재검토 요청',
    description: '수정·검증 내용을 기록하고 복구 컨트롤러에 1회 재검토를 요청합니다.',
  },
} as const;

export type HoldAction = keyof typeof HOLD_ACTIONS;

export interface HoldRequestStatus {
  requestId: string;
  action: HoldAction;
  handler?: 'controller' | 'classifier';
  outcome?: string;
  state: 'accepted' | 'published' | 'consumed' | 'expired' | 'completed' | 'rejected';
  message?: string;
  resultCode?: 'published' | 'no_evidence' | 'lookup_failed' | 'execution_inactive' | 'still_down' | 'cancelled' | 'superseded' | 'request_expired' | 'hold_changed' | 'execution_ended' | 'execution_changed' | 'execute_mode_required' | 'source_not_found' | 'request_already_pending';
  newEventId?: string;
  resultAt?: string;
  retryable?: boolean;
}

export interface OperationError {
  schemaVersion: number; recordedAt: number; stage: string; stageLabel: string;
  exceptionType: string; message: string; httpStatus?: number; serviceErrorCode?: string;
  callPath?: ErrorLocation[]; failureLocation?: ErrorLocation;
}
export interface ErrorLocation { file: string; function: string; line: number }

export interface CurrentHold {
 relatedEventId?: string;
 recoveryContext?: RecoveryContext;
 operationError?: OperationError;
  initFailureCode?: string;
  serviceInterruption?: { kind: 'vpn'; blocked: boolean };
  vpnRecheck?: { requestId: string; pending: boolean; expiresAt: number; resultCode?: string };
  stateVersion?: number;
  observedAt?: string;
  projectionFresh?: boolean;
  sourceEventId: string;
  jobId: string;
  state: string;
  stage: string;
  generation: number;
  reasonCode: string;
  holdRecordedAt: number;
  blockingEvidence?: string;
  lastCheck?: string;
  relocationRequest?: string;
  availableActions: HoldAction[];
  latestRequest?: HoldRequestStatus;
}

export interface HoldActionRequest {
  stateVersion?: number;
  requestId: string;
  action: HoldAction;
  generation: number;
  reasonCode: string;
  holdRecordedAt: number;
  note?: string;
}

export class HoldRequestError extends Error {
  readonly status: number;

  constructor(status: number, code = '') {
    super(status === 403 && code === 'OPERATOR_PERMISSION_REQUIRED' ? '조회 전용 운영자는 조치를 요청할 수 없습니다. root 운영자에게 write 또는 all 권한을 요청해 주세요.'
      : status === 401 || status === 403 ? '운영자 인증이 필요합니다.'
      : status === 503 ? code === 'HOLD_PROJECTION_UNAVAILABLE' ? '복구 상태가 PostgreSQL에 아직 반영되지 않았거나 조회할 수 없습니다.' : '운영자 조치 API 연결을 확인할 수 없습니다.'
      : status === 404 ? '현재 복구 기록을 찾을 수 없습니다.'
      : status === 409 ? 'HOLD 상태가 바뀌었거나 이미 요청이 진행 중입니다.'
      : '요청을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.');
    this.status = status;
  }
}

async function read(url: string, init: RequestInit) {
  // Same-origin Backend session supplies the operator identity.
  const response = await fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new HoldRequestError(response.status, body.code);
  }
  return response.json();
}

function isKnownAction(action: unknown): action is HoldAction {
  return typeof action === 'string' && Object.hasOwn(HOLD_ACTIONS, action);
}

function isRequestStatus(value: unknown): value is HoldRequestStatus {
  if (!value || typeof value !== 'object') return false;
  const request = value as Partial<HoldRequestStatus>;
  if (typeof request.requestId !== 'string' || !isKnownAction(request.action)) return false;
  if (request.newEventId !== undefined && typeof request.newEventId !== 'string') return false;
  const handler = (request.action === 'recheck_after_repair' || request.action === 'recheck_vpn') ? 'controller' : 'classifier';
  if (request.handler !== handler) return false;
  if (request.state === 'published' && !request.outcome) return true;
  if (handler === 'controller') return ['accepted', 'consumed', 'rejected', 'expired'].includes(request.state ?? '') && request.outcome === request.state;
  if (request.state === 'expired') return request.outcome === 'expired';
  if (request.state !== 'completed') return false;
  if (request.resultCode === 'published') return request.outcome === 'new_fault_event' && request.retryable === false;
  if (request.resultCode === 'no_evidence' || request.resultCode === 'lookup_failed') return request.outcome === request.resultCode && request.retryable === true;
  return request.resultCode === 'execution_inactive' && request.outcome === request.resultCode && request.retryable === false;
}

export async function getCurrentHold(id: string, signal: AbortSignal): Promise<CurrentHold> {
  const status: Partial<CurrentHold> | null = await read(`/api/admin/holds/${encodeURIComponent(id)}`, { signal });
  if (!status || status.sourceEventId !== id || typeof status.state !== 'string' ||
    typeof status.generation !== 'number' || typeof status.holdRecordedAt !== 'number' ||
    typeof status.reasonCode !== 'string' || !Array.isArray(status.availableActions)) {
    throw new Error('현재 복구 상태 응답을 확인할 수 없습니다.');
  }
  if (status.latestRequest !== undefined && !isRequestStatus(status.latestRequest)) throw new Error('재검토 요청의 처리 주체·결과 계약을 확인할 수 없습니다.');
  return {
    ...status as CurrentHold,
    availableActions: status.availableActions.filter(isKnownAction),
    latestRequest: isRequestStatus(status.latestRequest) ? status.latestRequest : undefined,
  };
}

export async function postHoldRequest(id: string, request: HoldActionRequest, signal: AbortSignal): Promise<HoldRequestStatus> {
  const status: unknown = await read(`/api/admin/holds/${encodeURIComponent(id)}/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!isRequestStatus(status) || status.requestId !== request.requestId || status.action !== request.action) {
    throw new Error('요청 응답을 확인할 수 없습니다.');
  }
  return status;
}

