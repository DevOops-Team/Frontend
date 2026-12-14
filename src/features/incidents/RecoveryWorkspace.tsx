import { matchesCause } from './causes';
import { useId, useState, type ReactNode } from 'react';
import { describeHold, holdStageLabel } from './hold';
import { describeIncident, matchesIncident, type IncidentRangeFilter } from './presentation';
import { IncidentLocation } from './IncidentLocation';
import { formatDateTime } from '../training/lib/format';
import { RECOVERY_VIEWS, isReference, recoveryGroups, recoverySteps, type RecoveryView } from './recoveryOverview';
import type { IncidentEvent } from './types';
import './recovery-workspace.css';

interface Props extends IncidentRangeFilter {
  events: IncidentEvent[];
  causeFilter?: string;
  filters?: ReactNode;
  rangeError?: string;
  unavailable?: boolean;
  eventFilter?: string;
  resultFilter?: string;
  onSelect?: (event: IncidentEvent) => void;
}

function EventRow({ event, onSelect, generationHeading }: { event: IncidentEvent; onSelect?: Props['onSelect']; generationHeading?: string }) {
  const display = describeIncident(event, { recoverySummary: true });
  return <li className="recovery-flow-entry">
    {generationHeading && <h5 className="recovery-generation-heading">{generationHeading}</h5>}
    <time dateTime={event.time}>{formatDateTime(event.time)}</time>
    <div className="recovery-flow-event">
      <div className="recovery-flow-event-title"><strong>{display.type}</strong>
        <span className="recovery-flow-generation">{event.generation == null ? '세대 미기록' : `세대 ${event.generation}`}</span>
        {display.phase && <span className="recovery-flow-raw-result" data-tone={display.phase.tone}>{display.phase.label}</span>}
      </div>
      {!display.hideListReason && display.reason !== '—' && <p>{display.reason}</p>}
      <span className="recovery-flow-context">{event.cluster || '클러스터 미기록'}{event.node && ` · ${event.node}`}</span>
    </div>
    {onSelect && <button type="button" className="incident-event-action" data-hold={event.type === 'recovery.held' || undefined}
      aria-label={`${event.id} ${event.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}`}
      onClick={() => onSelect(event)}>{event.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}</button>}
  </li>;
}

function GenerationEvents({events,sortOrder,onSelect}:{events:IncidentEvent[];sortOrder:'newest'|'oldest';onSelect?:Props['onSelect']}) {
 const groups=new Map<number|null,IncidentEvent[]>();
 for(const event of events){const key=event.generation??null;groups.set(key,[...(groups.get(key)||[]),event]);}
 const generations=[...groups.keys()].sort((a,b)=>a===null?1:b===null?-1:sortOrder==='newest'?b-a:a-b);
 return generations.flatMap(generation=>(groups.get(generation)||[]).map((event,index)=><EventRow key={event.id} event={event} onSelect={onSelect} generationHeading={index===0?(generation===null?'세대 미기록':`세대 ${generation}`):undefined}/>));
}

