import { useSyncExternalStore } from 'react';

// 주소창 경로 = 화면 (GPU-319). 라이브러리 없이 History API만 쓴다.
// nginx는 모르는 경로를 index.html로 돌려주므로(try_files) 새로고침 · 북마크도 된다.
export type Route =
  | { name: 'landing' }
  | { name: 'admin' }
  | { name: 'login' }
  | { name: 'register' }
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'run'; id: string }
  | { name: 'upload'; key: string };

export const PATHS = {
  home: '/',
  admin: '/admin',
  login: '/login',
  register: '/register',
  list: '/trainings',
  create: '/trainings/new',
  run: (id: string) => `/trainings/${encodeURIComponent(id)}`,
  upload: (key: string) => `/uploads/${encodeURIComponent(key)}`,
};

export function parseRoute(pathname: string): Route {
  if (pathname === PATHS.home) return { name: 'landing' };
  if (pathname.replace(/\/+$/, '') === PATHS.login) return { name: 'login' };
  if (pathname.replace(/\/+$/, '') === PATHS.admin) return { name: 'admin' };
  if (pathname.replace(/\/+$/, '') === PATHS.register) return { name: 'register' };
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'trainings' && parts[1] === 'new' && parts.length === 2) return { name: 'create' };
  if (parts[0] === 'trainings' && parts.length === 2) return { name: 'run', id: parts[1] };
  if (parts[0] === 'uploads' && parts.length === 2) return { name: 'upload', key: parts[1] };
  return { name: 'list' }; // "/trainings", 모르는 경로
}

const EVENT = 'devoops:navigate';

export function navigate(path: string, { replace = false } = {}) {
  if (path === window.location.pathname) return;
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState({ devoopsPreviousPath: window.location.pathname + window.location.search + window.location.hash }, '', path);
  window.dispatchEvent(new Event(EVENT));
}

// Only traverse app-created history; a direct/external entry falls back inside DevOops.
export function goBack(fallback = PATHS.list) {
  const previous: unknown = window.history.state?.devoopsPreviousPath;
  if (typeof previous === 'string' && previous.startsWith('/') && !previous.startsWith('//')
      && previous !== window.location.pathname + window.location.search + window.location.hash
      && window.history.length > 1) {
    window.history.back();
    return;
  }
  navigate(fallback, { replace: true });
}

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(EVENT, onChange);
  return () => { window.removeEventListener('popstate', onChange); window.removeEventListener(EVENT, onChange); };
}

export function usePathname() {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}



// Replace the login entry so browser Back cannot bounce between it and the source page.
export function returnFromLogin(operator: boolean) {
  const fallback = operator ? PATHS.admin : PATHS.list;
  const candidates: unknown[] = [window.history.state?.devoopsPreviousPath, document.referrer];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue;
    try {
      const url = new URL(candidate, window.location.origin);
      if (url.origin !== window.location.origin) continue;
      const route = parseRoute(url.pathname);
      if (route.name === 'login' || route.name === 'register'
          || (!operator && route.name === 'admin')
          || !(url.pathname === '/' || /^\/(trainings|uploads)(\/|$)/.test(url.pathname)
               || (operator && url.pathname.replace(/\/+$/, '') === PATHS.admin))) continue;
      navigate(url.pathname + url.search + url.hash, { replace: true });
      return;
    } catch { /* Ignore invalid/external referrers. */ }
  }
  navigate(fallback, { replace: true });
}
