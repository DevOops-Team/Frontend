import type { OperationError } from './holdActionsApi';

export function OperationErrorDetails({error}: {error?: OperationError}) {
 if (!error) return <p role="status">이 과거 복구 기록에는 상세 예외가 저장되지 않았습니다. 기존 원본 사유와 당시 복구 컨트롤러 로그를 확인해 주세요.</p>;
 return <section aria-label="복구 처리 오류 상세">
  <h4>복구 처리 오류 상세</h4>
  <p>{error.message}</p>
  <dl>
   <dt>오류 발생 단계</dt><dd>{error.stageLabel} · <code>{error.stage}</code></dd>
   <dt>예외 종류</dt><dd><code>{error.exceptionType}</code></dd>
   {error.httpStatus && <><dt>HTTP 상태</dt><dd>{error.httpStatus}</dd></>}
   {error.serviceErrorCode && <><dt>서버 오류 코드</dt><dd><code>{error.serviceErrorCode}</code></dd></>}
   {error.failureLocation && <><dt>예외 발생 코드 위치</dt><dd><code>{error.failureLocation.file}:{error.failureLocation.line} · {error.failureLocation.function}</code></dd></>}
  </dl>
  {error.callPath?.length ? <details><summary>실패한 호출 경로</summary><ol>{error.callPath.map((f,i)=><li key={i}><code>{f.file}:{f.line} · {f.function}</code></li>)}</ol></details> : null}
 </section>;
}
