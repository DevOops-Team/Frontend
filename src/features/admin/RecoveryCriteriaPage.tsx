import { useEffect, useState, type FormEvent } from 'react';
import { formatDateTime } from '../training/lib/format';
import { appliesTo, expiry, validCriteria, type AdminCriteria, type AdminCriterion, type CriterionUpdate as Update } from './recoveryCriteria';
import './recoveryCriteriaAdmin.css';

// GPU-438 · ADR-55: 복구 컨트롤러의 장애 판단 기준을 Unleash 화면 대신 여기서 조작한다.
// 기준마다 「시험 라벨」(장애 시험 작업) · 「운영 비율」(일반 작업 N%) 두 전략과 환경 스위치가 있다.

const TEST_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const ROLLOUT_STEPS = [0, 10, 50, 100];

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




function CriterionCard({ c, now, onSave }: { c: AdminCriterion; now: number; onSave: (key: string, upd: Update) => Promise<AdminCriterion> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [draft, setDraft] = useState<number | null>(null); // 운영 비율 슬라이더, 적용 전까지만
  const rollout = draft ?? c.rollout;
  const setRollout = (v: number) => setDraft(v === c.rollout ? null : v);
  const [confirmOff, setConfirmOff] = useState(false);
  const editable = c.state === 'ok' || c.state === 'missing_text';
  const exp = expiry(c.expiresAt, now);

  async function save(upd: Update) {
    setPending(true); setError('');
    try { await onSave(c.key, upd); setConfirmOff(false); setDraft(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setPending(false);
  }
  function addName(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!TEST_NAME.test(name)) { setError('시험 이름은 소문자 · 숫자 · \'-\'만, 63자까지입니다.'); return; }
    if (c.testNames.includes(name)) { setNewName(''); return; }
    void save({ testNames: [...c.testNames, name] }).then(() => setNewName(''));
  }

  return <section className="criterion-card" aria-label={c.title || c.key}>
    <header className="criterion-head">
      <div>
        <h2>{c.title || c.key}</h2>
        <code>{c.key}</code>
      </div>
      <span className={`criterion-badge ${c.state !== 'ok' && c.state !== 'missing_text' ? 'problem' : c.enabled ? 'on' : 'off'}`}>
        {c.state === 'misconfigured' ? '설정 확인 필요' : c.state === 'missing_flag' ? '플래그 없음' : c.enabled ? '켜짐' : '꺼짐'}
      </span>
    </header>

    {c.problem && <p className="criterion-problem" role="note">{c.problem}</p>}

    <dl className="criterion-rules">
      <dt>기존 기준</dt><dd>{c.baseline || '-'}</dd>
      <dt>신규 기준</dt><dd>{c.candidate || '-'}</dd>
    </dl>

    {editable && <>
      <p className="criterion-applies" aria-live="polite"><strong>지금 적용</strong> {appliesTo(c)}</p>

      <div className="criterion-block">
        <h3>시험 라벨 <span>장애 시험 작업 (잡 투입기 <code>--ff-test</code>)</span></h3>
        <ul className="criterion-names" aria-label="시험 라벨 목록">
          {c.testNames.length === 0 && <li className="criterion-empty">없음</li>}
          {c.testNames.map((n) => <li key={n}><code>{n}</code>
            <button type="button" aria-label={`${n} 빼기`} disabled={pending} onClick={() => void save({ testNames: c.testNames.filter((x) => x !== n) })}>×</button></li>)}
        </ul>
        <form className="criterion-row" onSubmit={addName}>
          <input aria-label="추가할 시험 이름" placeholder="예: straggler-v3" value={newName} disabled={pending} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className="criterion-button" disabled={pending || !newName.trim()}>시험 라벨 추가</button>
        </form>
      </div>

      <div className="criterion-block">
        <h3>운영 비율 <span>일반 작업 중 신규 기준을 받는 비율 (작업마다 고정)</span></h3>
        <div className="criterion-row">
          <input type="range" min={0} max={100} step={1} aria-label="운영 비율 (%)" value={rollout} disabled={pending} onChange={(e) => setRollout(Number(e.target.value))} />
          <output aria-label="선택한 비율">{rollout}%</output>
          {ROLLOUT_STEPS.map((p) => <button key={p} type="button" className="criterion-chip" aria-pressed={rollout === p} disabled={pending} onClick={() => setRollout(p)}>{p}%</button>)}
          <button type="button" className="criterion-button primary" disabled={pending || rollout === c.rollout} onClick={() => void save({ rollout })}>비율 적용</button>
        </div>
        {rollout !== c.rollout && <p className="criterion-hint">적용하면 다음 판단부터 {appliesTo({ ...c, rollout })}</p>}
      </div>

      <div className="criterion-row criterion-switch">
        {c.enabled
          ? confirmOff
            ? <><span>모든 작업을 기존 기준으로 되돌립니다. 진행 중인 복구는 정해진 기준을 그대로 씁니다.</span>
              <button type="button" className="criterion-button danger" disabled={pending} onClick={() => void save({ enabled: false })}>되돌리기 확정</button>
              <button type="button" className="criterion-button" disabled={pending} onClick={() => setConfirmOff(false)}>취소</button></>
            : <button type="button" className="criterion-button danger" disabled={pending} onClick={() => setConfirmOff(true)}>되돌리기 (끄기)</button>
          : <button type="button" className="criterion-button primary" disabled={pending} onClick={() => void save({ enabled: true })}>켜기</button>}
      </div>
    </>}

    {error && <p className="criterion-error" role="alert">{error}</p>}

    <footer className="criterion-foot">
      {c.createdAt && <span>만든 날 {formatDateTime(c.createdAt)}</span>}
      {exp && <span className={`criterion-expiry ${exp.tone}`}>{exp.text}</span>}
    </footer>
    {c.events.length > 0 && <details className="criterion-events">
      <summary>최근 변경 {c.events.length}건</summary>
      <ul>{c.events.map((e, i) => <li key={`${e.at}-${i}`}><time dateTime={e.at}>{formatDateTime(e.at)}</time> · {EVENT_LABEL[e.type] ?? e.type} · <code>{e.by}</code></li>)}</ul>
    </details>}
  </section>;
}

export function RecoveryCriteriaPage() {
  const [data, setData] = useState<AdminCriteria | null>(null);
  const [error, setError] = useState('');

  const [now] = useState(() => Date.now());
  useEffect(() => {
    const abort = new AbortController();
    void call('/api/admin/recovery-criteria', { signal: abort.signal }).then((got: unknown) => {
      if (!validCriteria(got)) throw new Error('복구 판단 기준 응답 형식을 확인할 수 없습니다.');
      if (!abort.signal.aborted) { setData(got); setError(''); }
    }).catch((e: unknown) => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : String(e)); });
    return () => abort.abort();
  }, []);

  async function save(key: string, upd: Update) {
    const updated = await call(`/api/admin/recovery-criteria/${encodeURIComponent(key)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(upd) }) as AdminCriterion;
    setData((d) => d && { ...d, criteria: d.criteria.map((c) => c.key === key ? updated : c) });
    return updated;
  }

  return <div className="training-overview-page recovery-criteria-admin">
    <header className="training-overview-header"><div className="training-overview-intro">
      <h1>복구 판단 기준</h1>
      <p>새 장애 판단 기준을 장애 시험 작업(시험 라벨)과 일반 작업 일부(운영 비율)에 함께 적용하고, 비교 뒤 되돌리거나 고정합니다 (ADR-55).
        바꾼 설정은 15초 안에 복구 컨트롤러에 반영되고, 새로 판단하는 장애부터 적용됩니다.</p>
    </div></header>
    <main className="training-overview-content">
      {error && <p className="criterion-error" role="alert">{error}</p>}
      {!data && !error && <p className="criterion-empty">불러오는 중입니다.</p>}
      {data?.status === 'disabled' && <p className="criterion-problem" role="note">Backend에 Unleash 관리 토큰이 설정되지 않아 이 페이지를 쓸 수 없습니다.</p>}
      {data?.status === 'available' && <>
        {data.criteria.length === 0 && <p className="criterion-empty">등록된 복구 판단 기준이 없습니다.</p>}
        <div className="criterion-list">{data.criteria.map((c) => <CriterionCard key={c.key} c={c} now={now} onSave={save} />)}</div>
        {data.unleashUrl && <p className="criterion-hint">새 플래그 만들기 · 설정 확인이 필요한 플래그 정리는 <a href={data.unleashUrl} target="_blank" rel="noreferrer">Unleash 화면</a>(내부망)에서 합니다.</p>}
      </>}
    </main>
  </div>;
}
