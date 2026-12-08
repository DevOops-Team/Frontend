import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { navigate } from '../../shared/lib/router';
import './auth.css';

type Operator = { username: string; role: 'operator' };
async function session(): Promise<Operator | null> {
  const response = await fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  const user: Operator = await response.json();
  if (user.role !== 'operator' || !user.username) throw new Error('운영자 권한을 확인할 수 없습니다.');
  return user;
}

export function OperatorGate({ login = false, children }: { login?: boolean; children?: ReactNode }) {
  const [user, setUser] = useState<Operator | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => {
    let live = true;
    const check = () => session().then((value) => {
      if (!live) return;
      setUser(value); setError(''); setChecked(true);
      if (!value && !login) navigate('/login', { replace: true });
      if (value && login) navigate('/admin', { replace: true });
    }).catch((e: unknown) => { if (live) { setError(e instanceof Error ? e.message : '인증 확인 실패'); setUser(null); setChecked(true); } });
    void check();
    const timer = setInterval(() => { void check(); }, 30_000);
    return () => { live = false; clearInterval(timer); };
  }, [login]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      setPassword('');
      if (!response.ok) throw new Error(response.status === 401 ? '아이디 또는 비밀번호를 확인해 주세요. 반복 실패 시 5분 후 다시 시도해 주세요.' : '로그인할 수 없습니다. 서버 연결을 확인해 주세요.');
      const current = await session();
      if (!current) throw new Error('로그인 세션을 확인할 수 없습니다.');
      setUser(current); navigate('/admin', { replace: true });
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
  if (!checked) return <main className="operator-login"><p role="status">운영자 권한 확인 중…</p></main>;
  if (!login && user) return <><header className="operator-session"><span>{user.username} · 운영자</span><button onClick={() => { void logout(); }} disabled={busy}>로그아웃</button></header>{error && <p role="alert">{error}</p>}{children}</>;
  if (!login) return <main className="operator-login"><p role="alert">{error || '로그인이 필요합니다.'}</p><a href="/login">운영자 로그인</a></main>;
  return <main className="operator-login"><form onSubmit={(event) => { void submit(event); }} className="operator-login-card">
    <a href="/trainings" className="operator-brand">DevOops</a>
    <h1>로그인</h1><p>학습을 시작하거나 운영자 계정으로 접속하세요.</p>
    <a href="/trainings" className="general-user-entry">일반 사용자로 계속하기 →</a>
    <p className="operator-form-heading">운영자 로그인 · 장애·복구 관리</p>
    <label htmlFor="operator-username">아이디</label><input id="operator-username" autoComplete="username" required maxLength={64} value={username} onChange={(e) => setUsername(e.target.value)} disabled={busy} />
    <label htmlFor="operator-password">비밀번호</label><input id="operator-password" type="password" autoComplete="current-password" required maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
    {error && <p role="alert" className="operator-login-error">{error}</p>}
    <button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
    <a href="/trainings">학습 화면으로 돌아가기</a>
  </form></main>;
}
