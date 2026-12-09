import { PasswordInput } from './PasswordInput';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TopBar } from '@/shared/ui/TopBar';
import { useTheme } from '@/features/theme';
import { navigate } from '@/shared/lib/router';
import './auth.css';

export function RegisterPage() {
  const { theme } = useTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const fieldErrors = {
    username: !username.trim() ? '아이디를 입력하세요.' : !/^[A-Za-z0-9_.@-]{1,64}$/.test(username.trim()) ? '아이디는 영문·숫자·._@-를 사용해 64자 이내로 적어주세요.' : '',
    password: !password ? '비밀번호 8자리 이상 입력하세요.' : Array.from(password).length < 8 ? '비밀번호 8자리 이상 입력하세요.' : new TextEncoder().encode(password).length > 72 ? '비밀번호가 너무 깁니다. 조금 짧게 적어주세요.' : '',
    confirmation: !confirmation ? '비밀번호 확인을 적어주세요.' : password !== confirmation ? '비밀번호가 일치하지 않습니다.' : '',
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSubmitted(true);
    if (Object.values(fieldErrors).some(Boolean)) return;
    const name = username.trim();
    const current = new AbortController();
    request.current = current;
    setBusy(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: current.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: name, password, password_confirmation: confirmation }),
      });
      const value: unknown = await response.json().catch(() => null);
      if (current.signal.aborted) return;
      if (response.status !== 201) {
        throw new Error(response.status === 409 ? '이미 사용 중인 아이디입니다.' :
          response.status === 400 ? '아이디와 비밀번호, 재입력 값을 확인해 주세요.' :
          response.status === 429 ? '잠시 후 다시 시도해 주세요.' : '회원가입할 수 없습니다. 잠시 후 다시 시도해 주세요.');
      }
      if (!value || typeof value !== 'object' || !('username' in value) || value.username !== name || !('role' in value) || value.role !== 'user') {
        throw new Error('회원가입 결과를 확인할 수 없습니다. 다시 로그인해 주세요.');
      }
      setPassword('');
      setConfirmation('');
      navigate('/login?registered=1', { replace: true });
    } catch (failure) {
      if (!current.signal.aborted) setError(failure instanceof Error ? failure.message : '회원가입하지 못했습니다.');
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  }

  return <div className="auth-workspace" data-theme={theme}>
    <TopBar showThemeToggle={false}><></></TopBar>
    <div className="auth-workspace-content"><main className="operator-login">
      <form className="operator-login-card" noValidate onSubmit={event => { void submit(event); }}>
        <h1>회원가입</h1><p>DevOops와 함께 시작해 보세요.</p>
        <label htmlFor="register-username">아이디 <span className="auth-required" aria-hidden="true">*</span></label><input id="register-username" placeholder="아이디를 입력하세요." aria-label="아이디" aria-invalid={submitted && !!fieldErrors.username} aria-describedby={submitted && fieldErrors.username ? 'register-username-error' : undefined} autoComplete="username" required maxLength={64} pattern="[A-Za-z0-9_.@-]+" value={username} onChange={event => setUsername(event.target.value)} disabled={busy} />
        {submitted && fieldErrors.username && <p id="register-username-error" className="auth-field-error" role="alert">{fieldErrors.username}</p>}
        <label htmlFor="register-password">비밀번호 <span className="auth-required" aria-hidden="true">*</span></label><PasswordInput id="register-password" aria-label="비밀번호" aria-invalid={submitted && !!fieldErrors.password} aria-describedby={submitted && fieldErrors.password ? 'register-password-error' : undefined} autoComplete="new-password" required minLength={8} maxLength={72} placeholder="비밀번호 8자리 이상 입력하세요." value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
        {submitted && fieldErrors.password && <p id="register-password-error" className="auth-field-error" role="alert">{fieldErrors.password}</p>}
        <label htmlFor="register-confirmation">비밀번호 확인 <span className="auth-required" aria-hidden="true">*</span></label><PasswordInput id="register-confirmation" placeholder="비밀번호를 다시 적어주세요." aria-label="비밀번호 확인" aria-invalid={submitted && !!fieldErrors.confirmation} aria-describedby={submitted && fieldErrors.confirmation ? 'register-confirmation-error' : undefined} autoComplete="new-password" required minLength={8} maxLength={72} value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} />
        {submitted && fieldErrors.confirmation && <p id="register-confirmation-error" className="auth-field-error" role="alert">{fieldErrors.confirmation}</p>}
        {error && <p className="operator-login-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? '가입 중…' : '회원가입'}</button>
        <div className="auth-secondary-links"><a href="/login">로그인</a><span className="auth-contact-placeholder">문의하기</span></div>
      </form>
    </main></div>
  </div>;
}
