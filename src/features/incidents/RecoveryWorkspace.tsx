import { causeLabel, matchesCause } from './causes';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { describeIncident, matchesIncident, type IncidentRangeFilter } from './presentation';
import { formatDateTime } from '../training/lib/format';
import { RECOVERY_VIEWS, classifyRecoveryEvent, isReference, isUserStop, recoveryGroups, recoveryResultCluster, recoveryState, recoverySteps, type RecoveryView } from './recoveryOverview';
import type { IncidentEvent } from './types';
import { RECOVERY_BATCH_SIZE, useRecoveryBatches, useRecoveryHistory } from './useRecoveryBatches';
import './recovery-workspace.css';

interface Props extends IncidentRangeFilter {
  events: IncidentEvent[];
  remoteQuery?: string;
  onUnsupported?: () => void;
  causeFilter?: string;
  filters?: ReactNode;
  rangeError?: string;
  unavailable?: boolean;
  eventFilter?: string;
  resultFilter?: string;
  onSelect?: (event: IncidentEvent) => void;
}

const JOBS_PER_PAGE = 10;

function observeSidebarHeight(sidebar: HTMLDivElement | null) {
  if (!sidebar) return;
  const updateHeight = () => {
    sidebar.style.setProperty('--recovery-sidebar-height', `${sidebar.offsetHeight}px`);
  };
  updateHeight();
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(updateHeight);
  observer.observe(sidebar);
  return () => observer.disconnect();
}

function RecoveryHistorySkeleton() {
  return <div className="recovery-history-skeleton" role="status" aria-label="선택한 작업의 이력을 불러오는 중입니다.">
    <div aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => <div className="recovery-skeleton-lines" key={index}>
        <Skeleton width="8rem" height={12} />
        <Skeleton width="55%" height={15} />
      </div>)}
    </div>
  </div>;
}

function RecoveryFlowSkeleton({ id }: { id: string }) {
  return <section className="recovery-flow-panel" id={id} aria-label="작업 복구 흐름 불러오는 중" aria-busy="true">
    <header className="recovery-flow-header" aria-hidden="true">
      <Skeleton width="10rem" height={20} />
      <Skeleton width="4rem" height={20} />
    </header>
    <div className="recovery-current-summary" aria-hidden="true">
      <div className="recovery-summary-copy recovery-skeleton-lines">
        <Skeleton width="45%" height={16} />
        <Skeleton width="70%" height={14} />
        <Skeleton width="25%" height={12} />
      </div>
    </div>
    <div className="recovery-flow-steps" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} height={26} />)}
    </div>
    <div className="recovery-history-section"><RecoveryHistorySkeleton /></div>
  </section>;
}

function referenceReason(event: IncidentEvent, latestExecution: number, original?: IncidentEvent) {
  const state = recoveryState(event);
  const reason = event.currentRecoveryReason || event.reason || event.message;
  if (reason === 'existing_recovery_linked') {
    return '같은 세대의 장애를 이미 진행 중이던 복구에 연결했습니다. 새 복구는 시작하지 않았습니다.';
  }
  if (reason === 'execution_generation_superseded') {
    const generation = original?.generation ?? event.generation;
    const type = original?.type ?? event.type;
    const previous = type === 'job.failed' ? '학습 실패(job.failed) 사건' : '사건';
    if (generation != null && latestExecution > generation) {
      return `세대 ${latestExecution} 실행이 확인된 뒤, 세대 ${generation}의 ${previous}이 늦게 도착했습니다.`;
    }
    return '이전 실행의 사건이 세대가 바뀐 뒤 도착해 새 복구를 시작하지 않았습니다.';
  }
  const explanation = describeIncident(event).reason;
  if (explanation !== '—' && explanation !== '미실행' && explanation !== '관찰만 수행') return explanation;
  if (state === 'STALE') return '현재 실행에 적용할 수 없는 사건이라 새 복구를 시작하지 않았습니다.';
  if (state === 'OBSERVED' || event.suggestedAction === 'none') return '신호를 기록했고 복구 조치는 실행하지 않았습니다.';
  return reason ? '새 복구를 시작하지 않았습니다. 자세히 보기에서 원본 사유를 확인할 수 있습니다.'
    : '새 복구를 시작하지 않았습니다. 구체적인 사유는 기록되지 않았습니다.';
}

