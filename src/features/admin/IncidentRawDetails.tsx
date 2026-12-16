import type { IncidentEvent } from '../incidents/types';

export function hasIncidentRawDetails(event: IncidentEvent) {
 return !['operation_error', 'api_attempts_exhausted'].includes((event.reason || '').toLowerCase())
  && event.rawStatus !== 'unavailable'
  && (event.raw != null || event.initDetail != null || Boolean(event.initReason?.trim()));
}

export function IncidentRawDetails({event}:{event:IncidentEvent}) {
 if (!hasIncidentRawDetails(event)) return null;
 return <details className="admin-hold-raw"><summary>원본 raw · init 오류 상세</summary>
  <div className="admin-hold-raw-content">
   {event.rawSourceEventId&&<p>원본 사건 ID: <code>{event.rawSourceEventId}</code></p>}
   {event.initReason?.trim()&&<p>init 원본 사유: <code>{event.initReason}</code></p>}
   {event.raw!=null&&<><h4>raw</h4><pre>{JSON.stringify(event.raw,null,2)}</pre></>}
   {event.initDetail!=null&&<><h4>init detail</h4><pre>{JSON.stringify(event.initDetail,null,2)}</pre></>}
  </div>
 </details>;
}
