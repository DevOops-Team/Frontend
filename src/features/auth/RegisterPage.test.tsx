import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RegisterPage } from './RegisterPage';

afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

async function fill(password = 'eight123', confirmation = password) {
  await userEvent.type(screen.getByLabelText('아이디'), 'learner');
  await userEvent.type(screen.getByLabelText('비밀번호', { exact: true }), password);
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), confirmation);
}

it('비밀번호 재입력이 다르면 가입 요청을 보내지 않는다', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  render(<RegisterPage />);
  await fill('eight123', 'different123');
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('비밀번호가 일치하지 않습니다');
  expect(request).not.toHaveBeenCalled();
});

it('8자 미만의 비밀번호는 클라이언트에서도 차단한다', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  render(<RegisterPage />);
  await fill('short');
  fireEvent.submit(screen.getByRole('button', { name: '회원가입' }).closest('form')!);
  expect(await screen.findByRole('alert')).toHaveTextContent('8자리 이상');
  expect(request).not.toHaveBeenCalled();
});

it('일반 계정을 생성한 뒤 비밀번호를 비우고 완료 안내가 있는 로그인 주소로 이동한다', async () => {
  window.history.replaceState(null, '', '/register');
  const request = vi.fn(async () => Response.json({ username: 'learner', role: 'user' }, { status: 201 }));
  vi.stubGlobal('fetch', request);
  render(<RegisterPage />);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(window.location.search).toBe('?registered=1');
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/auth/register');
  expect(init.credentials).toBe('same-origin');
  expect(JSON.parse(init.body as string)).toEqual({ username: 'learner', password: 'eight123', password_confirmation: 'eight123' });
  expect(screen.getByLabelText('비밀번호', { exact: true })).toHaveValue('');
  expect(screen.getByLabelText('비밀번호 확인')).toHaveValue('');
});

it.each([
  [409, '이미 사용 중인 아이디'], [429, '잠시 후 다시'], [503, '회원가입할 수 없습니다'],
])('가입 오류 %s는 폼에 표시하고 로그인으로 이동하지 않는다', async (status, message) => {
  window.history.replaceState(null, '', '/register');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: status as number })));
  render(<RegisterPage />);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(message as string);
  expect(window.location.pathname).toBe('/register');
  expect(screen.getByRole('button', { name: '회원가입' })).toBeEnabled();
});

it('네트워크 오류 시 가입 폼에서 다시 시도할 수 있다', async () => {
  window.history.replaceState(null, '', '/register');
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('연결을 확인해 주세요.'); }));
  render(<RegisterPage />);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('연결을 확인해 주세요');
  expect(screen.getByRole('button', { name: '회원가입' })).toBeEnabled();
  expect(window.location.pathname).toBe('/register');
});

it('일반 사용자 생성 응답이 아니면 가입 성공으로 처리하지 않는다', async () => {
  window.history.replaceState(null, '', '/register');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ username: 'learner', role: 'operator' }, { status: 201 })));
  render(<RegisterPage />);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('결과를 확인할 수 없습니다');
  expect(window.location.pathname).toBe('/register');
});

it('가입 도중 페이지를 떠난 뒤 늦은 응답이 로그인 화면으로 이동시키지 않는다', async () => {
  window.history.replaceState(null, '', '/register');
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
  const view = render(<RegisterPage />);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  view.unmount();
  window.history.replaceState(null, '', '/');
  await act(async () => { finish(Response.json({ username: 'learner', role: 'user' }, { status: 201 })); });
  expect(window.location.pathname).toBe('/');
});

it('빈 필수 항목은 브라우저 팝업 대신 각 입력란 아래에서 안내한다', async () => {
  const request = vi.fn(); vi.stubGlobal('fetch', request);
  render(<RegisterPage />);
  await userEvent.click(screen.getByRole('button', { name: '회원가입' }));
  expect(screen.getByText('아이디를 입력하세요.')).toBeVisible();
  expect(screen.getByText('비밀번호 8자리 이상 입력하세요.')).toBeVisible();
  expect(screen.getByText('비밀번호 확인을 적어주세요.')).toBeVisible();
  expect(screen.getByLabelText('아이디')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: '회원가입' }).closest('form')).toHaveAttribute('novalidate');
  expect(request).not.toHaveBeenCalled();
  await fill();
  expect(screen.queryByText('아이디를 입력하세요.')).not.toBeInTheDocument();
});