export function RecoveryWorkspace({ events, causeFilter, filters, rangeError, unavailable, eventFilter, resultFilter, locationFilter, timeFrom, timeTo, jobFilter, onSelect }: Props) {
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [view, setView] = useState<RecoveryView>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [recoveryId, setRecoveryId] = useState('');
  const id = useId();
  const groups = recoveryGroups(events);
  // Filters select a whole task; they never hide the other generations or
  // evidence needed to understand its recovery. Summary always uses all loaded
  // records for that task, not just the matching historical HOLD.
  const matching = groups.filter(group => matchesCause(group.events, causeFilter) && group.events.some(e => matchesIncident(e, eventFilter, resultFilter, { locationFilter, timeFrom, timeTo, jobFilter })));
  const visible = matching.filter(group => view === 'all' || group.status === view);
  const selected = visible.find(group => group.key === selectedKey) || visible[0];
  const current = selected?.current;
  const display = current ? describeIncident(current, { recoverySummary: true }) : null;
  const stalledSeconds = current ? /train_current_step:\s*no progress for (\d+)s while trainer is running/i.exec([current.reason, current.message].filter(Boolean).join(' '))?.[1] : undefined;
  const recoveries = selected ? [...new Set(selected.events.filter(e => e.type.startsWith('recovery.') && e.recoveryId).map(e => e.recoveryId))] : [];
  const scopedRecovery = selected?.key === selectedKey && recoveries.includes(recoveryId) ? recoveryId : '';
  const scoped = selected?.events.filter(e => !scopedRecovery || e.recoveryId === scopedRecovery || e.relatedRecoveryId === scopedRecovery) || [];
  const sorted = sortOrder === 'newest' ? [...scoped].reverse() : scoped;
  const activeEvents = sorted.filter(e => !isReference(e));
  const references = sorted.filter(isReference);
  const label = selected?.jobId || '작업 미연결';
  const statusLabel = RECOVERY_VIEWS.find(v => v.key === selected?.status)?.label;
  return <div className="recovery-workspace">
    <div className="recovery-status-tabs" role="group" aria-label="복구 상태 필터">
      {RECOVERY_VIEWS.map(item => <button type="button" key={item.key} aria-pressed={view === item.key}
        aria-label={`${item.label} ${unavailable ? '조회 대기' : item.key === 'all' ? matching.length : matching.filter(g => g.status === item.key).length}`}
        onClick={() => { setView(item.key); setRecoveryId(''); }}>
        {item.label}<span>{unavailable ? '—' : item.key === 'all' ? matching.length : matching.filter(g => g.status === item.key).length}</span>
      </button>)}
    </div>
    {filters}
    {unavailable && <p className="recovery-workspace-scope">기록 조회 후 작업별 상태를 집계합니다.</p>}
    {groups.some(g => !g.jobId) && <p className="recovery-workspace-scope">작업 미연결 사건은 명시적인 연결 키로만 묶어 별도 집계합니다.</p>}
    {!rangeError && selected && current && display ? <div className="recovery-workspace-split">
      <nav className="recovery-job-list" aria-label="작업별 복구 목록">
        {visible.map(group => <button type="button" key={group.key} aria-pressed={selected.key === group.key}
          aria-controls={`${id}-flow`} className="recovery-job-choice" data-status={group.status} onClick={() => { setSelectedKey(group.key); setRecoveryId(''); }}>
          <code>{group.jobId || '작업 미연결'}</code>
          <span className="recovery-overview-badge" data-status={group.status}>{RECOVERY_VIEWS.find(v => v.key === group.status)?.label}</span>
          <span className="recovery-job-sub">{group.current.generation == null ? '세대 미기록' : `세대 ${group.current.generation}`} · {group.current.cluster || '클러스터 미기록'}</span>
          <span className="recovery-job-hint">{group.hint}</span>
        </button>)}
      </nav>
      <section className="recovery-flow-panel" id={`${id}-flow`} aria-label={`${label} 복구 흐름`}>
        <header className="recovery-flow-header"><div><h3>{label} 작업 복구 흐름</h3>
          <p>{current.generation == null ? '세대 미기록' : `세대 ${current.generation}`} · {current.cluster || '클러스터 미기록'}</p></div>
          <span className="recovery-overview-badge" data-status={selected.status}>{statusLabel}</span>
        </header>
        <div className="recovery-current-summary" data-status={selected.status}>
          <div className="recovery-summary-copy"><strong>{selected.hint}</strong><p>{display.reason !== '—' ? display.reason : selected.hint}</p>
          {display.origin && display.origin !== '미확정' && <p className="recovery-summary-note">{display.origin}</p>}
          {stalledSeconds && <p className="recovery-summary-note">학습 프로세스는 실행 중이지만, {stalledSeconds}초 동안 완료한 학습 단계(step)가 늘지 않았습니다.</p>}
          </div>
          {onSelect && <button type="button" className="incident-event-action" data-hold={current.type === 'recovery.held' || undefined}
            aria-label={`${label} ${current.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}`}
            onClick={() => onSelect(current)}>{current.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}</button>}
        </div>
        <ol className="recovery-flow-steps" aria-label="최근 복구 단계">
          {recoverySteps(current).map(step => <li key={step.label} data-state={step.state}>
            <strong>{step.label}</strong><span>{step.state === 'complete' ? '완료' : step.state === 'current' ? selected.status === 'attention' ? '확인 필요' : selected.status === 'running' ? '진행 중' : '기록 확인' : '확인 기록 없음'}</span>
          </li>)}
        </ol>
        <div className="recovery-flow-history-heading"><h4>사건 흐름</h4>{recoveries.length > 0 && <label>복구 ID
          <select aria-label="복구 ID" value={scopedRecovery} onChange={e => { setSelectedKey(selected.key); setRecoveryId(e.target.value); }}>
            <option value="">전체 복구</option>{recoveries.map(rid => <option key={rid} value={rid}>{rid}</option>)}
          </select></label>}</div>
        <div className="recovery-history-toolbar"><p className="recovery-history-scope">해당 작업에 발행된 사건 · 전체 세대{scopedRecovery && ' · 선택한 복구 ID만 표시'}</p>
          <select className="recovery-history-sort" aria-label="사건 흐름 정렬" value={sortOrder} onChange={e=>setSortOrder(e.target.value as 'newest'|'oldest')}><option value="newest">최신순</option><option value="oldest">오래된 순</option></select>
        </div>
        <ol className="recovery-flow-timeline" aria-label={`${label} 사건 이력`}>{<GenerationEvents events={activeEvents} sortOrder={sortOrder} onSelect={onSelect} />}</ol>
        {references.length > 0 && <details className="recovery-reference-events"><summary>연결·이전 세대·관찰 사건 {references.length}건</summary>
          <ol className="recovery-flow-timeline">{<GenerationEvents events={references} sortOrder={sortOrder} onSelect={onSelect} />}</ol>
        </details>}
        <details className="recovery-flow-technical"><summary>최근 판정의 기술 상세</summary>
          <dl><dt>이벤트 ID</dt><dd><code>{current.id}</code></dd><dt>복구 ID</dt><dd><code>{current.recoveryId || '미기록'}</code></dd>
            {current.relatedRecoveryId && <><dt>연결된 복구 ID</dt><dd><code>{current.relatedRecoveryId}</code></dd></>}
            <dt>기록된 단계</dt><dd>{holdStageLabel(current.phase)} · <code>{current.phase || '미기록'}</code></dd>
            <dt>원본 사유</dt><dd><code>{current.reason || '미기록'}</code></dd>
            <dt>기록 시각</dt><dd>{formatDateTime(current.time)}</dd></dl>
          {current.type === 'recovery.held' && <p>{describeHold(current).description}</p>}
          <IncidentLocation event={current} />
        </details>
      </section>
    </div> : !unavailable && <p className="recovery-workspace-empty">선택한 상태와 조건에 해당하는 작업이 없습니다.</p>}
  </div>;
}
