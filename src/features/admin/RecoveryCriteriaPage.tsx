import { useEffect, useState, type FormEvent } from 'react';
import { formatDateTime } from '../training/lib/format';
import {
  BASELINE, changeOf, effective, expiry, shares, summary, validCriteria,
  type AdminCriteria, type AdminCriterion, type Audience, type Draft, type Tab,
} from './recoveryCriteria';
import './recoveryCriteriaAdmin.css';

// GPU-438 · GPU-439 · ADR-55: 복구 컨트롤러의 장애 판단 기준을 Unleash 화면 대신 여기서 조작한다.
// 위 탭으로 대상(장애 테스트 · 실제 배포)을 고르고, 플래그마다 기준 상자를 골라(1/n) 상세설정에서 비율을 정한 뒤
// 「적용」을 누르면 바뀐 플래그가 한 번에 반영된다.

const TEST_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const ROLLOUT_STEPS = [0, 10, 50, 100];

const TABS: { id: Tab; label: string; note: string }[] = [
  { id: 'test', label: '장애 테스트', note: '시험 이름이 붙은 작업(잡 투입기 --ff-test)에 쓸 기준입니다. 비율 밖의 시험 작업은 실제 배포 설정을 따릅니다.' },
  { id: 'production', label: '실제 배포', note: '시험 이름이 없는 일반 작업에 쓸 기준입니다. 비율 밖의 작업은 기존 기준입니다.' },
];

const EVENT_LABEL: Record<string, string> = {
  'feature-created': '플래그 생성',
  'feature-environment-enabled': '켬',
  'feature-environment-disabled': '끔 (되돌리기)',
  'feature-strategy-update': '전략 변경',
  'feature-strategy-add': '전략 추가',
  'feature-strategy-remove': '전략 삭제',
  'feature-metadata-updated': '설명 변경',
  'feature-updated': '플래그 변경',
};

async function call(url: string, init?: RequestInit) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(response.status === 401 ? '로그인이 만료됐습니다. 다시 로그인해 주세요.'
      : response.status === 403 ? '조회 전용 운영자는 바꿀 수 없습니다. root 운영자에게 write 권한을 요청해 주세요.'
      : typeof body.error === 'string' ? body.error : `복구 판단 기준 서버에 연결하지 못했습니다 (HTTP ${response.status}).`);
  }
  return body;
}

const shareText = (n: number) => `${Math.round(n * 10) / 10}%`;

interface RowProps {
  server: AdminCriterion; draft?: Draft; tab: Tab; now: number; busy: boolean;
  onDraft: (key: string, d: Draft) => void;
}

