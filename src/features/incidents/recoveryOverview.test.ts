import { expect, it } from 'vitest';
import type { IncidentEvent } from './types';
import { recoveryGroups, recoverySteps } from './recoveryOverview';

export function sample(changes: Partial<IncidentEvent> = {}): IncidentEvent {
  return { id: 'event', type: 'recovery.held', topic: 'recovery.action', time: '2026-12-10T08:00:00Z',
    jobId: 'job', generation: 1, cluster: 'eks-b', node: '', source: 'recovery-controller', class: 'recovery',
    origin: 'platform', category: '', recoveryId: 'rr1', phase: 'RECEIVED', reason: '', message: '', suggestedAction: '', ...changes };
}

it('counts a task once across events and generations, choosing its latest execution', () => {
  const groups = recoveryGroups([sample(), sample({ id: 'done', generation: 2, type: 'recovery.decided', phase: 'RECOVERED', time: '2026-12-10T08:05:00Z' })]);
  expect(groups).toHaveLength(1);
  expect(groups[0].events).toHaveLength(2);
  expect(groups[0].status).toBe('recovered');
});
it('does not let a late IGNORED or STALE decision override a completed recovery', () => {
  for (const phase of ['IGNORED', 'STALE']) {
    const groups = recoveryGroups([sample({ id: 'done', type: 'recovery.decided', phase: 'RECOVERED', generation: 2 }),
      sample({ id: 'late', type: 'recovery.decided', phase, generation: 2, time: '2026-12-10T08:10:00Z' })]);
    expect(groups[0].status).toBe('recovered');
  }
});
it('uses a current snapshot instead of reopening a historical HOLD', () => {
  const group = recoveryGroups([sample({ currentRecoveryState: 'IGNORED', currentRecoveryReason: 'existing_recovery_linked' })])[0];
  expect(group.status).toBe('inactive');
});
it('classifies all four categories without calling an unconfirmed fault recovery-in-progress', () => {
  const items = [sample(), sample({ jobId: 'running', type: 'recovery.action', phase: 'REQUESTED' }),
    sample({ jobId: 'done', type: 'recovery.completed', phase: '' }), sample({ jobId: 'stop', type: 'job.cancelled' }),
    sample({ jobId: 'fault', type: 'fault.detected', phase: 'restart_in_place', suggestedAction: 'restart_in_place' })];
  expect(Object.fromEntries(recoveryGroups(items).map(g => [g.jobId, g.status]))).toEqual({
    job: 'attention', running: 'running', done: 'recovered', stop: 'inactive', fault: 'attention',
  });
});
it('does not guess an unlinked job from cluster, node or time', () => {
  const a = sample({ jobId: undefined, id: 'a', recoveryId: '' });
  const b = sample({ jobId: undefined, id: 'b', recoveryId: '' });
  expect(recoveryGroups([a, b])).toHaveLength(2);
  expect(recoveryGroups([a, { ...b, sourceEventId: 'a' }])).toHaveLength(1);
});
it('shows earlier progress without marking those checks complete while on HOLD', () => {
  expect(recoverySteps(sample({ phase: 'WAITING_FOR_STOP' })).map(s => s.state))
    .toEqual(['previous', 'current', 'unknown', 'unknown']);
  expect(recoverySteps(sample({ phase: 'NEW_RUN_SUBMITTED' })).map(s => s.state))
    .toEqual(['previous', 'previous', 'current', 'unknown']);
  expect(recoverySteps(sample({ type: 'recovery.completed', phase: 'RECOVERED' })).every(s => s.state === 'complete')).toBe(true);
});
it('a newly reported failure after completion is not hidden by the previous recovery', () => {
  const groups = recoveryGroups([sample({ type: 'recovery.completed', phase: 'RECOVERED', generation: 2 }),
    sample({ id: 'new', type: 'job.failed', phase: '', generation: 2, time: '2026-12-10T08:10:00Z' })]);
  expect(groups[0].status).toBe('attention');
});

it('does not classify healthy training lifecycle records as incidents needing attention',()=>{
 expect(recoveryGroups([sample({type:'job.started'}),sample({id:'step',type:'checkpoint.approved'})])).toHaveLength(0);
});
it('does not hide a fresh fault that follows a prior recovered generation',()=>{
 const groups=recoveryGroups([sample({type:'recovery.completed',phase:'RECOVERED',generation:2}),
 sample({id:'fault',type:'fault.detected',phase:'restart_in_place',suggestedAction:'restart_in_place',generation:2,time:'2026-12-10T09:00:00Z'})]);
 expect(groups[0].status).toBe('attention');
});
it('a linked decision retires the matching historical hold rather than reopening it',()=>{
 const hold=sample();
 const linked=sample({id:'linked',type:'recovery.decided',phase:'IGNORED',reason:'existing_recovery_linked',time:'2026-12-10T09:00:00Z'});
 expect(recoveryGroups([hold,linked])[0].status).toBe('inactive');
});
