import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLandingSession } from '@/features/auth/useLandingSession';
import { navigate, PATHS, usePathname } from '@/shared/lib/router';
import './service-status.css';

type ServiceStatus = {
  state: 'available' | 'vpn_recovering';
  blocked: boolean;
  projectionFresh: boolean;
  message: string;
};

function parseStatus(value: unknown): ServiceStatus {
  if (!value || typeof value !== 'object') throw new Error('invalid status');
  const status = value as Partial<ServiceStatus>;
  if (!['available', 'vpn_recovering'].includes(status.state ?? '') || typeof status.blocked !== 'boolean'
      || typeof status.projectionFresh !== 'boolean' || typeof status.message !== 'string' || !status.message.trim()
      || (status.state === 'available') === status.blocked) throw new Error('invalid status');
  return status as ServiceStatus;
}

function ProtectedScreen({ children }: { children: ReactNode }) {
  const { account } = useLandingSession();
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const live = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const check = useCallback(async () => {
    if (!live.current) return;
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setLoading(true);
    try {
      const response = await fetch('/api/service-status', { cache: 'no-store', credentials: 'same-origin', signal: abort.signal });
      if (!response.ok) throw new Error('unavailable');
      const next = parseStatus(await response.json());
      if (live.current && !abort.signal.aborted) { setStatus(next); setError(false); }
    } catch {
      if (live.current && !abort.signal.aborted) setError(true);
    } finally {
      if (live.current && !abort.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    live.current = true;
    void Promise.resolve().then(check);
    const timer = window.setInterval(() => { void check(); }, 5000);
    const onFocus = () => { void check(); };
    window.addEventListener('focus', onFocus);
    return () => { live.current = false; request.current?.abort(); window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [check]);
  // Authentication is server-validated; the username 'admin' grants no bypass.
  const blocked = account?.role !== 'operator' && (error || status === null || status.blocked);
  useEffect(() => {
    const element = dialog.current;
    if (blocked && element && !element.open) element.showModal();
    if (!blocked && element?.open) element.close();
  }, [blocked]);
  const message = status?.blocked ? status.message : error
    ? '서비스 상태를 확인하지 못했습니다. 상태가 확인될 때까지 잠시 기다려 주세요.'
    : '서비스 상태를 확인하고 있습니다.';
  return <>
    <div className="service-gate-content" inert={blocked || undefined} aria-hidden={blocked || undefined}>{children}</div>
    <dialog ref={dialog} className="vpn-service-dialog" role="alertdialog" aria-modal="true"
      aria-labelledby="vpn-service-title" aria-describedby="vpn-service-message"
      onCancel={(event) => event.preventDefault()}
      onKeyDownCapture={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); } }}
      onClose={() => { if (blocked && dialog.current && !dialog.current.open) dialog.current.showModal(); }}>
      <section className="vpn-service-toast" aria-label="서비스 상태 안내">
        <span className="vpn-service-indicator" aria-hidden="true" />
        <h2 id="vpn-service-title">{status?.blocked ? '학습 서비스 복구 중' : '서비스 상태 확인'}</h2>
        <p id="vpn-service-message" role="status">{message}</p>
        {status?.blocked && (error || !status.projectionFresh) && <p className="vpn-service-note">상태 갱신이 지연되고 있어 차단을 유지합니다.</p>}
        <p className="vpn-service-note">메인 페이지는 이용할 수 있습니다. 복구가 확인되면 이 화면은 자동으로 열립니다.</p>
        <div className="vpn-service-actions">
          <button type="button" onClick={() => navigate(PATHS.home)}>메인으로</button>
          <button type="button" disabled={loading} onClick={() => { void check(); }}>{loading ? '확인 중…' : '상태 다시 확인'}</button>
          <button type="button" onClick={() => navigate(PATHS.login)}>관리자 로그인</button>
        </div>
      </section>
    </dialog>
  </>;
}

export function ServiceAvailabilityGate({ children }: { children: ReactNode }) {
  const path = usePathname().replace(/\/+$/, '') || '/';
  // Keep the public landing page and administrator recovery entry usable.
  if ([PATHS.home, PATHS.admin, PATHS.login].includes(path)) return <>{children}</>;
  return <ProtectedScreen>{children}</ProtectedScreen>;
}