function FlagRow({ server, draft, tab, now, busy, onDraft }: RowProps) {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState('');
  const c = effective(server, draft);
  const a = c[tab];
  const editable = server.state === 'ok';
  const changed = changeOf(server, draft) !== null;
  const exp = expiry(c.expiresAt, now);
  const share = new Map(shares(a, tab).map((s) => [s.name, s.share]));
  const n = a.selected.length;

  const set = (patch: Partial<Audience>) => onDraft(server.key, { ...draft, [tab]: { ...draft?.[tab], ...patch } });
  const toggle = (name: string) => set({ selected: a.selected.includes(name) ? a.selected.filter((x) => x !== name) : [...a.selected, name] });
  const names = a.testNames ?? [];
  function addName(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!TEST_NAME.test(name)) { setNameError('시험 이름은 소문자 · 숫자 · \'-\'만, 63자까지입니다.'); return; }
    setNameError(''); setNewName('');
    if (!names.includes(name)) set({ testNames: [...names, name].sort() });
  }

  const badge = server.state === 'misconfigured' ? ['problem', '설정 확인 필요'] : server.state === 'missing_flag' ? ['problem', '플래그 없음']
    : server.state === 'missing_text' ? ['problem', '문구 없음'] : c.enabled ? ['on', '켜짐'] : ['off', '꺼짐'];
  const title = c.title || c.key;

  return <section className={`flag-row${changed ? ' changed' : ''}`} aria-label={title}>
    <header className="flag-row-head">
      <div><h2>{title}</h2><code>{c.key}</code></div>
      <div className="flag-row-badges">
        {changed && <span className="criterion-badge draft">적용 전</span>}
        <span className={`criterion-badge ${badge[0]}`}>{badge[1]}</span>
      </div>
    </header>
    {server.problem && <p className="criterion-problem" role="note">{server.problem}</p>}

    <div className="flag-row-body">
      <ol className="flag-options" aria-label={`${title} 기준`}>
        {c.options.map((o, i) => {
          const on = a.selected.includes(o.name);
          return <li key={o.name}>
            <button type="button" className="flag-option" aria-pressed={on} disabled={!editable || busy || !c.enabled} title={o.text}
              aria-label={`기준 ${i + 1} ${o.label}`} onClick={() => toggle(o.name)}>
              <span className="flag-option-index">기준 {i + 1}{o.name === BASELINE ? ' · 기본' : ''}</span>
              <strong>{o.label}</strong>
              <span className="flag-option-share">{on ? `1/${n} · ${shareText(share.get(o.name) ?? 0)}` : share.has(o.name) ? `나머지 ${shareText(share.get(o.name) ?? 0)}` : '\u00a0'}</span>
            </button>
          </li>;
        })}
      </ol>
      <button type="button" className="flag-detail-toggle" aria-expanded={open} disabled={!editable} onClick={() => setOpen(!open)}>상세설정</button>
    </div>
    {editable && <p className="flag-summary" aria-live="polite">{summary(c, tab)}{n === 0 && c.enabled ? ' (고른 기준이 없어 기존 기준만 남습니다)' : ''}</p>}

    {open && editable && <div className="flag-detail">
      <div className="criterion-block">
        <h3>롤아웃 <span>{tab === 'test' ? '시험 작업' : '일반 작업'} 중 고른 기준을 받는 비율. 작업마다 고정(jobId)</span></h3>
        <div className="criterion-row">
          <input type="range" min={0} max={100} step={1} aria-label="롤아웃 (%)" value={a.rollout} disabled={busy} onChange={(e) => set({ rollout: Number(e.target.value) })} />
          <output aria-label="선택한 롤아웃">{a.rollout}%</output>
          {ROLLOUT_STEPS.map((p) => <button key={p} type="button" className="criterion-chip" aria-pressed={a.rollout === p} disabled={busy} onClick={() => set({ rollout: p })}>{p}%</button>)}
        </div>
      </div>

      {tab === 'test' && <div className="criterion-block">
        <h3>시험 이름 <span>잡 투입기 --ff-test 값</span></h3>
        <ul className="criterion-names" aria-label="시험 이름 목록">
          {names.length === 0 && <li className="criterion-empty">없음</li>}
          {names.map((x) => <li key={x}><code>{x}</code>
            <button type="button" aria-label={`${x} 빼기`} disabled={busy} onClick={() => set({ testNames: names.filter((y) => y !== x) })}>×</button></li>)}
        </ul>
        <form className="criterion-row" onSubmit={addName}>
          <input aria-label="추가할 시험 이름" placeholder="예: straggler-v3" value={newName} disabled={busy} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className="criterion-button" disabled={busy || !newName.trim()}>시험 이름 추가</button>
        </form>
        {nameError && <p className="criterion-error" role="alert">{nameError}</p>}
      </div>}

      <div className="criterion-block">
        <h3>기준 설명</h3>
        <dl className="criterion-rules">{c.options.map((o, i) => <div key={o.name} className="criterion-rule"><dt>기준 {i + 1} · {o.label}</dt><dd>{o.text}</dd></div>)}</dl>
      </div>

      <label className="criterion-row criterion-switch">
        <input type="checkbox" checked={c.enabled} disabled={busy} onChange={(e) => onDraft(server.key, { ...draft, enabled: e.target.checked })} />
        <span>플래그 켜짐 (끄면 두 탭 모두 모든 작업이 기존 기준 · 되돌리기)</span>
      </label>

      <footer className="criterion-foot">
        {c.createdAt && <span>만든 날 {formatDateTime(c.createdAt)}</span>}
        {exp && <span className={`criterion-expiry ${exp.tone}`}>{exp.text}</span>}
      </footer>
      {c.events.length > 0 && <details className="criterion-events">
        <summary>최근 변경 {c.events.length}건</summary>
        <ul>{c.events.map((e, i) => <li key={`${e.at}-${i}`}><time dateTime={e.at}>{formatDateTime(e.at)}</time> · {EVENT_LABEL[e.type] ?? e.type} · <code>{e.by}</code></li>)}</ul>
      </details>}
    </div>}
  </section>;
}

