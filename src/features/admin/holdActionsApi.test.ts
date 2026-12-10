import { afterEach, expect, it, vi } from 'vitest';
import { getCurrentHold } from './holdActionsApi';
afterEach(() => vi.unstubAllGlobals());
const snapshot = { sourceEventId:'source', jobId:'job', generation:2, state:'HOLD', holdRecordedAt:1, reasonCode:'unclassified_job_failure', availableActions:['recheck_fault','recheck_init','recheck_placement','other'] };
it('accepts Data 023 classifier publication without inventing a required new event ID', async () => {
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,latestRequest:{requestId:'r',action:'recheck_fault',handler:'classifier',state:'completed',resultCode:'published',outcome:'new_fault_event',retryable:false}})));
 const result=await getCurrentHold('source',new AbortController().signal);
 expect(result.availableActions).toEqual(['recheck_fault']);
 expect(result.latestRequest?.outcome).toBe('new_fault_event');
 expect(result.latestRequest?.newEventId).toBeUndefined();
});
it.each([
 {action:'recheck_fault',handler:'controller',state:'completed',resultCode:'published',outcome:'new_fault_event',retryable:false},
 {action:'recheck_fault',handler:'classifier',state:'completed',resultCode:'published',outcome:'COMPLETED',retryable:false},
 {action:'recheck_init',handler:'controller',state:'published'},
 {action:'recheck_after_repair',handler:'controller',state:'completed',outcome:'completed'},
 {action:'recheck_fault',state:'published'},
])('fails closed instead of dropping an invalid receipt and unlocking actions: %j',async(receipt)=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,latestRequest:{requestId:'r',...receipt}})));
 await expect(getCurrentHold('source',new AbortController().signal)).rejects.toThrow('계약');
});

it('accepts VPN controller receipts but rejects classifier receipts for the same action',async()=>{
 const receipt={requestId:'vpn-request',action:'recheck_vpn',handler:'controller',state:'consumed',outcome:'consumed',resultCode:'still_down'};
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,availableActions:['recheck_vpn'],latestRequest:receipt})));
 const status=await getCurrentHold('source',new AbortController().signal);
 expect(status.latestRequest?.action).toBe('recheck_vpn');
 expect(status.latestRequest?.resultCode).toBe('still_down');
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,latestRequest:{...receipt,handler:'classifier'}})));
 await expect(getCurrentHold('source',new AbortController().signal)).rejects.toThrow('계약');
});
