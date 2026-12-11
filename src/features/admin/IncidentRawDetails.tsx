import type { IncidentEvent } from '../incidents/types';

export function IncidentRawDetails({event}:{event:IncidentEvent}) {
 if (['operation_error', 'api_attempts_exhausted'].includes((event.reason || '').toLowerCase())) return null;
 if(event.rawStatus==='unavailable')return null;
 if(event.raw===undefined && event.initDetail===undefined && !event.initReason)return null;
 return <details className="admin-hold-raw"><summary>원본 raw · init 오류 상세</summary>
  <div className="admin-hold-raw-content">
   {event.rawSourceEventId&&<p>원본 사건 ID: <code>{event.rawSourceEventId}</code></p>}
   {event.initReason&&<p>init 원본 사유: <code>{event.initReason}</code></p>}
   {event.raw!==undefined&&<><h4>raw</h4><pre>{JSON.stringify(event.raw,null,2)}</pre></>}
   {event.initDetail!==undefined&&<><h4>init detail</h4><pre>{JSON.stringify(event.initDetail,null,2)}</pre></>}
  </div>
 </details>;
}
