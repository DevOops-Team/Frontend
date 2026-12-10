import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
  expect(screen.queryByLabelText('비밀번호')).not.toBeInTheDocument();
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
  await userEvent.click(screen.getByRole('button', { name: 'admin 프로필' }));
  await userEvent.click(screen.getByRole('menuitem', { name: '로그아웃' }));
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
});

it('regular user login redirects to trainings using the server session role', async () => {
 let authenticated=false;
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(url.endsWith('/login'))authenticated=true;
   return new Response(JSON.stringify({username:'learner',role:'user'}),{status:authenticated?200:401});
 }));
 render(<OperatorGate login />);
 await userEvent.type(await screen.findByLabelText('아이디'),'learner');
 await userEvent.type(screen.getByLabelText('비밀번호'),'test-password');
 await userEvent.click(screen.getByRole('button',{name:'로그인'}));
 await waitFor(()=>expect(window.location.pathname).toBe('/trainings'));
});
it('regular sessions and unknown roles never mount admin content', async () => {
 window.history.replaceState(null,'','/admin');
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({username:'learner',role:'user'})));
 const view=render(<OperatorGate><p>private admin content</p></OperatorGate>);
 expect(screen.queryByText('접근 권한이 없습니다')).not.toBeInTheDocument();
 await waitFor(()=>expect(window.location.pathname).toBe('/trainings'));
 expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
 view.unmount();
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({username:'learner',role:'root'})));
 render(<OperatorGate><p>private admin content</p></OperatorGate>);
 expect(await screen.findByRole('alert')).toHaveTextContent('계정 권한');
 expect(screen.queryByText('private admin content')).not.toBeInTheDocument();
});

it('로그인 페이지는 중복 상단 로그인 없이 회원가입·문의하기를 표시한다', async () => {
  window.history.replaceState(null, '', '/login');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
  render(<OperatorGate login />);
  await screen.findByRole('button', { name: '로그인' });
  expect(within(screen.getByRole('banner')).queryByRole('link', { name: '로그인' })).not.toBeInTheDocument();
  expect(screen.getByText('DevOops를 시작해 보세요.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/register');
  expect(screen.getByText('문의하기')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '학습 화면으로 돌아가기' })).not.toBeInTheDocument();
});
it('가입 완료 안내를 로그인 폼 위에 표시한다', async () => {
  window.history.replaceState(null, '', '/login?registered=1');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
  render(<OperatorGate login />);
  expect(await screen.findByText('회원가입이 완료됐습니다. 로그인해 주세요.')).toBeInTheDocument();
});

it('already logged-in users return to the previous screen from login', async () => {
 window.history.replaceState({devoopsPreviousPath:'/trainings/job-42?tab=logs#latest'}, '', '/login');
 vi.stubGlobal('fetch', vi.fn(async()=>Response.json({username:'learner',role:'user'})));
 render(<OperatorGate login />);
 await waitFor(()=>expect(window.location.pathname).toBe('/trainings/job-42'));
 expect(window.location.search).toBe('?tab=logs');
 expect(window.location.hash).toBe('#latest');
 expect(screen.queryByRole('button',{name:'로그인'})).not.toBeInTheDocument();
});
