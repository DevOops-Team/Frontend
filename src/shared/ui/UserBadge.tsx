import { useEffect, useId, useRef, useState } from 'react';
import './userBadge.css';

export function UserBadge({ username, onLogout, busy = false }: { username: string; onLogout: () => void; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    action.current?.focus();
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <span className="site-user-menu" ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
      else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) { event.preventDefault(); if (open) action.current?.focus(); else setOpen(true); }
    }}>
    <button type="button" className="site-user-trigger" ref={trigger} aria-label={username + ' 프로필'} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(value => !value)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg>
    </button>
    {open && <div className="site-user-dropdown" id={menuId} role="menu" aria-label="계정 메뉴">
      <div className="site-user-identity"><small>로그인 계정</small><strong>{username}</strong></div>
      <button type="button" role="menuitem" ref={action} disabled={busy} onClick={() => { if (!busy) onLogout(); }}>{busy ? '로그아웃 중…' : '로그아웃'}</button>
    </div>}
  </span>;
}
