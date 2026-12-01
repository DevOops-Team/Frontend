import { useCallback, useEffect, useSyncExternalStore } from 'react';
export type Theme = 'light' | 'dark';

// 화면 모드: 저장값이 없으면 OS 설정(prefers-color-scheme)을 따르고, 사용자가 OS와 다른 쪽을 고를 때만 저장한다.
// OS와 같은 쪽으로 되돌리면 저장값을 지워 다시 OS를 따른다. 저장한 뒤 OS가 같은 쪽으로 바뀌어도 저장값은 지우지 않는다.
// index.html의 인라인 스크립트가 첫 그림 전에 같은 키로 <meta name="color-scheme">을 맞춘다.
export const THEME_KEY = 'devoops-google-theme';
const QUERY = '(prefers-color-scheme: dark)';

function readOverride(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch { return null; /* Private browsing may disable storage. */ }
}

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches ? 'dark' : 'light';
}

// 같은 탭의 저장 변경은 storage 이벤트가 오지 않으므로 직접 알린다.
const localListeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;
  mql?.addEventListener('change', onChange);
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) onChange(); };
  window.addEventListener('storage', onStorage);
  localListeners.add(onChange);
  return () => {
    mql?.removeEventListener('change', onChange);
    window.removeEventListener('storage', onStorage);
    localListeners.delete(onChange);
  };
}

// 스토리지를 못 쓰는 환경에서도 이번 탭에서는 고른 모드가 적용되게 메모리 값을 둔다.
let memoryOverride: Theme | null | undefined;
const currentOverride = () => (memoryOverride !== undefined ? memoryOverride : readOverride());
const snapshot = () => currentOverride() ?? systemTheme();

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light' as Theme);

  useEffect(() => {
    const override = currentOverride();
    document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.setAttribute('content', override ?? 'light dark');
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    const override = next === systemTheme() ? null : next;
    try {
      if (override) localStorage.setItem(THEME_KEY, override);
      else localStorage.removeItem(THEME_KEY);
      memoryOverride = undefined;
    } catch { memoryOverride = override; /* The toggle still works without persistence. */ }
    localListeners.forEach((fn) => fn());
  }, []);

  return { theme, setTheme };
}
