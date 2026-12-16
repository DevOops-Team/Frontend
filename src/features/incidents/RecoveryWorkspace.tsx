import { causeLabels, matchesCause } from './causes';
import { useId, useState, type ReactNode } from 'react';
import { describeIncident, matchesIncident, type IncidentRangeFilter } from './presentation';
import { formatDateTime } from '../training/lib/format';
import { RECOVERY_VIEWS, isReference, isUserStop, recoveryGroups, recoveryResultCluster, recoverySteps, type RecoveryView } from './recoveryOverview';
import type { IncidentEvent } from './types';
import './recovery-workspace.css';

interface Props extends IncidentRangeFilter {
  events: IncidentEvent[];
  causeFilter?: string;
  filters?: ReactNode;
  pagination?: ReactNode;
  rangeError?: string;
  unavailable?: boolean;
  eventFilter?: string;
  resultFilter?: string;
  onSelect?: (event: IncidentEvent) => void;
}

function EventRow({ event, cluster, onSelect }: { event: IncidentEvent; cluster: string; onSelect?: Props['onSelect'] }) {
  const display = describeIncident(event, { recoverySummary: true });
  return <li className="recovery-flow-entry">
    <time dateTime={event.time}>{formatDateTime(event.time)}</time>
    <div className="recovery-flow-event">
      <div className="recovery-flow-event-title"><strong>{display.type}</strong></div>
      {!display.hideListReason && display.reason !== '—' && display.reason !== display.phase?.label && <p>{display.reason}</p>}
      <span className="recovery-flow-context">{cluster || '-'}</span>
    </div>
    {onSelect && <button type="button" className="incident-event-action" data-hold={event.type === 'recovery.held' || undefined}
      aria-label={`${event.id} ${event.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}`}
      onClick={() => onSelect(event)}>{event.type === 'recovery.held' ? '상세 조치' : '자세히 보기'}</button>}
  </li>;
}

function decisionGeneration(event: IncidentEvent, eventsById: ReadonlyMap<string, IncidentEvent>) {
  if (event.type === 'recovery.decided' && !isUserStop(event)) {
    const sourceId = event.sourceEventId || event.faultEventId || event.recoveryId;
    const source = sourceId ? eventsById.get(sourceId) : undefined;
    if (source?.generation != null && source.jobId === event.jobId) return source.generation;
  }
  return event.generation ?? null;
}

function GenerationEvents({ events, history, eventsById, sortOrder, onSelect }: {
  events: IncidentEvent[];
  history: IncidentEvent[];
  eventsById: ReadonlyMap<string, IncidentEvent>;
  sortOrder: 'newest' | 'oldest';
  onSelect?: Props['onSelect'];
}) {
  const groups = new Map<number | null, IncidentEvent[]>();
  for (const event of events) {
    const generation = decisionGeneration(event, eventsById);
    const entries = groups.get(generation);
    if (entries) entries.push(event);
    else groups.set(generation, [event]);
  }
  const orderedGroups = [...groups].sort(([a], [b]) => {
    if (a === null) return 1;
    if (b === null) return -1;
    return sortOrder === 'newest' ? b - a : a - b;
  });
  return orderedGroups.map(([generation, entries]) => {
    const label = generation === null ? '세대 미기록' : `세대 ${generation}`;
    return <section className="recovery-generation" key={generation ?? 'unknown'}>
      <h5>{label}</h5>
      <ol className="recovery-flow-timeline" aria-label={`${label} 사건`}>
        {entries.map(event => <EventRow key={event.id} event={event}
          cluster={recoveryResultCluster(event, history)} onSelect={onSelect} />)}
      </ol>
    </section>;
  });
}

