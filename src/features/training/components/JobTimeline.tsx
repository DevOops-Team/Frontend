import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { errorMessage, jobTimeline } from '../api';
import { formatDateTime } from '../lib/format';
import type { TimelineEntry, TimelineKind } from '../types';
import '@/features/incidents/incidents.css';
import './jobTimeline.css';

// 학습 중에는 30초마다 다시 읽는다. 사건은 분 단위로 드물게 생긴다.
export const TIMELINE_POLL_MS = 30_000;

const LABEL: Record<TimelineKind, string> = {
  started: '학습 시작',
  user_stopped: '사용자 중단',
  restart_requested: '다시 시작 요청',
  resumed: '재개',
  completed: '완료',
  failed: '학습 실패',
};

function detail(e: TimelineEntry): string {
  const parts: string[] = [];
  if (e.kind === 'resumed' && e.fromStep != null) parts.push(`step ${e.fromStep.toLocaleString('en-US')}부터`);
  if ((e.kind === 'started' || e.kind === 'resumed') && e.cluster) parts.push(e.cluster);
  if (e.kind === 'failed' && e.message) parts.push(e.message);
  return parts.join(' · ');
}

// 학습 화면 오른쪽 타임라인 (GPU-368): 시작 · 사용자 중단 · 다시 시작 요청 · 재개 · 완료 · 학습 실패만.
// 위에서 아래로 시간 오름차순: 오래된 사건이 먼저 보인다.
export function JobTimeline({ jobId, live }: { jobId: string; live: boolean }) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const got = await jobTimeline(jobId);
        if (!alive) return;
        setEntries(Array.isArray(got) ? [...got].sort((a, b) => Date.parse(a.time) - Date.parse(b.time)) : []);
        setError('');
      } catch (e) {
        if (alive) setError(errorMessage(e));
      }
      if (alive && live) timer = setTimeout(() => { void load(); }, TIMELINE_POLL_MS);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId, live]);

  return <Card padding={5}>
    <VStack gap={3}>
      <Heading level={2}>타임라인</Heading>
      {error && <Banner status="error" role="alert" title="타임라인을 불러오지 못했습니다" description={error} />}
      {!entries && !error && <Text color="secondary">기록을 불러오는 중입니다.</Text>}
      {entries && entries.length === 0 && <Text color="secondary">아직 기록이 없습니다.</Text>}
      {entries && entries.length > 0 && <ol className="incident-refusals run-event-timeline" aria-label="타임라인">
        {entries.map((e, i) => {
          const more = detail(e);
          return <li key={`${e.time}-${e.kind}-${i}`}>
            <Text><strong>{LABEL[e.kind] ?? e.kind}</strong></Text>
            <Text type="supporting" display="block">
              <time dateTime={e.time}>{formatDateTime(e.time)}</time> · 세대 {e.generation}
            </Text>
            {more && <Text display="block">{more}</Text>}
          </li>;
        })}
      </ol>}
    </VStack>
  </Card>;
}
