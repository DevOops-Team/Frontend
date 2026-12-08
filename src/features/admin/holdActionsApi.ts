export const HOLD_ACTIONS = {
  recheck_placement: {
    label: '배치 정보 다시 확인',
    description: '잡 감시기에 관리 JobSet과 워커 배치를 다시 확인해 달라고 요청합니다.',
  },
  recheck_fault: {
    label: '장애 증거 정정 요청',
    description: '분류기에 원본 장애 신호와 작업·세대·노드를 다시 대조해 달라고 요청합니다.',
  },
  recheck_init: {
    label: 'init 실패 증거 다시 확인',
    description: '실패 Pod의 종료 기록과 같은 세대의 관리 JobSet 신원을 다시 확인해 달라고 요청합니다.',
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
  state: 'accepted' | 'published' | 'consumed' | 'expired' | 'completed' | 'rejected';
  message?: string;
  resultCode?: 'published' | 'no_evidence' | 'lookup_failed' | 'execution_inactive';
  newEventId?: string;
  resultAt?: string;
  retryable?: boolean;
}

export interface CurrentHold {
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
    super(status === 401 || status === 403 ? '운영자 인증이 필요합니다.'
      : status === 503 ? code === 'HOLD_PROJECTION_UNAVAILABLE' ? '복구 상태가 PostgreSQL에 아직 반영되지 않았거나 조회할 수 없습니다.' : '운영자 조치 API 연결을 확인할 수 없습니다.'
      : status === 404 ? '현재 복구 기록을 찾을 수 없습니다.'
      : status === 409 ? 'HOLD 상태가 바뀌었거나 이미 요청이 진행 중입니다.'
      : '요청을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.');
    this.status = status;
  }
}

async function read(url: string, init: RequestInit) {
  // The authenticated same-origin gateway supplies operator credentials.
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
  return typeof request.requestId === 'string' && isKnownAction(request.action) &&
    ['accepted', 'published', 'consumed', 'expired', 'completed', 'rejected'].includes(request.state ?? '') &&
    (request.state !== 'completed' || (
      ['published','no_evidence','lookup_failed','execution_inactive'].includes(request.resultCode ?? '') &&
      typeof request.retryable === 'boolean' &&
      (request.resultCode === 'published' ? typeof request.newEventId === 'string' && request.newEventId.length > 0 : !request.newEventId)
    ));
}

export async function getCurrentHold(id: string, signal: AbortSignal): Promise<CurrentHold> {
  const status: Partial<CurrentHold> | null = await read(`/api/admin/holds/${encodeURIComponent(id)}`, { signal });
  if (!status || status.sourceEventId !== id || typeof status.state !== 'string' ||
    typeof status.generation !== 'number' || typeof status.holdRecordedAt !== 'number' ||
    typeof status.reasonCode !== 'string' || !Array.isArray(status.availableActions)) {
    throw new Error('현재 복구 상태 응답을 확인할 수 없습니다.');
  }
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
