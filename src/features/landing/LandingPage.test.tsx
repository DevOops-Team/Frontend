import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LandingPage } from './LandingPage';

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 }))); });
afterEach(() => { vi.unstubAllGlobals(); });

it('기술 스택은 장식 로고와 반복 항목을 중복 안내하지 않고 세 행으로 표시한다', () => {
  render(<LandingPage />);
  const stacks = screen.getByRole('region', { name: '프로젝트 기술 스택' });
  expect(within(stacks).getAllByRole('list')).toHaveLength(3);
  expect(within(stacks).getAllByRole('listitem').filter(item => item.textContent === 'Kubernetes')).toHaveLength(1);
});

it('세션 확인 전과 로그아웃 상태에서는 콘솔을 숨기고 두 학습 버튼을 로그인으로 연결한다', async () => {
  const request = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', request);
  render(<LandingPage />);
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
  for (const link of screen.getAllByRole('link', { name: /^학습 시작하기/ })) expect(link).toHaveAttribute('href', '/login');
  await waitFor(() => expect(request).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: '로그아웃' })).not.toBeInTheDocument();
});

it.each(['user', 'operator'] as const)('%s 세션이면 콘솔과 로그아웃을 표시하고 학습 화면으로 연결한다', async role => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ username: 'member', role })));
  render(<LandingPage />);
  const consoleLink = await screen.findByRole('link', { name: /콘솔 열기/ });
  expect(consoleLink).toHaveAttribute('href', role === 'operator' ? '/admin' : '/trainings');
  expect(screen.getByRole('button', { name: 'member 프로필' })).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: '로그아웃' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '로그인' })).not.toBeInTheDocument();
  for (const link of screen.getAllByRole('link', { name: /^학습 시작하기/ })) expect(link).toHaveAttribute('href', '/trainings/new');
});

it('로그아웃을 서버에 요청하고 성공한 뒤 콘솔을 숨긴다', async () => {
  const request = vi.fn(async (url: string) => url.endsWith('/logout') ? new Response(null, { status: 204 }) : Response.json({ username: 'member', role: 'user' }));
  vi.stubGlobal('fetch', request);
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'member 프로필' }));
  await userEvent.click(screen.getByRole('menuitem', { name: '로그아웃' }));
  await screen.findByRole('link', { name: '로그인' });
  expect(request).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST', credentials: 'same-origin' }));
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
  for (const link of screen.getAllByRole('link', { name: /^학습 시작하기/ })) expect(link).toHaveAttribute('href', '/login');
});

it('로그아웃 실패 시 로그인 상태를 유지하고 재시도 오류를 표시한다', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/logout') ? new Response(null, { status: 503 }) : Response.json({ username: 'member', role: 'user' })));
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'member 프로필' }));
  await userEvent.click(screen.getByRole('menuitem', { name: '로그아웃' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('로그아웃하지 못했습니다');
  expect(screen.getByRole('link', { name: /콘솔 열기/ })).toBeInTheDocument();
});

it('알 수 없는 역할이나 세션 오류로는 콘솔을 표시하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ username: 'member', role: 'root' })));
  const view = render(<LandingPage />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
  view.unmount();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  render(<LandingPage />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
});

it('로그아웃 전에 시작한 늦은 세션 응답으로 콘솔이 다시 나타나지 않는다', async () => {
  let checks = 0;
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/logout')) return new Response(null, { status: 204 });
    checks += 1;
    if (checks === 1) return Response.json({ username: 'member', role: 'user' });
    return new Promise<Response>(resolve => { finish = resolve; });
  }));
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'member 프로필' }));
  act(() => { window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(checks).toBe(2));
  await userEvent.click(screen.getByRole('menuitem', { name: '로그아웃' }));
  await screen.findByRole('link', { name: '로그인' });
  await act(async () => { finish(Response.json({ username: 'member', role: 'user' })); });
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
});
