import { expect, it } from 'vitest';
import { groupIncidents } from './grouping';
import type { IncidentEvent } from './types';

const event = (id: string, changes: Partial<IncidentEvent> = {}): IncidentEvent => ({
 id,type:'fault.detected',time:'2026-12-07T00:00:00Z',generation:null,
 cluster:'eks-a',node:'node-a',source:'classifier',class:'failure',origin:'unknown',
 category:'infra',recoveryId:'',phase:'',reason:'',message:'',topic:'gpu.fault',suggestedAction:'',
 ...changes,
});
const members = (items: IncidentEvent[], enabled=true) =>
 [...groupIncidents(items,enabled).values()].map(group=>group.map(entry=>entry.id));

it('links an unassigned fault and result by exact source event ID without inventing a job',()=>{
 const held=event('h',{type:'recovery.held',sourceEventId:'f'});
 const fault=event('f');
 expect(members([held,fault])).toEqual([['h','f']]);
 expect(held.jobId).toBeUndefined();
 expect(fault.generation).toBeNull();
});
it('supports existing controller recovery IDs and explicit fault IDs',()=>{
 expect(members([event('h',{type:'recovery.held',recoveryId:'f'}),event('f')])).toEqual([['h','f']]);
 expect(members([event('h',{faultEventId:'f'}),event('f')])).toEqual([['h','f']]);
});
it('links exact dedup keys but never similar IDs',()=>{
 expect(members([event('a',{dedupKey:'same'}),event('b',{dedupKey:'same'})])).toEqual([['a','b']]);
 expect(members([event('a',{sourceEventId:'f'}),event('f-extra')])).toEqual([['a'],['f-extra']]);
});
it('never groups by matching cluster, node and timestamp alone',()=>{
 expect(members([event('a'),event('b')])).toEqual([['a'],['b']]);
});
it('does not combine different clusters or unknown cluster scope',()=>{
 expect(members([event('a',{dedupKey:'k'}),event('b',{dedupKey:'k',cluster:'eks-b'})])).toEqual([['a'],['b']]);
 expect(members([event('a',{dedupKey:'k',cluster:''}),event('b',{dedupKey:'k',cluster:''})])).toEqual([['a'],['b']]);
});
it('keeps job groups intact and does not assign unlinked events to them',()=>{
 expect(members([
 event('a',{jobId:'one',dedupKey:'k'}),event('b',{jobId:'one',cluster:'eks-b'}),
 event('c',{jobId:'two',dedupKey:'k'}),event('d',{sourceEventId:'a',dedupKey:'k'}),
 ])).toEqual([['a','b'],['c'],['d']]);
});
it('keeps full lifecycle views as individual rows',()=>{
 expect(members([event('a',{dedupKey:'k'}),event('b',{dedupKey:'k'})],false)).toEqual([['a'],['b']]);
});
it('keeps a referenced incident key when its earlier fault is loaded',()=>{
 const held=event('h',{type:'recovery.held',sourceEventId:'f',dedupKey:'k'});
 const before=[...groupIncidents([held],true).keys()][0];
 const after=[...groupIncidents([held,event('f',{dedupKey:'k'})],true).keys()][0];
 expect(after).toBe(before);
});
