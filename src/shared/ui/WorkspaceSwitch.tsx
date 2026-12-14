import { useLandingSession } from '@/features/auth/useLandingSession';
import { navigate, PATHS } from '@/shared/lib/router';

export function WorkspaceSwitch({to}:{to:'admin'|'training'}) {
 const {account}=useLandingSession();
 // Root and subordinate administrators both use the server's operator role.
 if(account?.role!=='operator')return null;
 return <button type="button" className="workspace-switch-button" onClick={()=>navigate(to==='admin'?PATHS.admin:PATHS.list)}>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/></svg>
  <span>{to==='admin'?'관리자 페이지로 가기':'사용자 페이지로 가기'}</span>
 </button>;
}