function EventRow({ event, cluster, explanation, onSelect }: {
  event: IncidentEvent;
  cluster: string;
  explanation?: string;
  onSelect?: Props['onSelect'];
}) {
  const display = describeIncident(event, { recoverySummary: true });
  return <li className="recovery-flow-entry">
    <time dateTime={event.time}>{formatDateTime(event.time)}</time>
    <div className="recovery-flow-event">
      <div className="recovery-flow-event-title"><strong>{display.type}</strong></div>
      {explanation ? <p>{explanation}</p> : !display.hideListReason && display.reason !== '—' && display.reason !== display.phase?.label && <p>{display.reason}</p>}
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

function GenerationEvents({ events, history, eventsById, explain, onSelect }: {
  events: IncidentEvent[];
  history: IncidentEvent[];
  eventsById: ReadonlyMap<string, IncidentEvent>;
  explain?: (event: IncidentEvent) => string;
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
    return b - a;
  });
  return orderedGroups.map(([generation, entries]) => {
    const label = generation === null ? '세대 미기록' : `세대 ${generation}`;
    return <section className="recovery-generation" key={generation ?? 'unknown'}>
      <h5>{label}</h5>
      <ol className="recovery-flow-timeline" aria-label={`${label} 사건`}>
        {entries.map(event => <EventRow key={event.id} event={event}
          cluster={recoveryResultCluster(event, history)} explanation={explain?.(event)} onSelect={onSelect} />)}
      </ol>
    </section>;
  });
}

