import type { IncidentEvent } from '../incidents/types';

export function IncidentRawDetails({event}:{event:IncidentEvent}) {
 if(event.rawStatus==='unavailable')return <p role="status">원본 오류 조회 준비 중입니다. 관리자 원본 조회 뷰와 연결 상태를 확인해 주세요.</p>;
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