export function RecoveryCriteriaPage() {
  const [data, setData] = useState<AdminCriteria | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('test');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const abort = new AbortController();
    void call('/api/admin/recovery-criteria', { signal: abort.signal }).then((got: unknown) => {
      if (!validCriteria(got)) throw new Error('복구 판단 기준 응답 형식을 확인할 수 없습니다.');
      if (!abort.signal.aborted) { setData(got); setError(''); }
    }).catch((e: unknown) => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : String(e)); });
    return () => abort.abort();
  }, []);

  const criteria = data?.criteria ?? [];
  const changes = criteria.map((c) => changeOf(c, drafts[c.key])).filter((x) => x !== null);
  const tabChanges = (t: Tab) => changes.filter((ch) => ch[t] || ch.enabled !== undefined).length;

  async function apply() {
    if (changes.length === 0) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const got: unknown = await call('/api/admin/recovery-criteria/apply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes }) });
      if (!validCriteria(got)) throw new Error('적용은 됐지만 응답 형식을 확인할 수 없습니다. 새로고침해 주세요.');
      setData(got); setDrafts({});
      setNotice(`플래그 ${changes.length}개를 적용했습니다. 15초 안에 복구 컨트롤러에 반영되고, 새로 판단하는 장애부터 씁니다.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  const applyButton = (where: string) => <button type="button" className="criterion-button primary" disabled={busy || changes.length === 0}
    aria-label={`적용 (${where})`} onClick={() => void apply()}>{busy ? '적용 중…' : `적용${changes.length ? ` (${changes.length})` : ''}`}</button>;

  return <div className="training-overview-page recovery-criteria-admin">
    <header className="criteria-top">
      <div className="training-overview-intro">
        <h1>복구 판단 기준</h1>
        <p>판단마다 기준을 여러 개 두고(위에서부터 기준 1 · 2 · 3), 장애 테스트와 실제 배포에 따로 골라 비교한 뒤 되돌리거나 고정합니다 (ADR-55).
          여러 기준을 고르면 트래픽을 1/n씩 나눕니다.</p>
      </div>
      {data?.status === 'available' && <div className="criteria-actions">
        {changes.length > 0 && <button type="button" className="criterion-button" disabled={busy} onClick={() => { setDrafts({}); setNotice(''); }}>변경 취소</button>}
        {applyButton('위')}
      </div>}
    </header>
    <main className="training-overview-content">
      {error && <p className="criterion-error" role="alert">{error}</p>}
      {notice && <p className="criterion-notice" role="status">{notice}</p>}
      {!data && !error && <p className="criterion-empty">불러오는 중입니다.</p>}
      {data?.status === 'disabled' && <p className="criterion-problem" role="note">Backend에 Unleash 관리 토큰이 설정되지 않아 이 페이지를 쓸 수 없습니다.</p>}
      {data?.status === 'available' && <>
        <div className="criteria-tabs" role="tablist" aria-label="적용 대상">
          {TABS.map((t) => <button key={t.id} type="button" role="tab" id={`criteria-tab-${t.id}`} aria-controls="criteria-panel"
            aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}{tabChanges(t.id) > 0 && <span className="criteria-tab-count" aria-label={`적용 전 ${tabChanges(t.id)}건`}>{tabChanges(t.id)}</span>}
          </button>)}
        </div>
        <section id="criteria-panel" role="tabpanel" aria-labelledby={`criteria-tab-${tab}`} className="criteria-panel">
          <p className="criterion-hint">{TABS.find((t) => t.id === tab)?.note}</p>
          {criteria.length === 0 && <p className="criterion-empty">등록된 복구 판단 기준이 없습니다.</p>}
          <div className="criterion-list">
            {criteria.map((c) => <FlagRow key={c.key} server={c} draft={drafts[c.key]} tab={tab} now={now} busy={busy}
              onDraft={(key, d) => { setNotice(''); setDrafts((all) => ({ ...all, [key]: d })); }} />)}
          </div>
        </section>
        <footer className="criteria-bottom">
          <span className="criterion-hint">{changes.length ? `적용하지 않은 플래그 ${changes.length}개 · 두 탭의 변경을 한 번에 적용합니다` : '바꾼 것이 없습니다'}</span>
          {applyButton('아래')}
        </footer>
        {data.unleashUrl && <p className="criterion-hint">새 플래그 · 새 기준 만들기, 설정 확인이 필요한 플래그 정리는 <a href={data.unleashUrl} target="_blank" rel="noreferrer">Unleash 화면</a>(내부망)과 설정에서 합니다.</p>}
      </>}
    </main>
  </div>;
}
