import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { UserManagementPage, type ManagedAccount } from './UserManagementPage';

const accounts: ManagedAccount[] = [
  { username: 'admin', role: 'operator', permission: 'all', isRoot: true, disabled: false, version: 2 },
  { username: 'admin_songyi', role: 'operator', permission: 'read', isRoot: false, disabled: false, version: 1 },
  { username: 'learner', role: 'user', permission: 'read', isRoot: false, disabled: false, version: 1 },
];
const page = { items: accounts, nextCursor: '', canManage: true, viewer: { username: 'admin', role: 'operator', permission: 'all', isRoot: true } };
afterEach(() => vi.unstubAllGlobals());

it('loads regular users and operators and allows only root to change a subordinate version', async () => {
  const sent: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      expect(path).toBe('/api/admin/users/admin_songyi');
      const body = JSON.parse(String(init.body)); sent.push(body);
      return Response.json({ ...accounts[1], ...body, version: 2 });
    }
    expect(init?.cache).toBe('no-store'); return Response.json(page);
  }));
  render(<UserManagementPage />);
  await screen.findByText('admin_songyi');
  expect(screen.getByText('learner')).toBeInTheDocument();
  const operators=screen.getByRole('region',{name:'운영자 관리'});
  const users=screen.getByRole('region',{name:'사용자 관리'});
  expect(within(operators).getByText('admin_songyi')).toBeInTheDocument();
  expect(within(operators).queryByText('learner')).not.toBeInTheDocument();
  expect(within(users).getByText('learner')).toBeInTheDocument();
  expect(within(users).queryByText('admin_songyi')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'admin 역할' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'admin_songyi 권한' }), 'write');
  const row = screen.getByText('admin_songyi').closest('tr')!;
  await userEvent.click(within(row).getByRole('button', { name: '권한 저장' }));
  expect(sent).toEqual([{ version: 1, role: 'operator', permission: 'write', disabled: false }]);
  expect(await screen.findByText(/기존 로그인 세션은 종료/)).toBeInTheDocument();
});
it('does not let an all-permission subordinate manage other accounts', async () => {
  const fetchMock = vi.fn(async () => Response.json({ ...page, canManage: false, viewer: { username: 'admin_songyi', role: 'operator', permission: 'all', isRoot: false } }));
  vi.stubGlobal('fetch', fetchMock); render(<UserManagementPage />);
  await screen.findByText('learner');
  expect(screen.queryByRole('button', { name: '+ 계정 추가' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'admin_songyi 권한' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '권한 저장' })).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('creates an operator through the server without a root flag or exposing the password in the result', async () => {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)); sent.push(body);
      return Response.json({ username: body.username, role: body.role, permission: body.permission, isRoot: false, disabled: false, version: 1 }, { status: 201 });
    }
    return Response.json(page);
  }));
  render(<UserManagementPage />);
  const operators = await screen.findByRole('region', { name: '운영자 관리' });
  await userEvent.click(within(operators).getByRole('button', { name: '+ 계정 추가' }));
  await userEvent.type(within(screen.getByRole('form', { name: '관리자 계정 추가' })).getByLabelText('아이디', { exact: true }), 'new_operator');
  await userEvent.selectOptions(screen.getByLabelText('운영 권한'), 'all');
  await userEvent.type(screen.getByLabelText('비밀번호', { exact: true }), 'test-password');
  await userEvent.type(screen.getByLabelText('비밀번호 확인', { exact: true }), 'test-password');
  await userEvent.click(screen.getByRole('button', { name: '계정 생성' }));
  expect(await screen.findByText('new_operator')).toBeInTheDocument();
  expect(sent[0]).toEqual({ username: 'new_operator', password: 'test-password', role: 'operator', permission: 'all' });
  expect(sent[0]).not.toHaveProperty('isRoot');
  expect(screen.queryByLabelText('비밀번호', { exact: true })).not.toBeInTheDocument();
});
it('shows conflicts without pretending that the server accepted the requested permission', async () => {
  vi.stubGlobal('fetch', vi.fn(async (_path: string, init?: RequestInit) => init?.method === 'PATCH'
    ? Response.json({}, { status: 409 }) : Response.json(page)));
  render(<UserManagementPage />); await screen.findByText('admin_songyi');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'admin_songyi 권한' }), 'write');
  await userEvent.click(within(screen.getByText('admin_songyi').closest('tr')!).getByRole('button', { name: '권한 저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('새로고침');
  expect(screen.queryByText(/계정을 저장했습니다/)).not.toBeInTheDocument();
});

it('filters cards independently and keeps root status and management as dashes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(page)));
  render(<UserManagementPage />);
  await screen.findByText('learner');
  const operators = screen.getByRole('region', { name: '운영자 관리' });
  const users = screen.getByRole('region', { name: '사용자 관리' });
  expect(screen.queryByText(/로그인:/)).not.toBeInTheDocument();
  expect(within(users).queryByLabelText('계정 구분')).not.toBeInTheDocument();
  const root = within(operators).getByText('admin').closest('tr')!;
  expect(within(root).getAllByText('-')).toHaveLength(2);
  expect(within(root).queryByText('root', { exact: true })).not.toBeInTheDocument();
  await userEvent.type(within(operators).getByLabelText('아이디', { exact: true }), 'songyi');
  expect(within(operators).queryByText('admin', { exact: true })).not.toBeInTheDocument();
  expect(within(users).getByText('learner')).toBeInTheDocument();
  await userEvent.clear(within(operators).getByLabelText('아이디', { exact: true }));
  await userEvent.selectOptions(within(operators).getByLabelText('계정 구분'), 'root');
  expect(within(operators).queryByText('admin_songyi')).not.toBeInTheDocument();
  expect(within(operators).getByText('admin')).toBeInTheDocument();
  expect(within(users).getByText('learner')).toBeInTheDocument();
});
it('creates only a user from the user card and clears credentials when switching cards', async () => {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)); sent.push(body);
      return Response.json({ ...body, password: undefined, isRoot: false, disabled: false, version: 1 });
    }
    return Response.json(page);
  }));
  render(<UserManagementPage />);
  const operators = await screen.findByRole('region', { name: '운영자 관리' });
  const users = screen.getByRole('region', { name: '사용자 관리' });
  await userEvent.click(within(operators).getByRole('button', { name: '+ 계정 추가' }));
  await userEvent.type(screen.getByLabelText('비밀번호', { exact: true }), 'discarded-password');
  await userEvent.click(within(users).getByRole('button', { name: '+ 계정 추가' }));
  expect(screen.getByLabelText('비밀번호', { exact: true })).toHaveValue('');
  expect(within(operators).queryByRole('button', { name: '계정 생성' })).not.toBeInTheDocument();
  expect(within(users).queryByLabelText('역할')).not.toBeInTheDocument();
  expect(within(users).getByLabelText('운영 권한')).toBeDisabled();
  await userEvent.type(within(screen.getByRole('form', { name: '사용자 계정 추가' })).getByLabelText('아이디', { exact: true }), 'new_user');
  await userEvent.type(within(users).getByLabelText('비밀번호', { exact: true }), 'test-password');
  await userEvent.type(within(users).getByLabelText('비밀번호 확인', { exact: true }), 'test-password');
  await userEvent.click(within(users).getByRole('button', { name: '계정 생성' }));
  expect(await within(users).findByText('new_user')).toBeInTheDocument();
  expect(sent).toEqual([{ username: 'new_user', password: 'test-password', role: 'user', permission: 'read' }]);
});