export function RecoveryWorkspace({ events, remoteQuery, onUnsupported, causeFilter, filters, rangeError, unavailable, eventFilter, resultFilter, locationFilter, timeFrom, timeTo, jobFilter, onSelect }: Props) {
  const [view, setView] = useState<RecoveryView>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const id = useId();
  const filterKey = JSON.stringify([view, remoteQuery, causeFilter, eventFilter, resultFilter, locationFilter, timeFrom, timeTo, jobFilter]);
  const [page, setPage] = useState({ filterKey, index: 0 });
  if (page.filterKey !== filterKey) {
    setPage({ filterKey, index: 0 });
    setSelectedKey(null);
  }
  const remote = remoteQuery !== undefined;
  const requestedPage = page.filterKey === filterKey ? page.index : 0;
  const [remoteRefresh, setRemoteRefresh] = useState(0);
  useEffect(() => {
    if (!remote || requestedPage !== 0) return;
    const interval = window.setInterval(() => {
      if (!document.hidden) setRemoteRefresh(refresh => refresh + 1);
    }, 20000);
    return () => window.clearInterval(interval);
  }, [remote, requestedPage]);
  const batchOffset = Math.floor(requestedPage * JOBS_PER_PAGE / RECOVERY_BATCH_SIZE) * RECOVERY_BATCH_SIZE;
  const groups = recoveryGroups(events);
  // Filters select a whole task; they never hide the other generations or
  // evidence needed to understand its recovery.
  const matching = groups.filter(group => matchesCause(group.events, causeFilter) && group.events.some(e => matchesIncident(e, eventFilter, resultFilter, { locationFilter, timeFrom, timeTo, jobFilter })));
  const visible = matching.filter(group => view === 'all' || group.status === view);
  const filterStatus = remote ? view : 'all';
  // The batch offset only changes when the screen advances beyond ten 10-job pages.
  const batch = useRecoveryBatches(rangeError ? undefined : remoteQuery, filterStatus, batchOffset, onUnsupported, remoteRefresh);
  const counts = batch.counts?.data?.counts;
  const pageCount = Math.ceil((remote ? counts?.[view] ?? 0 : visible.length) / JOBS_PER_PAGE);
  const pageIndex = remote ? requestedPage : Math.max(0, Math.min(requestedPage, pageCount - 1));
  const pageStart = pageIndex * JOBS_PER_PAGE - (remote ? batchOffset : 0);
  const currentPage = remote
    ? (batch.jobs?.data?.jobs ?? []).slice(pageStart, pageStart + JOBS_PER_PAGE)
       .map(job => ({ ...classifyRecoveryEvent(job.current), ...job, events: [] as IncidentEvent[] }))
    : visible.slice(pageStart, pageStart + JOBS_PER_PAGE);
  const selected = currentPage.find(group => group.key === selectedKey) || currentPage[0];
  const history = useRecoveryHistory(remote ? selected?.key ?? '' : '', remoteRefresh);
  const loadedHistory = history?.data?.items;
  const pageLabel = !remote || counts ? `${pageIndex + 1} / ${Math.max(pageCount, 1)}` : String(pageIndex + 1);
  const canAdvance = remote && !counts
    ? (batch.jobs?.data?.jobs.length ?? 0) > pageStart + JOBS_PER_PAGE || batch.jobs?.data?.jobs.length === RECOVERY_BATCH_SIZE
    : pageIndex + 1 < pageCount;
  const loadingJobs = remote && !rangeError && !batch.jobs?.data && !batch.jobs?.error;
  const skeletonCount = counts
    ? Math.min(JOBS_PER_PAGE, Math.max(0, counts[view] - pageIndex * JOBS_PER_PAGE))
    : JOBS_PER_PAGE;
  function navigatePage(index: number) {
    setSelectedKey(null);
    setPage({ filterKey, index });
  }
  const current = selected?.current;
  const stalledSeconds = current ? /train_current_step:\s*no progress for (\d+)s while trainer is running/i.exec([current.reason, current.message].filter(Boolean).join(' '))?.[1] : undefined;
  const eventsForJob = remote ? loadedHistory ?? [] : selected?.events ?? [];
  const historyLoading = remote && !loadedHistory && !history?.error;
  const displayCurrent = current && (eventsForJob.find(event => event.id === current.id) ?? current);
  const display = displayCurrent ? describeIncident(displayCurrent, { recoverySummary: true }) : null;
  const hold = current && (recoveryState(current) === 'HOLD' || current.type === 'fault.held');
  const missingHoldReason = hold && ![current.reason?.trim(), current.message?.trim()]
    .some(reason => reason && reason !== current.type && !['hold', 'other', '-', '—'].includes(reason.toLowerCase()));
  const summaryCause = current && !isUserStop(current)
    ? causeLabel(missingHoldReason ? undefined : current) : '';
  const eventsById = new Map(eventsForJob.map(event => [event.id, event]));
  const sorted = [...eventsForJob].reverse();
  const activeEvents = sorted.filter(e => !isReference(e));
  const references = sorted.filter(isReference);
  const latestExecution = eventsForJob.reduce((latest, event) =>
    ['job.placement', 'job.placed', 'job.admitted', 'job.started', 'job.resumed'].includes(event.type)
      ? Math.max(latest, event.generation ?? 0) : latest, 0);
  const label = selected?.jobId || '작업 미연결';
  const statusLabel = selected?.statusLabel ?? RECOVERY_VIEWS.find(v => v.key === selected?.status)?.label;
  const summaryContext = current && <span className="recovery-summary-context">
    {current.generation == null ? '세대 미기록' : `세대 ${current.generation}`} · {current.cluster || '-'}
  </span>;
  const hasFlow = !rangeError && selected && current && display;
  const countFor = (key: RecoveryView) => remote ? counts?.[key] : unavailable ? undefined
    : key === 'all' ? matching.length : matching.filter(group => group.status === key).length;
  return <div className="recovery-workspace">
    <div className="recovery-status-tabs" role="group" aria-label="복구 상태 필터">
      {RECOVERY_VIEWS.map(item => <button type="button" key={item.key} aria-pressed={view === item.key}
        aria-label={`${item.label} ${countFor(item.key) ?? '조회 대기'}`}
        onClick={() => { setView(item.key); setSelectedKey(null); }}>
        {item.label}<span>{countFor(item.key) ?? '—'}</span>
      </button>)}
    </div>
    {filters}
    {batch.jobs?.error && <p role="alert">작업 목록을 불러오지 못했습니다.</p>}
    {batch.counts?.error && <p role="status">상태별 건수를 불러오지 못했습니다.</p>}
    {unavailable && <p className="recovery-workspace-scope">기록 조회 후 작업별 상태를 집계합니다.</p>}
    {groups.some(g => !g.jobId) && <p className="recovery-workspace-scope">작업 미연결 사건은 명시적인 연결 키로만 묶어 별도 집계합니다.</p>}
    {(hasFlow || loadingJobs) ? <div className="recovery-workspace-split">
      <div ref={observeSidebarHeight} className="recovery-job-sidebar">
       <nav className="recovery-job-list" aria-label="작업별 복구 목록" aria-busy={loadingJobs}>
        {loadingJobs && <div className="recovery-job-skeletons" role="status" aria-label="작업 목록을 불러오는 중입니다.">
          {Array.from({ length: skeletonCount }, (_, index) =>
            <div aria-hidden="true" className="recovery-job-choice recovery-skeleton-lines" key={index}>
              <Skeleton width="45%" height={14} />
              <Skeleton width="65%" height={12} />
              <Skeleton width="55%" height={12} />
              <Skeleton width="80%" height={12} />
            </div>)}
        </div>}
        {currentPage.map(group => <button type="button" key={group.key} aria-pressed={selected?.key === group.key}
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
       <nav className="recovery-job-pagination" aria-label="복구 작업 목록 페이지">
        <button type="button" aria-label="이전 페이지" disabled={loadingJobs || pageIndex === 0} onClick={() => navigatePage(pageIndex - 1)}>
         <span aria-hidden="true">‹</span>
        </button>
        <span role="status" aria-label={`${pageLabel} 페이지`}>{pageLabel}</span>
        <button type="button" aria-label="다음 페이지" disabled={loadingJobs || !canAdvance} onClick={() => navigatePage(pageIndex + 1)}>
         <span aria-hidden="true">›</span>
        </button>
       </nav>
      </div>
      {hasFlow ? <section className="recovery-flow-panel" id={`${id}-flow`} aria-label={`${label} 복구 흐름`}>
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
        <section className="recovery-history-section" aria-label={`${label} 사건 이력`}>
          <h4>복구 흐름</h4>
          {historyLoading && <RecoveryHistorySkeleton />}
          {history?.error && <p role="alert">선택한 작업의 이력을 불러오지 못했습니다.</p>}
          <div className="recovery-generations">
            <GenerationEvents key={selected.key} history={eventsForJob} eventsById={eventsById} events={activeEvents} onSelect={onSelect} />
          </div>
        </section>
        {references.length > 0 && <section className="recovery-history-section" aria-label="참고 사건">
          <h4>참고 사건 <span>{references.length}건</span></h4>
          <div className="recovery-generations">
            <GenerationEvents key={selected.key} history={eventsForJob} eventsById={eventsById} events={references}
              explain={event => referenceReason(event, latestExecution, eventsById.get(event.sourceEventId || event.faultEventId || ''))}
              onSelect={onSelect} />
          </div>
        </section>}
      </section> : <RecoveryFlowSkeleton id={`${id}-flow`} />}
    </div> : <>
      {!unavailable && !loadingJobs && !batch.jobs?.error && <p className="recovery-workspace-empty">선택한 상태와 조건에 해당하는 작업이 없습니다.</p>}
    </>}
  </div>;
}
