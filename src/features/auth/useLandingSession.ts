import { useCallback, useEffect, useRef, useState } from 'react';

type LandingAccount = { username: string; role: 'user' | 'operator' };

export function useLandingSession() {
  const [account, setAccount] = useState<LandingAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(false);
  const loggingOut = useRef(false);
  const request = useRef<AbortController | null>(null);

  const check = useCallback(async () => {
    if (!live.current || loggingOut.current) return;
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    try {
      const response = await fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store', signal: current.signal });
      const value: unknown = response.ok ? await response.json() : null;
      if (!live.current || current.signal.aborted || loggingOut.current) return;
      if (value && typeof value === 'object' && 'username' in value && typeof value.username === 'string' && value.username.trim() &&
          'role' in value && (value.role === 'user' || value.role === 'operator')) {
        setAccount({ username: value.username, role: value.role });
      } else {
        setAccount(null);
      }
    } catch {
      if (live.current && !current.signal.aborted && !loggingOut.current) setAccount(null);
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void Promise.resolve().then(check);
    const timer = window.setInterval(() => { void check(); }, 30_000);
    const focus = () => { void check(); };
    window.addEventListener('focus', focus);
    return () => {
      live.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', focus);
      request.current?.abort();
    };
  }, [check]);

  const logout = useCallback(async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    request.current?.abort();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('로그아웃하지 못했습니다. 다시 시도해 주세요.');
      if (live.current) setAccount(null);
    } catch (failure) {
      if (live.current) setError(failure instanceof Error ? failure.message : '로그아웃하지 못했습니다.');
    } finally {
      loggingOut.current = false;
      if (live.current) setBusy(false);
    }
  }, []);

  return { account, busy, error, logout };
}
