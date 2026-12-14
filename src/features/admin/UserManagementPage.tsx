import { Heading } from '@astryxdesign/core/Text';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PasswordInput } from '../auth/PasswordInput';
import './users.css';

type Permission = 'read' | 'write' | 'all';
type Role = 'user' | 'operator';
export interface ManagedAccount { username: string; role: Role; permission: Permission; isRoot: boolean; disabled: boolean; version: number }
interface AccountsPage { items: ManagedAccount[]; nextCursor: string; canManage: boolean; viewer: { username: string; role: 'operator'; isRoot: boolean; permission: Permission } }
const PERMISSIONS: Record<Permission, string> = { read: 'read · 조회', write: 'write · 조회·조치·수정', all: 'all · 전체 운영 기능' };

async function request(url: string, signal: AbortSignal, method = 'GET', body?: unknown) {
  const response = await fetch(url, { method, signal, credentials: 'same-origin', cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 401 ? '로그인이 만료됐습니다. 다시 로그인해 주세요.'
    : response.status === 403 ? '계정 생성·권한 변경은 root 운영자만 할 수 있습니다.'
    : response.status === 409 ? '계정이 이미 존재하거나 변경됐습니다. 새로고침 후 다시 확인해 주세요.'
    : typeof value.error === 'string' ? value.error : '사용자 관리 서버에 연결하지 못했습니다.');
  return value;
}
function validAccount(value: unknown): value is ManagedAccount {
  if (!value || typeof value !== 'object') return false;
  const a = value as ManagedAccount;
  return typeof a.username === 'string' && ['user', 'operator'].includes(a.role) && Object.hasOwn(PERMISSIONS, a.permission)
    && typeof a.isRoot === 'boolean' && typeof a.disabled === 'boolean' && Number.isSafeInteger(a.version) && a.version > 0;
}
function parsePage(value: unknown): AccountsPage {
  const p = value as AccountsPage | null;
  if (!p || !Array.isArray(p.items) || !p.items.every(validAccount) || typeof p.canManage !== 'boolean'
      || !p.viewer || p.viewer.role !== 'operator' || typeof p.viewer.isRoot !== 'boolean'
      || p.canManage !== p.viewer.isRoot || typeof p.viewer.username !== 'string'
      || (p.nextCursor !== undefined && typeof p.nextCursor !== 'string')) throw new Error('계정·권한 응답 형식을 확인할 수 없습니다.');
  return { ...p, nextCursor: p.nextCursor || '' };
}

function AccountRow({ account, canManage, pending, onSave }: { account: ManagedAccount; canManage: boolean; pending: boolean; onSave: (a: ManagedAccount) => void }) {
  const [role, setRole] = useState(account.role);
  const [permission, setPermission] = useState(account.permission);
  const [disabled, setDisabled] = useState(account.disabled);
  const locked = !canManage || account.isRoot || pending;
  return <tr><th scope="row"><code>{account.username}</code></th>
    <td>{account.isRoot ? '운영자' : <select aria-label={`${account.username} 역할`} value={role} disabled={locked}
      onChange={e => { setRole(e.target.value as Role); setPermission('read'); }}><option value="user">사용자</option><option value="operator">관리자</option></select>}</td>
    <td>{account.isRoot ? 'root · 계정·권한 관리 포함' : role === 'user' ? '사용자' : <select aria-label={`${account.username} 권한`} value={permission} disabled={locked}
      onChange={e => setPermission(e.target.value as Permission)}>{Object.entries(PERMISSIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</td>
    <td>{account.isRoot ? <span className="account-note">-</span> : <label className="account-enabled"><input type="checkbox" aria-label={`${account.username} 사용 가능`} checked={!disabled} disabled={locked} onChange={e => setDisabled(!e.target.checked)} />{disabled ? '비활성' : '활성'}</label>}</td>
    <td>{canManage && !account.isRoot ? <button type="button" className="account-button" disabled={pending || (role === account.role && permission === account.permission && disabled === account.disabled)}
      onClick={() => onSave({ ...account, role, permission: role === 'user' ? 'read' : permission, disabled })}>권한 저장</button> : <span className="account-note">{account.isRoot ? '-' : '조회만 가능'}</span>}</td>
  </tr>;
}

export function UserManagementPage() {
  const [page, setPage] = useState<AccountsPage | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filters, setFilters] = useState<Record<Role, string>>({ operator: 'all', user: 'all' });
  const [queries, setQueries] = useState<Record<Role, string>>({ operator: '', user: '' });
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<Role | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [permission, setPermission] = useState<Permission>('read');
  const inflight = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void request('/api/admin/users', controller.signal).then(parsePage).then(next => {
      if (!controller.signal.aborted) { setPage(next); setError(''); }
    }).catch(e => { if (!controller.signal.aborted) { setPage(null); setError(e instanceof Error ? e.message : '계정 조회 실패'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => () => inflight.current?.abort(), []);

  async function mutate(method: string, path: string, body: unknown) {
    if (!page?.canManage || inflight.current) return;
    const controller = new AbortController(); inflight.current = controller; setPending(true); setError(''); setNotice('');
    try {
      const saved = await request(path, controller.signal, method, body);
      if (!validAccount(saved)) throw new Error('저장 응답 형식을 확인할 수 없습니다. 새로고침해 주세요.');
      if (!controller.signal.aborted) {
        setPage(prior => prior && { ...prior, items: [...prior.items.filter(a => a.username !== saved.username), saved].sort((a, b) => a.username.localeCompare(b.username)) });
        setNotice(`${saved.username} 계정을 저장했습니다. 권한·활성 상태를 변경하면 기존 로그인 세션은 종료됩니다.`);
        if (method === 'POST') { setCreating(null); setUsername(''); }
      }
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '계정 저장 실패'); }
    finally { setPassword(''); setConfirmation(''); inflight.current = null; if (!controller.signal.aborted) setPending(false); }
  }
  async function more() {
    if (!page?.nextCursor || inflight.current) return;
    const controller = new AbortController(); inflight.current = controller; setPending(true);
    try { const next = parsePage(await request(`/api/admin/users?cursor=${encodeURIComponent(page.nextCursor)}`, controller.signal));
      if (!controller.signal.aborted) setPage(prior => prior && { ...next, items: [...new Map([...prior.items, ...next.items].map(a => [a.username, a])).values()] });
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '추가 조회 실패'); }
    finally { inflight.current = null; if (!controller.signal.aborted) setPending(false); }
  }
  function create(e: FormEvent) {
    e.preventDefault();
    if (!creating) return;
    if (!/^[A-Za-z0-9_.@-]{1,64}$/.test(username) || Array.from(password).length < 8 || new TextEncoder().encode(password).length > 72 || password !== confirmation) {
      setError('아이디 형식과 비밀번호(8자 이상·72바이트 이하), 비밀번호 확인을 확인해 주세요.'); return;
    }
    void mutate('POST', '/api/admin/users', { username, password, role: creating, permission: creating === 'user' ? 'read' : permission });
  }
  const sections: { role: Role; title: string; description: string }[] = [
    { role: 'operator', title: '운영자 관리', description: 'root: 계정·권한 관리까지 가능 · read: 조회 · write: 조회·조치·수정 · all: 삭제까지 포함한 운영 기능. 관리자의 all은 root 권한이 아닙니다.' },
    { role: 'user', title: '사용자 관리', description: '사용자의 계정·활성 상태를 관리합니다.' },
  ];
  return <div className="training-overview-page user-management-page">
    <header className="training-overview-header"><div className="training-overview-intro"><h1>사용자 관리</h1><p>사용자·운영자·관리자의 계정·접근 권한을 확인합니다.</p></div></header>
    <main className="training-overview-content">
      <div className="account-management-controls">
        {error && <p role="alert" className="account-error">{error}</p>}{notice && <p role="status" className="account-success">{notice}</p>}
        {loading && <p role="status">계정 목록을 불러오는 중입니다.</p>}
      </div>
      <div className="account-management-sections">
        {sections.map(section => {
          const sectionItems = (page?.items || []).filter(account => account.role === section.role
            && account.username.toLowerCase().includes(queries[section.role].toLowerCase())
            && (filters[section.role] === 'all' || (filters[section.role] === 'root' ? account.isRoot : filters[section.role] === 'manager' ? !account.isRoot : account.role === 'user')));
          return <section key={section.role} className="account-management-panel" aria-labelledby={`account-section-${section.role}`}>
            <div className="account-heading"><Heading level={2} id={`account-section-${section.role}`}>{section.title}</Heading></div>
            <p className="account-note">{section.description}</p>
            <div className="account-filters">
              {section.role === 'operator' && <label>계정 구분<select value={filters[section.role]} onChange={e => setFilters(prior => ({ ...prior, [section.role]: e.target.value }))}>
                <option value="all">전체</option>{section.role === 'operator' ? <><option value="root">운영자</option><option value="manager">관리자</option></> : <option value="user">사용자</option>}
              </select></label>}
              <label>아이디<span className="account-search-field"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input className="account-id-search" value={queries[section.role]} onChange={e => setQueries(prior => ({ ...prior, [section.role]: e.target.value }))} placeholder="아이디 검색" /></span></label>
              {page?.canManage && <button type="button" className="account-button account-primary account-create-toggle" disabled={pending} onClick={() => { setCreating(creating === section.role ? null : section.role); setUsername(''); setPassword(''); setConfirmation(''); setPermission('read'); }}>+ 계정 추가</button>}
            </div>
        {creating === section.role && page?.canManage && <form className="account-create" aria-label={section.role === 'operator' ? '관리자 계정 추가' : '사용자 계정 추가'} onSubmit={create}>
          <h3>{section.role === 'operator' ? '관리자 계정 추가' : '사용자 계정 추가'}</h3><div className="account-form-grid"><label>아이디<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="off" maxLength={64} required /></label>
          <label>운영 권한<select value={section.role === 'user' ? 'read' : permission} disabled={section.role === 'user'} onChange={e => setPermission(e.target.value as Permission)}>{Object.entries(PERMISSIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>비밀번호<PasswordInput id="managed-account-password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /></label>
          <label>비밀번호 확인<PasswordInput id="managed-account-confirmation" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" /></label></div>
          <div className="account-heading-actions"><button type="submit" className="account-button account-primary" disabled={pending}>계정 생성</button><button type="button" className="account-button" disabled={pending} onClick={() => { setCreating(null); setPassword(''); setConfirmation(''); }}>취소</button></div>
        </form>}
            {page && <>
              <div className="account-table-wrap"><table className="account-table"><caption className="admin-visually-hidden">{section.title} 계정 목록</caption>
                <thead><tr>{['아이디', '역할', '권한', '상태', '관리'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{sectionItems.map(a => <AccountRow key={`${a.username}/${a.version}`} account={a} canManage={page.canManage && !loading} pending={pending} onSave={value => { void mutate('PATCH', `/api/admin/users/${encodeURIComponent(value.username)}`, { version: value.version, role: value.role, permission: value.permission, disabled: value.disabled }); }} />)}</tbody>
              </table></div>
              {sectionItems.length === 0 && <p>{page.nextCursor ? '현재 불러온 범위에 조건에 맞는 계정이 없습니다.' : '조건에 맞는 계정이 없습니다.'}</p>}
            </>}
          </section>;
        })}
      </div>
      {page?.nextCursor && <button type="button" className="account-button account-load-more" disabled={pending} onClick={() => { void more(); }}>계정 더 보기</button>}
      {page && !page.canManage && <p className="account-note">계정 생성·역할 변경·사용 중지는 root 운영자만 가능합니다.</p>}
    </main>
  </div>;
}
