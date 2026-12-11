import { Fragment, useId, useState } from 'react';
import { formatDateTime } from '../training/lib/format';
import { groupIncidents } from './grouping';
import { describeIncident, matchesIncident, type IncidentRangeFilter } from './presentation';
import type { IncidentEvent } from './types';

function generationLabel(generation: number | null) {
  return generation == null ? '세대 미기록' : `세대 ${generation}`;
}

function EventAction({ event, onSelect }: { event: IncidentEvent; onSelect: (event: IncidentEvent) => void }) {
  const held = event.type === 'recovery.held';
  const label = held ? '상세 조치' : '자세히 보기';
  return <button type="button" className="incident-event-action" data-hold={held || undefined}
    aria-label={`${event.jobId || event.id} ${label}`} onClick={() => onSelect(event)}>{label}</button>;
}

function EventTime({ value }: { value: string }) {
  const [date, clock] = formatDateTime(value).split(' ');
  return <time className="incident-event-time" dateTime={value}>
    <span>{date}</span>{' '}<span>{clock}</span>
  </time>;
}

function EventResult({ phase }: { phase: ReturnType<typeof describeIncident>['phase'] }) {
  return phase && <span className="incident-event-result" data-tone={phase.tone}>{phase.label}</span>;
}

interface Props extends IncidentRangeFilter {
  events: IncidentEvent[];
  title: string;
  includeLifecycle?: boolean;
  eventFilter?: string;
  resultFilter?: string;
  onSelect?: (event: IncidentEvent) => void;
}

export function IncidentTable({ events, title, includeLifecycle, eventFilter, resultFilter, locationFilter, timeFrom, timeTo, jobFilter, onSelect }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const id = useId();
  const groups = groupIncidents(events, !includeLifecycle && Boolean(onSelect));

  function toggle(key: string) {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return <div className="incident-table-wrap admin-table-wrap" role="region" aria-label={title} tabIndex={0}>
    <table className="incident-table admin-table admin-incident-table" aria-label={title}>
      <thead><tr>
        {['작업·세대', '사건', '결과', '원인·사유', '위치', '발생 시각', ...(onSelect ? ['상세'] : [])]
          .map(label => <th key={label} scope="col" className={label === '상세' ? 'admin-table-action' : undefined}>{label}</th>)}
      </tr></thead>
      <tbody>{Array.from(groups, ([key, group]) => {
        const event = group.find(entry => matchesIncident(entry, eventFilter, resultFilter, {locationFilter,timeFrom,timeTo,jobFilter}));
        if (!event) return null;
        const groupLabel = event.jobId || '작업 미연결';
        const display = describeIncident(event, { recoverySummary: true });
        const grouped = group.length > 1;
        const isOpen = expanded.has(key);
        const timelineId = `${id}-${encodeURIComponent(key)}`;
        return <Fragment key={key}>
          <tr className="incident-summary-row" data-expanded={isOpen || undefined}>
            <th scope="row">
              {grouped ? <button className="incident-group-toggle" type="button"
                aria-label={`${groupLabel} 사건 ${group.length}건`} aria-expanded={isOpen}
                aria-controls={timelineId} onClick={() => toggle(key)}>
                <span className="incident-chevron" aria-hidden="true" />
                <span><code>{groupLabel}</code><span className="admin-table-secondary incident-group-meta">
                  {generationLabel(event.generation)} · {event.jobId ? '사건' : '연결된 사건'} {group.length}건
                </span></span>
              </button> : <><code>{event.jobId || '작업 미연결'}</code>
                <div className="admin-table-secondary">{generationLabel(event.generation)}</div></>}
            </th>
            <td><strong>{display.type}</strong></td>
            <td><EventResult phase={display.phase} /></td>
            <td className="admin-incident-reason">{!display.hideListReason && <>
              <strong>{display.origin}</strong><div className="admin-table-secondary">{display.reason}</div>
            </>}</td>
            <td>{display.location}{event.cluster && event.node &&
              <div className="admin-table-secondary">{event.node}</div>}</td>
            <td className="admin-numeric"><EventTime value={event.time} /></td>
            {onSelect && <td className="admin-table-action"><EventAction event={event} onSelect={onSelect} /></td>}
          </tr>
          {grouped && onSelect && <tr id={timelineId} className="incident-history-row" hidden={!isOpen}>
            <td colSpan={7}>
              {isOpen && <ol className="incident-job-timeline" aria-label={`${groupLabel} 사건 이력`}>
                {[...group].reverse().map(entry => {
                  const detail = describeIncident(entry, { recoverySummary: true });
                  return <li key={entry.id}>
                    <div className="incident-timeline-main">
                      <div className="incident-timeline-labels">
                        <span className="incident-generation">{generationLabel(entry.generation)}</span>
                        <strong>{detail.type}</strong>
                        <EventResult phase={detail.phase} />
                      </div>
                      {!detail.hideListReason && detail.reason !== '—' && <div className="incident-timeline-reason">{detail.reason}</div>}
                    </div>
                    <div className="incident-timeline-context">
                      <span>{detail.location}</span>
                      <EventTime value={entry.time} />
                    </div>
                    <EventAction event={entry} onSelect={onSelect} />
                  </li>;
                })}
              </ol>}
            </td>
          </tr>}
        </Fragment>;
      })}</tbody>
    </table>
  </div>;
}
