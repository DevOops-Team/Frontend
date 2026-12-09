import { useSyncExternalStore } from 'react';

function subscribe(changed: () => void) {
  window.addEventListener('scroll', changed, true);
  window.addEventListener('resize', changed);
  window.addEventListener('popstate', changed);
  return () => {
    window.removeEventListener('scroll', changed, true);
    window.removeEventListener('resize', changed);
    window.removeEventListener('popstate', changed);
  };
}
function snapshot() {
  if (typeof document === 'undefined') return false;
  if ((document.scrollingElement?.scrollTop ?? 0) > 8) return true;
  return Array.from(document.querySelectorAll<HTMLElement>('.training-workspace .astryx-layout-content,.training-workspace-content,.auth-workspace-content')).some(element => element.scrollTop > 8);
}
export function useHeaderScroll() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
