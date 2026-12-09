import { expect, it } from 'vitest';
import type { Checkpoint } from '../types';
import { orderCheckpoints } from './checkpointSort';
const checkpoint = (step:number, day:number): Checkpoint => ({generation:1,step,format:'ddp-pt',worldSize:2,sizeBytes:100,approvedAt:`2026-12-${String(day).padStart(2,'0')}T00:00:00Z`});
const items = [checkpoint(10,1),checkpoint(20,3),checkpoint(30,2),checkpoint(40,4)];
const points = [{step:10,loss:2},{step:20,loss:0},{step:30,loss:2}];
it('sorts by approval time without changing the original list',()=>{
 expect(orderCheckpoints(items,points,'recent','none').map(c=>c.step)).toEqual([40,20,30,10]);
 expect(orderCheckpoints(items,points,'oldest','none').map(c=>c.step)).toEqual([10,30,20,40]);
 expect(items.map(c=>c.step)).toEqual([10,20,30,40]);
});
it('sorts known loss ascending and uses time for ties, keeping missing loss last',()=>{
 expect(orderCheckpoints(items,points,'recent','asc').map(c=>c.step)).toEqual([20,30,10,40]);
});
it('sorts known loss descending and keeps missing loss last',()=>{
 expect(orderCheckpoints(items,points,'oldest','desc').map(c=>c.step)).toEqual([10,30,20,40]);
});
it('uses time when loss data has not arrived',()=>{
 expect(orderCheckpoints(items,[],'recent','asc').map(c=>c.step)).toEqual([40,20,30,10]);
});
