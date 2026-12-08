import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OperatorGate } from './OperatorGate';

afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
it('does not mount admin children before authenticated session confirmation', async () => {
  window.history.replaceState(null, '', '/admin');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
  render(<OperatorGate><p>private admin content</p></OperatorGate>);
  expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
});
it('logs in through Backend and navigates to admin without saving a token in browser storage', async () => {
  window.history.replaceState(null, '', '/login');
  let authenticated = false;
  const requests: RequestInit[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/login')) { requests.push(init!); authenticated = true; }
    return new Response(JSON.stringify(authenticated ? { username: 'admin', role: 'operator' } : {}), { status: authenticated ? 200 : 401 });
  }));
  render(<OperatorGate login />);
  await userEvent.type(await screen.findByLabelText('아이디'), 'admin');
  await userEvent.type(screen.getByLabelText('비밀번호'), 'test-password');
  await userEvent.click(screen.getByRole('button', { name: '로그인' }));
  await waitFor(() => expect(window.location.pathname).toBe('/admin'));
  expect(JSON.parse(requests[0].body as string)).toEqual({ username: 'admin', password: 'test-password' });
  expect(requests[0].credentials).toBe('same-origin');
  expect(screen.getByLabelText('비밀번호')).toHaveValue('');
});
it('renders an error and keeps admin hidden when the session store fails', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
  render(<OperatorGate><p>private admin content</p></OperatorGate>);
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인 서버');
  expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
});
it('logs out and removes admin content after successful revocation', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url.endsWith('/logout') ? null : JSON.stringify({ username: 'admin', role: 'operator' }), { status: url.endsWith('/logout') ? 204 : 200 })));
  render(<OperatorGate><p>private admin content</p></OperatorGate>);
  await screen.findByText('private admin content');
  await userEvent.click(screen.getByRole('button', { name: '로그아웃' }));
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
});

it('일반 사용자는 인증 요청을 보내지 않고 학습 화면으로 진입할 수 있다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(url, { status: 401 }));
  vi.stubGlobal('fetch', fetchMock);
  render(<OperatorGate login />);
  const entry = await screen.findByRole('link', { name: /일반 사용자로 계속하기/ });
  expect(entry).toHaveAttribute('href', '/trainings');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/session');
});
