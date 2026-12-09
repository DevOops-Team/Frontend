import { UserBadge } from '@/shared/ui/UserBadge';
import { PasswordInput } from './PasswordInput';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { goBack, navigate } from '../../shared/lib/router';
import { TopBar } from '@/shared/ui/TopBar';
import { useTheme } from '@/features/theme';
import './auth.css';

type Operator = { username: string; role: 'user' | 'operator' };
async function session(): Promise<Operator | null> {
  const response = await fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  const user: Operator = await response.json();
  if (!['user','operator'].includes(user.role) || !user.username) throw new Error('계정 권한을 확인할 수 없습니다.');
  return user;
}

export function OperatorGate({ login = false, workspace = false, children }: { login?: boolean; workspace?: boolean; children?: ReactNode }) {
  const { theme } = useTheme();
  const [user, setUser] = useState<Operator | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const usernameError = username.trim() ? '' : '아이디를 입력하세요.';
  const passwordError = Array.from(password).length >= 8 ? '' : '비밀번호 8자리 이상 입력하세요.';
  useEffect(() => {
    let live = true;
    const check = () => session().then((value) => {
      if (!live) return;
      setUser(value); setError(''); setChecked(true);
      if (!value && !login) navigate('/login', { replace: true });
      if (value && login) navigate(value.role === 'operator' ? '/admin' : '/trainings', { replace: true });
    }).catch((e: unknown) => { if (live) { setError(e instanceof Error ? e.message : '인증 확인 실패'); setUser(null); setChecked(true); } });
    void check();
    const timer = setInterval(() => { void check(); }, 30_000);
    return () => { live = false; clearInterval(timer); };
  }, [login]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSubmitted(true); setError('');
    if (usernameError || passwordError) return;
    setBusy(true);
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      setPassword('');
      if (!response.ok) throw new Error(response.status === 401 ? '아이디 또는 비밀번호를 확인해 주세요. 반복 실패 시 5분 후 다시 시도해 주세요.' : '로그인할 수 없습니다. 서버 연결을 확인해 주세요.');
      const current = await session();
      if (!current) throw new Error('로그인 세션을 확인할 수 없습니다.');
      setUser(current); navigate(current.role === 'operator' ? '/admin' : '/trainings', { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : '로그인 실패'); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      if (!response.ok) throw new Error('로그아웃하지 못했습니다. 다시 시도해 주세요.');
      setUser(null); navigate('/login', { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : '로그아웃 실패'); }
    finally { setBusy(false); }
  }
  const wrap = (content: ReactNode) => <div className={workspace ? "auth-workspace training-workspace" : "auth-workspace"} data-theme={theme}><TopBar showThemeToggle={false}>{user ? <><UserBadge username={user.username} busy={busy} onLogout={() => { void logout(); }} /></> : <></>}</TopBar><div className={workspace ? "training-workspace-content" : "auth-workspace-content"}>{content}</div></div>;
  if (!checked) return wrap( <main className="operator-login"><p role="status">계정 권한 확인 중…</p></main>);
  if (!login && user?.role === 'operator') return wrap(<>{error && <p role="alert">{error}</p>}{children}</>);
  if (!login && user?.role === 'user') return wrap(<main className="operator-login"><div className="operator-login-card"><h1>접근 권한이 없습니다</h1><p role="alert">운영자만 접근할 수 있는 페이지입니다.</p><button type="button" onClick={() => goBack()}>이전 화면으로 돌아가기</button></div></main>);
  if (!login) return wrap(<main className="operator-login"><p role="alert">{error || '로그인이 필요합니다.'}</p><a href="/login">운영자 로그인</a><button type="button" onClick={() => goBack()}>이전 화면으로 돌아가기</button></main>);
  return wrap(<main className="operator-login"><form noValidate onSubmit={(event) => { void submit(event); }} className="operator-login-card">
    
    <h1>로그인</h1><p>DevOops를 시작해 보세요.</p>{new URLSearchParams(window.location.search).get('registered') === '1' && <p className="auth-success" role="status">회원가입이 완료됐습니다. 로그인해 주세요.</p>}
    <label htmlFor="operator-username">아이디 <span className="auth-required" aria-hidden="true">*</span></label><input id="operator-username" aria-label="아이디" aria-invalid={submitted && !!usernameError} aria-describedby={submitted && usernameError ? 'operator-username-error' : undefined} placeholder="아이디를 적어주세요." autoComplete="username" required maxLength={64} value={username} onChange={(e) => setUsername(e.target.value)} disabled={busy} />
    {submitted && usernameError && <p id="operator-username-error" className="auth-field-error" role="alert">{usernameError}</p>}
    <label htmlFor="operator-password">비밀번호 <span className="auth-required" aria-hidden="true">*</span></label><PasswordInput id="operator-password" aria-label="비밀번호" aria-invalid={submitted && !!passwordError} aria-describedby={submitted && passwordError ? 'operator-password-error' : undefined} placeholder="비밀번호를 적어주세요." autoComplete="current-password" required maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
    {submitted && passwordError && <p id="operator-password-error" className="auth-field-error" role="alert">{passwordError}</p>}
    {error && <p role="alert" className="operator-login-error">{error}</p>}
    <button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
    <div className="auth-secondary-links"><a href="/register">회원가입</a><span className="auth-contact-placeholder">문의하기</span></div>
  </form></main>);
}
