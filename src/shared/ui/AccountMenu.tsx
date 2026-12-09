import { UserBadge } from '@/shared/ui/UserBadge';
import { useEffect, useState } from 'react';
import { navigate } from '@/shared/lib/router';
type Account = { username: string; role: 'user' | 'operator' };
export function AccountMenu() {
 const [account,setAccount]=useState<Account|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();
  void fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store',signal:abort.signal}).then(async response=>{
   if(!response.ok)return;
   const value=await response.json() as Account;
   if(!abort.signal.aborted && value.username && ['user','operator'].includes(value.role))setAccount(value);
  }).catch(()=>{});
  return ()=>abort.abort();
 },[]);
 async function logout(){
  setBusy(true);setError('');
  try {
   const response=await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'});
   if(!response.ok)throw new Error('로그아웃하지 못했습니다.');
   setAccount(null);navigate('/login',{replace:true});
  } catch(e){setError(e instanceof Error?e.message:'로그아웃 실패');}finally{setBusy(false);}
 }
 if(!account)return <a className="site-login-link" href="/login">로그인</a>;
 return <><UserBadge username={account.username} />{account.role==='operator' && <a className="site-login-link" href="/admin">운영자 관리</a>}<button className="site-logout-button" disabled={busy} onClick={()=>{void logout();}}>로그아웃</button>{error && <span role="alert">{error}</span>}</>;
}
