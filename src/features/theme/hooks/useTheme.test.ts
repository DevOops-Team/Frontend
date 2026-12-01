import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { THEME_KEY, useTheme } from './useTheme';

// 시스템 다크 모드를 흉내 내는 matchMedia. change()로 OS 설정이 바뀐 것처럼 만든다.
function systemScheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const mql = {
    get matches() { return dark; },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return { change(next: boolean) { dark = next; listeners.forEach((fn) => fn()); } };
}

const meta = () => document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
});
afterEach(() => vi.unstubAllGlobals());

describe('useTheme', () => {
  it('follows the system scheme when nothing is stored', () => {
    const os = systemScheme(true);
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
    expect(meta()?.content).toBe('light dark');

    act(() => os.change(false));
    expect(result.current.theme).toBe('light');
  });

  it('stores only an override that differs from the system scheme', () => {
    systemScheme(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setTheme('dark'));
    expect(result.current.theme).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(meta()?.content).toBe('dark');

    // 시스템과 같은 쪽으로 되돌리면 저장값을 지워 다시 시스템을 따른다.
    act(() => result.current.setTheme('light'));
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(meta()?.content).toBe('light dark');
  });

  it('keeps a stored override when the system later changes to match it', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    const os = systemScheme(false);
    const { result } = renderHook(() => useTheme());
    act(() => os.change(true));
    act(() => os.change(false));
    expect(result.current.theme).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  it('syncs an override changed in another tab', () => {
    systemScheme(false);
    const { result } = renderHook(() => useTheme());
    act(() => {
      localStorage.setItem(THEME_KEY, 'dark');
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY, newValue: 'dark' }));
    });
    expect(result.current.theme).toBe('dark');
  });

  it('defaults to light without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('light');
  });
});
