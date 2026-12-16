import type { IncidentEvent } from './types';

export const CAUSE_OPTIONS = [
 {value:'',label:'전체'}, {value:'gpu',label:'GPU'}, {value:'infra',label:'노드·인프라'},
 {value:'network',label:'네트워크·VPN'}, {value:'storage',label:'저장소·S3'},
 {value:'app',label:'학습·설정 오류'}, {value:'unknown',label:'미확정'},
];
// Use explicit classifier fields and recognized init codes, never free-text guesses.
export function incidentCause(event: IncidentEvent): string {
 if (event.initFailureCode?.startsWith('init_s3_')) return 'storage';
 if (['init_config_mismatch','init_invalid_config'].includes(event.initFailureCode || '') || event.reason === 'config_mismatch') return 'app';
 if (event.vpnIncident || event.reason === 'vpn_management_path_down') return 'network';
 for (const value of [event.category, event.source]) {
  if (['gpu'].includes(value)) return 'gpu';
  if (['network','vpn'].includes(value)) return 'network';
  if (['storage','s3'].includes(value)) return 'storage';
  if (['app','config','training'].includes(value)) return 'app';
 }
 if (['infra','node'].includes(event.category) || event.source === 'node') return 'infra';
 return 'unknown';
}
function knownCauses(events: IncidentEvent[]) {
 return new Set(events.map(incidentCause).filter(value => value !== 'unknown'));
}

export function causeLabels(events: IncidentEvent[]) {
 const known = knownCauses(events);
 return CAUSE_OPTIONS.filter(({ value }) => value === 'unknown' ? known.size === 0 : known.has(value))
  .map(({ label }) => label);
}

export function matchesCause(events: IncidentEvent[], filter = '') {
 if (!filter) return true;
 const known = knownCauses(events);
 return filter === 'unknown' ? known.size === 0 : known.has(filter);
}
