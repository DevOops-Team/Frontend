import { useTheme } from '@/features/theme';
import './themeToggle.css';
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return <div className="sidebar-theme-container"><div className="sidebar-theme-toggle" role="group" aria-label="화면 모드">
    <button type="button" aria-label="화이트 모드" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg><span className="theme-mode-label">화이트 모드</span>
    </button>
    <button type="button" aria-label="다크 모드" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z"/></svg><span className="theme-mode-label">다크 모드</span>
    </button>
  </div></div>;
}