export function RecoveryWorkspace({ events, causeFilter, filters, pagination, rangeError, unavailable, eventFilter, resultFilter, locationFilter, timeFrom, timeTo, jobFilter, onSelect }: Props) {
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [view, setView] = useState<RecoveryView>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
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
  const eventsForJob = selected?.events ?? [];
  const summaryCause = current && !isUserStop(current) ? causeLabels(eventsForJob).join(', ') : '';
  const eventsById = new Map(eventsForJob.map(event => [event.id, event]));
  const sorted = sortOrder === 'newest' ? [...eventsForJob].reverse() : eventsForJob;
  const activeEvents = sorted.filter(e => !isReference(e));
  const references = sorted.filter(isReference);
  const label = selected?.jobId || '작업 미연결';
  const statusLabel = selected?.statusLabel ?? RECOVERY_VIEWS.find(v => v.key === selected?.status)?.label;
  const summaryContext = current && <span className="recovery-summary-context">
    {current.generation == null ? '세대 미기록' : `세대 ${current.generation}`} · {current.cluster || '-'}
  </span>;
  const hasFlow = !rangeError && selected && current && display;
  return <div className="recovery-workspace">
    <div className="recovery-status-tabs" role="group" aria-label="복구 상태 필터">
      {RECOVERY_VIEWS.map(item => <button type="button" key={item.key} aria-pressed={view === item.key}
        aria-label={`${item.label} ${unavailable ? '조회 대기' : item.key === 'all' ? matching.length : matching.filter(g => g.status === item.key).length}`}
        onClick={() => setView(item.key)}>
        {item.label}<span>{unavailable ? '—' : item.key === 'all' ? matching.length : matching.filter(g => g.status === item.key).length}</span>
      </button>)}
    </div>
    {filters}
    {unavailable && <p className="recovery-workspace-scope">기록 조회 후 작업별 상태를 집계합니다.</p>}
    {groups.some(g => !g.jobId) && <p className="recovery-workspace-scope">작업 미연결 사건은 명시적인 연결 키로만 묶어 별도 집계합니다.</p>}
    {hasFlow ? <div className="recovery-workspace-split">
      <div className="recovery-job-sidebar">
       <nav className="recovery-job-list" aria-label="작업별 복구 목록" tabIndex={0}>
        {visible.map(group => <button type="button" key={group.key} aria-pressed={selected.key === group.key}
          aria-controls={`${id}-flow`} className="recovery-job-choice" data-status={group.status} onClick={() => setSelectedKey(group.key)}>
          <code>{group.jobId || '작업 미연결'}</code>
          <span className="recovery-overview-badge" data-status={group.status}>{group.statusLabel ?? RECOVERY_VIEWS.find(v => v.key === group.status)?.label}</span>
          <span className="recovery-job-sub">{group.current.generation == null ? '세대 미기록' : `세대 ${group.current.generation}`} · {group.current.cluster || '-'}</span>
          <span className="recovery-job-hint">{group.hint}</span>
          <time className="recovery-job-time" dateTime={group.current.time} title="현재 상태의 사건 발생 시각">
            {formatDateTime(group.current.time)}
          </time>
        </button>)}
       </nav>
       {pagination && <div className="recovery-job-pagination">{pagination}</div>}
      </div>
      <section className="recovery-flow-panel" id={`${id}-flow`} aria-label={`${label} 복구 흐름`}>
        <header className="recovery-flow-header"><h3>{label} 작업 복구 흐름</h3>
          <span className="recovery-overview-badge" data-status={selected.status}>{statusLabel}</span>
        </header>
        <div className="recovery-current-summary" data-status={selected.status}>
          <div className="recovery-summary-copy"><strong>{selected.hint}</strong>
          <div className="recovery-summary-result">
            <p>{display.reason !== '—' ? display.reason : selected.hint}</p>
            {summaryContext}
          </div>
          {summaryCause && <p className="recovery-summary-note">{summaryCause}</p>}
          {stalledSeconds && <p className="recovery-summary-note">학습 프로세스는 실행 중이지만, {stalledSeconds}초 동안 완료한 학습 단계(step)가 늘지 않았습니다.</p>}
          </div>
          <div className="recovery-summary-side">
            {onSelect && current.type === 'recovery.held' && <button type="button" className="incident-event-action" data-hold
              aria-label={`${label} 상세 조치`} onClick={() => onSelect(current)}>상세 조치</button>}
            <time className="recovery-summary-time" dateTime={current.time} title="현재 상태의 사건 발생 시각">
              {formatDateTime(current.time)}
            </time>
          </div>
        </div>
        <ol className="recovery-flow-steps" data-status={selected.status} aria-label="최근 복구 단계">
          {recoverySteps(current).map(step => <li key={step.label} data-state={step.state}>
            <strong>{step.label}</strong><span>{step.state === 'complete' ? '완료' : step.state === 'current' ? selected.status === 'attention' ? '확인 필요' : selected.status === 'running' ? '진행 중' : '기록 확인' : '확인 기록 없음'}</span>
          </li>)}
        </ol>
        <div className="recovery-flow-history-heading"><h4>사건 흐름</h4></div>
        <div className="recovery-history-toolbar">
          <select className="recovery-history-sort" aria-label="사건 흐름 정렬" value={sortOrder} onChange={e=>setSortOrder(e.target.value as 'newest'|'oldest')}><option value="newest">최신순</option><option value="oldest">오래된 순</option></select>
        </div>
        <div className="recovery-generations" role="region" aria-label={`${label} 사건 이력`}>
          <GenerationEvents key={selected.key} history={eventsForJob} eventsById={eventsById} events={activeEvents} sortOrder={sortOrder} onSelect={onSelect} />
        </div>
        {references.length > 0 && <details className="recovery-reference-events"><summary>연결·이전 세대·관찰 사건 {references.length}건</summary>
          <div className="recovery-generations">
            <GenerationEvents key={selected.key} history={eventsForJob} eventsById={eventsById} events={references} sortOrder={sortOrder} onSelect={onSelect} />
          </div>
        </details>}
      </section>
    </div> : <>
      {!unavailable && <p className="recovery-workspace-empty">선택한 상태와 조건에 해당하는 작업이 없습니다.</p>}
      {pagination}
    </>}
  </div>;
}
