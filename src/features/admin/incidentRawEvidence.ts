import type { IncidentEvent } from '../incidents/types';

export function hasIncidentRawDetails(event: IncidentEvent) {
 return !['operation_error', 'api_attempts_exhausted'].includes((event.reason || '').toLowerCase())
  && event.rawStatus !== 'unavailable'
  && (event.raw != null || event.initDetail != null || Boolean(event.initReason?.trim()));
}
