import { useEffect, useState } from 'react';
import type { RecoveryGroup, RecoveryView } from './recoveryOverview';
import type { IncidentEvent } from './types';

export const RECOVERY_BATCH_SIZE = 100;
type Counts = Record<RecoveryView, number>;
type JobSummary = Omit<RecoveryGroup, 'hint' | 'events'>;

interface ResponseState<T> { url: string; data?: T; error?: string }

function useRecoveryRequest<T>(url: string, onUnsupported?: () => void, refreshKey?: number) {
  const [state, setState] = useState<ResponseState<T>>();
  useEffect(() => {
    if (!url) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch(url, { signal: request.signal });
        if (request.signal.aborted) return;
        if (response.status === 404 && onUnsupported) {
          onUnsupported();
          return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (request.signal.aborted) return;
        // During a rolling deployment the old API can return an incident page.
        if (onUnsupported && Array.isArray(payload.items) && !Array.isArray(payload.jobs)) {
          onUnsupported();
          return;
        }
        if (onUnsupported && !Array.isArray(payload.jobs)) throw new Error('작업 목록 응답 형식을 확인할 수 없습니다.');
        setState({ url, data: payload });
      } catch (error) {
        if (!request.signal.aborted) setState({ url, error: error instanceof Error ? error.message : '' });
      }
    })();
    return () => request.abort();
  }, [url, onUnsupported, refreshKey]);
  return state?.url === url ? state : undefined;
}

export function useRecoveryBatches(query: string | undefined, view: RecoveryView, offset: number, pageEnd: number, onUnsupported?: () => void, refreshKey?: number) {
  const base = query === undefined ? '' : `/api/admin/recovery-jobs?${query ? query + '&' : ''}`;
  const counts = useRecoveryRequest<{counts: Counts}>(base && `${base}view=counts`, undefined, refreshKey);
  const batchURL = (batchOffset: number) => base && `${base}view=jobs&status=${view}&offset=${batchOffset}`;
  const nextOffset = offset + RECOVERY_BATCH_SIZE;
  const crossesBoundary = Math.min(pageEnd, counts?.data?.counts?.[view] ?? pageEnd) > nextOffset;
  // Keep a batch in the same request slot when it becomes the first batch on the following page.
  const startsOnEvenBatch = offset % (2 * RECOVERY_BATCH_SIZE) === 0;
  const even = useRecoveryRequest<{jobs: JobSummary[]}>(startsOnEvenBatch ? batchURL(offset)
    : crossesBoundary ? batchURL(nextOffset) : '', onUnsupported, refreshKey);
  const odd = useRecoveryRequest<{jobs: JobSummary[]}>(!startsOnEvenBatch ? batchURL(offset)
    : crossesBoundary ? batchURL(nextOffset) : '', onUnsupported, refreshKey);
  const first = startsOnEvenBatch ? even : odd;
  const next = crossesBoundary ? (startsOnEvenBatch ? odd : even) : undefined;
  const firstJobs = first?.data?.jobs;
  const nextJobs = next?.data?.jobs;
  const jobs = firstJobs && (!crossesBoundary || nextJobs) ? [...firstJobs, ...(nextJobs ?? [])] : undefined;
  return { jobs, counts, jobsError: first?.error || next?.error,
    mayHaveMore: (nextJobs ?? firstJobs)?.length === RECOVERY_BATCH_SIZE };
}

export function useRecoveryHistory(key: string, refreshKey?: number) {
  return useRecoveryRequest<{items: IncidentEvent[]}>(key
    ? `/api/admin/recovery-jobs?view=history&key=${encodeURIComponent(key)}` : '', undefined, refreshKey);
}
