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

export function IncidentTrainingLogs({ event }: { event: IncidentEvent }) {
  const [logs, setLogs] = useState<Logs>();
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

  if (!canQuery || logs?.status === 'disabled' || logs?.status === 'not_applicable') return null;

  return <section className="admin-hold-panel admin-incident-evidence" aria-label="학습 Pod 로그">
    <VStack gap={3}>
      <Heading level={3}>학습 Pod 로그</Heading>
      {!logs && <Text role="status" color="secondary">학습 Pod 로그를 불러오는 중입니다.</Text>}
      {logs?.status === 'unavailable' && <Text role="status" color="secondary">학습 Pod 로그를 불러오지 못했습니다.</Text>}
      {logs?.status === 'available' && <>
        {logs.start && logs.end && <Text color="secondary">
          {formatDateTime(logs.start)} ~ {formatDateTime(logs.end)} · 최신 100줄까지
        </Text>}
        {logs.lines.length > 0 ? <ol className="admin-incident-log-list" aria-label="Loki 로그">
          {logs.lines.map((line, index) => <li key={index}>
            <Text color="secondary">{formatDateTime(line.time)} · {line.cluster} · {line.pod} · {line.container}</Text>
            <pre>{line.message}</pre>
          </li>)}
        </ol> : <Text color="secondary">이 시간 범위에 수집된 학습 Pod 로그가 없습니다.</Text>}
      </>}
    </VStack>
  </section>;
}
