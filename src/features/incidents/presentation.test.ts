import { expect, it } from 'vitest';
import { describeIncident } from './presentation';
import type { IncidentEvent } from './types';

const summarize = (value: IncidentEvent) => describeIncident(value, { recoverySummary: true });

const event: IncidentEvent = {
 id:'e',type:'recovery.decided',time:'2026-12-07T00:00:00Z',jobId:'job',generation:2,
 cluster:'eks-a',node:'',source:'recovery-controller',class:'recovery',origin:'unknown',
 category:'',recoveryId:'r',phase:'RESUMING',reason:'',message:'',topic:'recovery.decisions',suggestedAction:'',
};
it.each([
 ['RETRY_GROUP','학습 그룹 재시작'],
 ['QUARANTINE_AND_RETRY','문제 노드 제외 후 재배치'],
 ['FENCE_AND_EVACUATE','다른 클러스터로 대피'],
])('shows the controller decision %s and verified execution separately',(recoveryAction,label)=>{
 const display=summarize({...event,recoveryAction,recoveryState:'RECOVERED'});
 expect(display.origin).toBe('판정: '+label);
 expect(display.reason).toBe('실행: 복원 후 학습 재개 확인 완료');
 expect(display.phase?.label).toBe('완료');
 expect(display.hideListReason).toBe(false);
});
it.each(['IGNORED','STALE','REJECTED'])('does not describe %s as executed',recoveryState=>{
 const display=summarize({...event,recoveryAction:'RETRY_GROUP',recoveryState});
 expect(display.reason).toContain('미실행');
 expect(display.reason).not.toContain('확인 완료');
});
it('does not infer a missing controller action from classifier suggestions',()=>{
 const display=summarize({...event,suggestedAction:'isolate_migrate',phase:'RECOVERED'});
 expect(display.origin).toBe('판정: 복구 종류 미기록');
 expect(display.reason).toContain('학습 재개 확인 완료');
});
it('preserves HOLD reasons instead of replacing them with a recovery summary',()=>{
 const display=summarize({...event,type:'recovery.held',phase:'HOLD',reason:'stage_timeout',recoveryAction:'HOLD',recoveryState:'HOLD'});
 expect(display.origin).toBe('미확정');
 expect(display.reason).not.toMatch(/^실행:/);
});
it('shows a submitted request as pending instead of completed',()=>{
 const display=summarize({...event,phase:'OLD_RUN_STOPPED',recoveryAction:'FENCE_AND_EVACUATE',recoveryState:'REQUESTED'});
 expect(display.reason).toBe('실행: 옛 실행 종료 확인 · 새 실행 제출 대기');
});

it('keeps original diagnostic text in the detail view',()=>{
 const display=describeIncident({...event,phase:'RECOVERED',reason:'verified placement, restore and first completed step',recoveryAction:'RETRY_GROUP',recoveryState:'RECOVERED'});
 expect(display.reason).toBe('배치·체크포인트 복원·첫 완료 step 확인');
});
