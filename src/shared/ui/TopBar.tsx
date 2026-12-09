import { useHeaderScroll } from './useHeaderScroll';
import type { ReactNode } from 'react';
import { useTheme } from '@/features/theme';
import { AccountMenu } from './AccountMenu';
import { BrandLogo } from './BrandLogo';
import './topBar.css';

export function TopBar({ children, showThemeToggle = false }: { children?: ReactNode; showThemeToggle?: boolean }) {
  const { theme, setTheme } = useTheme();
  const scrolled = useHeaderScroll();
  return <header className="site-topbar" data-theme={theme} data-scrolled={scrolled || undefined}>
    <BrandLogo mode={theme} />
    <nav aria-label="사용자 메뉴">
      {showThemeToggle && <button type="button" className="site-theme-toggle" aria-label={theme === 'dark' ? '화이트 모드로 전환' : '다크 모드로 전환'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button>}
      {children ?? <AccountMenu />}
    </nav>
  </header>;
}
