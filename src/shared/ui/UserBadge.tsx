import './userBadge.css';

export function UserBadge({ username }: { username: string }) {
  return <span className="site-user-badge" tabIndex={0} role="img" aria-label={username + ' 사용자'}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
    </svg>
    <span className="site-user-tooltip" aria-hidden="true">{username}</span>
  </span>;
}
