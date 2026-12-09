import { useState, type InputHTMLAttributes } from 'react';

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  const label = props['aria-label'] || '비밀번호';
  return <div className="auth-password-field">
    <input {...props} type={visible ? 'text' : 'password'} />
    <button className="auth-password-toggle" type="button" disabled={props.disabled}
      aria-label={label + (visible ? ' 숨기기' : ' 보기')} aria-pressed={visible}
      aria-controls={props.id} onClick={() => setVisible(value => !value)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {visible && <path d="m3 3 18 18" />}
      </svg>
    </button>
  </div>;
}
