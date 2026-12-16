import { useEffect, useState } from 'react';
import { VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import type { IncidentEvent } from '../incidents/types';
import { formatDateTime } from '../training/lib/format';

interface LogLine {
  time: string;
  cluster: string;
  pod: string;
  container: string;
  message: string;
}

interface Logs {
  status: 'available' | 'disabled' | 'not_applicable' | 'unavailable';
  start?: string;
  end?: string;
  lines: LogLine[];
}

async function copyLogText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // The local HTML preview can run without Clipboard API permission.
    }
  }
  const field = document.createElement('textarea');
  const focus = document.activeElement;
  field.value = text;
  field.readOnly = true;
  field.className = 'admin-visually-hidden';
  (focus?.closest('dialog') ?? document.body).append(field);
  field.select();
  try {
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
  } finally {
    field.remove();
    if (focus instanceof HTMLElement) focus.focus();
  }
}

export function IncidentTrainingLogs({ event }: { event: IncidentEvent }) {
  const [logs, setLogs] = useState<Logs>();
  const [copyResult, setCopyResult] = useState<{ success: boolean }>();
  const canQuery = Boolean(event.jobId) && event.generation != null && event.generation > 0;

  useEffect(() => {
    if (!canQuery) return;
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/admin/incidents/${encodeURIComponent(event.id)}/logs`, {
          signal: request.signal,
          credentials: 'same-origin',
        });
        if (response.status === 404) {
          if (!request.signal.aborted) setLogs({ status: 'not_applicable', lines: [] });
          return;
        }
        if (!response.ok) throw new Error('Log request failed');
        const result: Logs = await response.json();
        if (!request.signal.aborted) setLogs(result);
      } catch {
        if (!request.signal.aborted) setLogs({ status: 'unavailable', lines: [] });
      }
    }
    void load();
    return () => request.abort();
  }, [canQuery, event.id]);

  useEffect(() => {
    if (!copyResult) return;
    const timeout = window.setTimeout(() => setCopyResult(undefined), 3000);
    return () => window.clearTimeout(timeout);
  }, [copyResult]);

  if (!canQuery || logs?.status === 'disabled' || logs?.status === 'not_applicable') return null;

  const logText = logs?.status === 'available' ? logs.lines.map(line =>
    `${formatDateTime(line.time)} · ${line.cluster} · ${line.pod} · ${line.container}\n${line.message}`,
  ).join('\n\n') : '';
  async function copyLogs() {
    try {
      await copyLogText(logText);
      setCopyResult({ success: true });
    } catch {
      setCopyResult({ success: false });
    }
  }
  const copyLabel = copyResult?.success ? '복사 완료' : '로그 복사';

  return <section className="admin-hold-panel admin-incident-evidence" aria-label="학습 Pod 로그">
    <VStack gap={3}>
      <Heading level={3}>학습 Pod 로그</Heading>
      {!logs && <Text role="status" color="secondary">학습 Pod 로그를 불러오는 중입니다.</Text>}
      {logs?.status === 'unavailable' && <Text role="status" color="secondary">학습 Pod 로그를 불러오지 못했습니다.</Text>}
      {logs?.status === 'available' && <>
        {logs.start && logs.end && <Text color="secondary">
          {formatDateTime(logs.start)} ~ {formatDateTime(logs.end)} · 최신 100줄까지
        </Text>}
        {logs.lines.length > 0 ? <div className="admin-incident-log-panel">
          <div className="admin-incident-log-toolbar">
            <span role="status" className={copyResult?.success === false ? undefined : 'admin-visually-hidden'}>
              {copyResult?.success === true ? '로그 복사 완료' : copyResult ? '로그를 복사하지 못했습니다.' : ''}
            </span>
            <button type="button" className="admin-incident-log-copy" title={copyLabel} aria-label={copyLabel} onClick={() => void copyLogs()}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {copyResult?.success ? <path d="m5 12 4 4L19 6" /> : <>
                  <rect x="8" y="8" width="12" height="12" rx="2" />
                  <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                </>}
              </svg>
            </button>
          </div>
          <pre className="admin-incident-log-code" aria-label="Loki 로그" tabIndex={0}><code>{logText}</code></pre>
        </div> : <Text color="secondary">이 시간 범위에 수집된 학습 Pod 로그가 없습니다.</Text>}
      </>}
    </VStack>
  </section>;
}
