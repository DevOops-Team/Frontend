import type { RecoveryContext, RecoveryReference } from './holdActionsApi';
import { formatDateTime } from '../training/lib/format';
import { holdReasonLabel, holdStageLabel } from '../incidents/hold';

const STATUS: Record<string,string> = {
 unavailable: '조회할 수 없습니다. 연결·조회 권한과 테이블 설정을 확인해 주세요.',
 not_found: '해당 복구 기록이 없습니다. 삭제·만료 여부를 확인해 주세요.',
 no_current_owner: '조회 시점에 복구 권한을 가진 복구 ID가 없습니다.',
 identity_mismatch: '작업·세대 또는 사건 신원이 맞지 않아 상세 정보를 표시하지 않습니다.',
 changed: '조회 중 복구 권한이나 단계가 바뀌었습니다. 최신 상태를 다시 조회해 주세요.',
 not_recorded: '이 사건에 연결된 복구 ID가 기록되지 않았습니다. 현재 권한의 복구를 과거 연결로 추정하지 않습니다.',
};
function Reference({value}: {value:RecoveryReference}) {
 return <dl className="admin-hold-live-facts">
  <div className="admin-hold-full"><dt>복구 ID</dt><dd><code>{value.id}</code></dd></div>
  <div className="admin-hold-full"><dt>원본 장애 사건 ID</dt><dd><code>{value.sourceEventId}</code></dd></div>
  <div><dt>원본 장애</dt><dd>{[value.source,value.sourceCategory].filter(Boolean).join(' · ')||'미기록'}</dd></div>
  <div><dt>복구 상태</dt><dd>{value.state||'미기록'}</dd></div>
  <div><dt>복구 단계</dt><dd>{holdStageLabel(value.stage)}</dd></div>
  <div><dt>세대</dt><dd>{value.sourceGeneration||'미기록'} → {value.generation||'미기록'}</dd></div>
  <div className="admin-hold-full"><dt>RelocationRequest (RR)</dt><dd><code>{value.relocationRequest||'미기록'}</code></dd></div>
  {value.reason&&<div className="admin-hold-full"><dt>사유</dt><dd>{holdReasonLabel(value.reason,value.stage)||value.reason}</dd></div>}
 </dl>;
}
export function RecoveryContextDetails({context,relatedEventId}: {context?:RecoveryContext;relatedEventId?:string}) {
 return <section className="admin-hold-panel admin-recovery-context" aria-label="복구 권한과 연결된 복구">
  <h3>복구 권한과 연결된 복구</h3>
  <div className="admin-recovery-context-group">
   <p>현재 권한은 조회 시점의 정보입니다. 과거 장애 당시의 권한을 의미하지 않으며, 아래 정보만으로 HOLD를 해제하지 않습니다.</p>
   {context?.observedAt&&<p>조회 시각 · {formatDateTime(context.observedAt)}</p>}
  </div>
  <div className="admin-recovery-context-group">
   <h4>현재 권한을 가진 복구 (DynamoDB)</h4>
   {context?.currentOwnerId && !context.currentOwner && <p>현재 복구 ID · <code>{context.currentOwnerId}</code></p>}
   {context?.currentOwner ? <Reference value={context.currentOwner}/> : <p role="status">{STATUS[context?.currentOwnerStatus||'unavailable']||STATUS.unavailable}</p>}
  </div>
  <div className="admin-recovery-context-group">
   <h4>이 사건에 연결된 복구 (명시된 연결 기록)</h4>
   {(context?.relatedRecoveryId||relatedEventId)&&<p>연결된 복구 ID · <code>{context?.relatedRecoveryId||relatedEventId}</code></p>}
   {context?.relatedRecovery ? <Reference value={context.relatedRecovery}/> : <p role="status">{STATUS[context?.relatedStatus||'not_recorded']||STATUS.unavailable}</p>}
  </div>
 </section>;
}
