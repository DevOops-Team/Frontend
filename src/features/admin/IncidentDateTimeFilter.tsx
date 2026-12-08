import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface Props { label: string; value: string; min?: string; max?: string; onChange: (value: string) => void }

function valid(value: string) {
 if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return false;
 const date = new Date(value + 'Z');
 return Number.isFinite(date.getTime()) && date.toISOString().slice(0, value.length) === value;
}
function today() { return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); }

export function IncidentDateTimeFilter({ label, value, min, max, onChange }: Props) {
 const id = useId();
 const [open, setOpen] = useState(false);
 const [draft, setDraft] = useState('');
 const [month, setMonth] = useState('');
 const [position, setPosition] = useState({ top: 0, left: 0 });
 const root = useRef<HTMLDivElement>(null);
 const trigger = useRef<HTMLButtonElement>(null);
 const popup = useRef<HTMLDivElement>(null);
 const selected = draft.slice(0, 10);
 const clock = draft.slice(11).split(':');
 const [year, monthNumber] = month.split('-').map(Number);
 const offset = month ? new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() : 0;
 const days = month ? new Date(Date.UTC(year, monthNumber, 0)).getUTCDate() : 0;
 const inRange = valid(draft) && (!min || !valid(min) || (draft.length === 16 ? draft + ':00' : draft) >= (min.length === 16 ? min + ':00' : min)) &&
  (!max || !valid(max) || draft.padEnd(19, ':00') <= (max.length === 16 ? max + ':00' : max));

 function locate() {
  const rect = root.current?.getBoundingClientRect();
  if (rect) setPosition({ left: Math.max(8, Math.min(rect.left, window.innerWidth - 328)), top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 440)) });
 }
 function close() { setOpen(false); trigger.current?.focus(); }
 function show() {
  if (open) { close(); return; }
  const initial = valid(value) ? value.length === 16 ? value + ':00' : value : today() + 'T00:00:00';
  setDraft(initial); setMonth(initial.slice(0, 7)); locate(); setOpen(true);
 }
 useEffect(() => {
  if (!open) return;
  popup.current?.focus();
  function outside(event: PointerEvent) {
   const node = event.target as Node;
   if (!root.current?.contains(node) && !popup.current?.contains(node)) setOpen(false);
  }
  document.addEventListener('pointerdown', outside);
  window.addEventListener('resize', locate);
  window.addEventListener('scroll', locate, true);
  return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', locate); window.removeEventListener('scroll', locate, true); };
 }, [open]);
 function moveMonth(delta: number) {
  const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  setMonth(next.toISOString().slice(0, 7));
 }
 function timePart(index: number, text: string) {
  const parts = [clock[0] || '00', clock[1] || '00', clock[2] || '00'];
  parts[index] = text;
  setDraft(selected + 'T' + parts.join(':'));
 }
 return <div className="admin-incident-time" ref={root}>
  <label htmlFor={id}>{label}</label>
  <div className="incident-date-control">
   <input id={id} type="text" placeholder="선택" autoComplete="off" value={value.replace('T', ' ')}
    onChange={event => onChange(event.target.value.replace(' ', 'T'))} />
   <button ref={trigger} type="button" className="incident-date-trigger" aria-label={label + ' 달력 열기'}
    aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id + '-calendar' : undefined} onClick={show}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/></svg>
   </button>
  </div>
  {open && createPortal(<div id={id + '-calendar'} ref={popup} role="dialog" tabIndex={-1} aria-label={label + ' 선택'}
   className="incident-date-popup" style={position} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
   <div className="incident-date-month">
    <button type="button" aria-label="이전 달" onClick={() => moveMonth(-1)}>‹</button>
    <strong aria-live="polite">{year}년 {monthNumber}월</strong>
    <button type="button" aria-label="다음 달" onClick={() => moveMonth(1)}>›</button>
   </div>
   <div className="incident-date-grid">
    {['일','월','화','수','목','금','토'].map(day => <span className="incident-date-weekday" key={day}>{day}</span>)}
    {Array.from({ length: offset }, (_, index) => <span key={'blank-' + index}/>)}
    {Array.from({ length: days }, (_, index) => {
     const day = month + '-' + String(index + 1).padStart(2, '0');
     const disabled = Boolean((min && valid(min) && day < min.slice(0, 10)) || (max && valid(max) && day > max.slice(0, 10)));
     return <button type="button" key={day} aria-label={day} aria-pressed={selected === day} data-today={day === today() || undefined}
      disabled={disabled} onClick={() => setDraft(day + 'T' + draft.slice(11))}>{index + 1}</button>;
    })}
   </div>
   <div className="incident-date-clock">
    {['시','분','초'].map((part, index) => <label key={part}>{part}<input type="number" min="0" max={index === 0 ? 23 : 59}
     value={clock[index] || ''} onChange={event => timePart(index, event.target.value)}
     onBlur={() => { if (clock[index] !== '') timePart(index, String(Number(clock[index])).padStart(2, '0')); }} /></label>)}
   </div>
   {!inRange && <p role="status">시각과 시작·종료 범위를 확인해 주세요.</p>}
   <div className="incident-date-footer">
    <button type="button" onClick={() => { onChange(''); close(); }}>초기화</button>
    <button type="button" onClick={close}>닫기</button>
    <button type="button" className="incident-date-apply" disabled={!inRange} onClick={() => { onChange(draft); close(); }}>적용</button>
   </div>
  </div>, document.body)}
 </div>;
}
