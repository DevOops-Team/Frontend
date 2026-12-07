import type { IncidentEvent } from './types';

function keyValue(value: string | undefined): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 512 && value === value.trim();
}

function links(event: IncidentEvent) {
  const result = new Set<string>();
  if (keyValue(event.id)) result.add('event:' + event.id);
  for (const reference of [event.sourceEventId, event.faultEventId]) {
    if (keyValue(reference)) result.add('event:' + reference);
  }
  if (keyValue(event.recoveryId)) {
    result.add('recovery:' + event.recoveryId);
    // Controller recovery IDs name the input event. This is an exact ID match,
    // never a suffix/date/node heuristic.
    if (event.type.startsWith('recovery.')) result.add('event:' + event.recoveryId);
  }
  if (keyValue(event.dedupKey)) result.add('dedup:' + event.dedupKey);
  return [...result];
}

export function groupIncidents(events: IncidentEvent[], enabled: boolean) {
  const parents = events.map((_, index) => index);
  const find = (index: number): number => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  const seen = new Map<string, number>();
  if (enabled) {
    events.forEach((event, index) => {
      // Keep job groups intact; linking an unknown incident never assigns a job.
      if (event.jobId || !keyValue(event.cluster)) return;
      for (const link of links(event)) {
        const scoped = JSON.stringify([event.cluster, link]);
        const prior = seen.get(scoped);
        if (prior === undefined) seen.set(scoped, index);
        else parents[find(index)] = find(prior);
      }
    });
  }
  const roots = new Map<number, string[]>();
  if (enabled) events.forEach((event, index) => {
    if (!event.jobId && keyValue(event.cluster)) {
      const root = find(index);
      const tokens = roots.get(root);
      if (tokens) tokens.push(...links(event));
      else roots.set(root, links(event));
    }
  });
  const keys = new Map<number, string>();
  for (const [root, tokens] of roots) {
    keys.set(root, tokens.length ? JSON.stringify(['incident', events[root].cluster, [...new Set(tokens)].sort()[0]]) : 'isolated:' + root);
  }
  const groups = new Map<string, IncidentEvent[]>();
  events.forEach((event, index) => {
    const linked = enabled ? keys.get(find(index)) : undefined;
    const key = enabled && event.jobId ? 'job:' + event.jobId : linked ?? 'event:' + event.id;
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  });
  return groups;
}
