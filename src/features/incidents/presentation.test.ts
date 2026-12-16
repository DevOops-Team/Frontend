import { describeHold, heldReasonText } from './hold';
import { expect, it } from 'vitest';
import { describeIncident, matchesIncident, incidentRangeError, EVENT_FILTER_OPTIONS, RESULT_FILTER_OPTIONS } from './presentation';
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
 ['moveToOtherCluster','다른 클러스터로 이전'],
])('shows the controller decision %s and verified execution separately',(recoveryAction,label)=>{
 const display=summarize({...event,recoveryAction,recoveryState:'RECOVERED'});
 expect(display.type).toBe('복구 완료');
 expect(display.origin).toBe(label);
 expect(display.reason).toBe(`${label} · 학습 재개 확인 완료`);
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
 expect(display.origin).toBe('복구 종류 미기록');
 expect(display.reason).toContain('학습 재개 확인 완료');
});
it('preserves HOLD reasons instead of replacing them with a recovery summary',()=>{
 const display=summarize({...event,type:'recovery.held',phase:'HOLD',reason:'stage_timeout',recoveryAction:'HOLD',recoveryState:'HOLD'});
 expect(display.origin).toBe('복구 보류');
 expect(display.reason).not.toMatch(/^실행:/);
});
it('shows a submitted request as pending instead of completed',()=>{
 const display=summarize({...event,phase:'OLD_RUN_STOPPED',recoveryAction:'FENCE_AND_EVACUATE',recoveryState:'REQUESTED'});
 expect(display.reason).toBe('옛 실행 종료 확인 · 새 실행 제출 대기');
});

it('keeps original diagnostic text in the detail view',()=>{
 const display=describeIncident({...event,phase:'RECOVERED',reason:'verified placement, restore and first completed step',recoveryAction:'RETRY_GROUP',recoveryState:'RECOVERED'});
 expect(display.reason).toBe('배치·체크포인트 복원·첫 완료 step 확인');
});

it.each([
 ['user_cancelled_before_placement','사용자 취소','배치 전 취소'],
 ['user_stop_recorded_without_active_rr','사용자 중단','중단 기록 완료'],
])('describes %s as a user action instead of an unexecuted recovery',(reason,type,result)=>{
 const value={...event,phase:'IGNORED',recoveryState:'IGNORED',reason};
 for (const display of [summarize(value),describeIncident(value)]) {
  expect(display.type).toBe(type);
  expect(display.phase?.label).toBe(result);
  expect(display.origin).toBe('사용자 요청');
  expect(display.reason).toBe(result);
 }
});
it('does not relabel unrelated IGNORED decisions as user stops',()=>{
 const display=summarize({...event,phase:'IGNORED',reason:'related fault already recorded'});
 expect(display.type).toBe('복구 판정');
 expect(display.phase?.label).toBe('미실행');
 expect(display.origin).not.toMatch(/판정:/);
 expect(display.reason).not.toMatch(/실행:/);
});

it('matches displayed event and result on the same event, including user stop outcomes',()=>{
 const completed={...event,phase:'RECOVERED'};
 expect(matchesIncident(completed,'복구 완료','완료')).toBe(true);
 expect(matchesIncident(completed,'복구 보류','완료')).toBe(false);
 expect(matchesIncident(completed,'복구 판정','미실행')).toBe(false);
 expect(matchesIncident({...event,type:'recovery.held',phase:'RECEIVED'},'복구 보류','보류')).toBe(true);
 const stop={...event,phase:'IGNORED',reason:'user_stop_recorded_without_active_rr'};
 expect(matchesIncident(stop,'사용자 중단','중단 기록 완료')).toBe(true);
 expect(matchesIncident(stop,'복구 판정','미실행')).toBe(false);
 expect(EVENT_FILTER_OPTIONS.some(option=>option.value==='사용자 중단')).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value==='보류')).toBe(true);
 expect(new Set(RESULT_FILTER_OPTIONS.map(option=>option.value)).size).toBe(RESULT_FILTER_OPTIONS.length);
});

it('shows a linked stop request without claiming execution termination',()=>{
 const value={...event,phase:'IGNORED',recoveryState:'IGNORED',reason:'user_stop_linked_to_recovery'};
 for (const display of [summarize(value),describeIncident(value)]) {
  expect(display.type).toBe('사용자 중단');
  expect(display.phase?.label).toBe('중단 요청 연결');
  expect(display.origin).toBe('사용자 요청');
  expect(display.reason).toBe('진행 중인 복구에 사용자 중단 요청 연결');
 }
 expect(matchesIncident(value,'사용자 중단','중단 요청 연결')).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value==='중단 요청 연결')).toBe(true);
});

it('labels stop execution identity mismatch without assuming an older generation',()=>{
 const value={...event,phase:'STALE',recoveryState:'STALE',reason:'stop_execution_identity_mismatch'};
 for (const display of [summarize(value),describeIncident(value)]) {
  expect(display.type).toBe('사용자 중단 요청 확인');
  expect(display.phase?.label).toBe('실행 정보 불일치');
  expect(display.origin).toBe('사용자 요청');
  expect(display.reason).toBe('취소 사건의 세대·JobSet UID·클러스터가 현재 실행 기록과 일치하지 않음');
 }
 expect(matchesIncident(value,'사용자 중단 요청 확인','실행 정보 불일치')).toBe(true);
 expect(EVENT_FILTER_OPTIONS.some(option=>option.value==='사용자 중단 요청 확인')).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value==='실행 정보 불일치')).toBe(true);
 const unrelated=summarize({...value,reason:'generation mismatch'});
 expect(unrelated.type).toBe('복구 판정');
 expect(unrelated.phase?.label).toBe('이전 세대 사건');
});

it('filters exact clusters and inclusive KST time boundaries on the same event',()=>{
 const range={locationFilter:'eks-a',timeFrom:'2026-12-08T09:00:00',timeTo:'2026-12-08T09:10:00'};
 expect(matchesIncident({...event,time:'2026-12-08T00:00:00Z'},'','',range)).toBe(true);
 expect(matchesIncident({...event,time:'2026-12-08T00:10:00Z'},'','',range)).toBe(true);
 expect(matchesIncident({...event,time:'2026-12-07T23:59:59Z'},'','',range)).toBe(false);
 expect(matchesIncident({...event,time:'2026-12-08T00:10:01Z'},'','',range)).toBe(false);
 expect(matchesIncident({...event,cluster:'eks-b',time:'2026-12-08T00:05:00Z'},'','',range)).toBe(false);
 expect(matchesIncident({...event,time:'invalid'},'','',range)).toBe(false);
 expect(matchesIncident({...event,cluster:''},'','',{locationFilter:'__unrecorded__'})).toBe(true);
 expect(matchesIncident(event,'','',{locationFilter:'__unrecorded__'})).toBe(false);
 expect(matchesIncident({...event,time:'2026-12-08T00:11:00Z'},'','',{timeFrom:range.timeFrom})).toBe(true);
 expect(matchesIncident({...event,time:'2026-12-07T23:00:00Z'},'','',{timeTo:range.timeTo})).toBe(true);
 expect(incidentRangeError({timeFrom:range.timeTo,timeTo:range.timeFrom})).toContain('늦을 수 없습니다');
 expect(matchesIncident(event,'','',{timeFrom:range.timeTo,timeTo:range.timeFrom})).toBe(false);
});

it.each(['recovery.held','fault.held','recovery.decided'])('keeps unrecognized HOLD reasons visible for %s',type=>{
 const value={...event,type,phase:'HOLD',recoveryState:'HOLD',reason:'unmapped_hold_reason',message:'',origin:'unknown' as const};
 for(const display of [summarize(value),describeIncident(value)]) {
  expect(display.phase?.label).toBe('보류');
  expect(display.reason).toBe(heldReasonText('unmapped_hold_reason'));
  expect(display.origin).toBe('복구 보류');
 }
 expect(summarize({...value,reason:'',message:'fallback_hold_message'}).reason).toBe(heldReasonText('fallback_hold_message'));
 expect(summarize({...value,reason:'',message:type}).reason).toBe(heldReasonText('보류 사유 미기록'));
});

it.each([
 ['IGNORED','existing_recovery_linked','기존 복구에 연결됨'],
 ['STALE','execution_generation_superseded','이전 세대 사건'],
])('excludes resolved HOLD history from pending filter: %s', (state,reason,label) => {
 const value={...event,type:'recovery.held',phase:'HOLD',recoveryState:'HOLD',reason:'another recovery holds job lock',
   currentRecoveryState:state,currentRecoveryReason:reason};
 expect(describeIncident(value).phase?.label).toBe(label);
 expect(matchesIncident(value,'','보류')).toBe(false);
 expect(matchesIncident(value,'',label)).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value===label)).toBe(true);
});
it('keeps unverified lock conflicts pending',()=>{
 const value={...event,type:'recovery.held',phase:'HOLD',recoveryState:'HOLD',reason:'another recovery holds job lock'};
 expect(matchesIncident(value,'','보류')).toBe(true);
 expect(describeIncident(value).reason).toBe('기존 복구 진행으로 추가 복구 보류');
});
it('displays a new linked terminal decision separately from generic ignored',()=>{
 const value={...event,phase:'IGNORED',recoveryState:'IGNORED',reason:'existing_recovery_linked'};
 expect(matchesIncident(value,'','기존 복구에 연결됨')).toBe(true);
 expect(matchesIncident(value,'','미실행')).toBe(false);
});

it('labels explicit controller VPN incidents in both list and HOLD summary',()=>{
 const value={...event,type:'recovery.held',phase:'HOLD',recoveryState:'HOLD',reason:'collector_unhealthy',vpnIncident:true};
 expect(describeIncident(value).reason).toBe(heldReasonText('VPN 연결 단절'));
 expect(describeHold(value).label).toBe(heldReasonText('VPN 연결 단절'));
 expect(describeHold(value).description).toContain('이 기록만으로 학습 종료를 확정하지 않습니다');
});
it('never infers VPN from collector_unhealthy alone',()=>{
 const value={...event,type:'recovery.held',phase:'HOLD',reason:'collector_unhealthy'};
 expect(describeIncident(value).reason).toBe(heldReasonText('모니터링 수집 상태 확인 불가'));
 expect(describeHold(value).label).toBe(heldReasonText('모니터링 수집 상태 확인 불가'));
 expect(describeHold(value).description).toContain('이 사유만으로 VPN 단절이나 학습 종료를 뜻하지 않습니다');
});

it.each([false,true])('shows no-restart VPN hold closure as completed (summary=%s)', recoverySummary=>{
 const value={...event,phase:'IGNORED',recoveryState:'IGNORED',recoveryAction:'NONE',reason:'management_path_recovered_without_restart'};
 const result=describeIncident(value,{recoverySummary});
 expect(result.phase).toEqual({label:'완료',tone:'success'});
 expect(result.origin).toBe('VPN 복구');
 expect(result.reason).toBe('VPN 복구(재시작 없이 해제)');
 expect(matchesIncident(value,'','완료')).toBe(true);
 expect(matchesIncident(value,'','미실행')).toBe(false);
});
it('does not turn arbitrary ignored results or an unclosed VPN HOLD into completion',()=>{
 expect(describeIncident({...event,phase:'IGNORED',recoveryState:'IGNORED',reason:'vpn_recovery_evidence_invalid'}).phase?.label).toBe('미실행');
 expect(describeIncident({...event,type:'recovery.held',phase:'HOLD',recoveryState:'HOLD',reason:'management_path_recovered_without_restart'}).phase?.label).toBe('보류');
});
it.each(['eks-a/job|site|123','eks-a/job|site_recovered|123',undefined])('uses Data-confirmed normalization regardless of key %s',dedupKey=>{
 const value={...event,type:'fault.detected',source:'site',category:'site',suggestedAction:'none',class:'recovery',phase:'none',dedupKey};
 const result=describeIncident(value);
 expect(result.type).toBe('정상화');
 expect(result.phase?.label).toBe('정상화');
 expect(result.reason).toContain('HOLD 해제 여부는 복구 컨트롤러 결과');
 expect(matchesIncident(value,'정상화','정상화')).toBe(true);
 expect(matchesIncident(value,'장애 감지','')).toBe(false);
 expect(matchesIncident(value,'','완료')).toBe(false);
});
it.each([
 {class:'failure'}, {suggestedAction:'hold'}, {source:'node'}, {category:'network'},
])('does not infer normalization from a key or none alone: %j',changed=>{
 const value={...event,type:'fault.detected',source:'site',category:'site',suggestedAction:'none',class:'recovery',phase:'none',dedupKey:'eks-a/job|site_recovered|123',...changed};
 expect(describeIncident(value).type).toBe('장애 감지');
});
it('offers normalization as event and result filters',()=>{
 expect(EVENT_FILTER_OPTIONS.some(option=>option.value==='정상화')).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value==='정상화')).toBe(true);
});

it.each(['fault.detected','fault.reclassified'])('recognizes the actual classifier Kafka envelope source for %s',type=>{
 const value={...event,type,source:'classifier',category:'site',suggestedAction:'none',class:'recovery',phase:'none'};
 expect(describeIncident(value).type).toBe('정상화');
 expect(matchesIncident(value,'정상화','정상화')).toBe(true);
});

it.each([
 ['WAITING_FOR_STOP','옛 실행 종료'],
 ['OLD_RUN_STOPPED','새 JobSet 제출'],
 ['RESUMING','학습 재개'],
 ['HOLD','단계 미기록'],
])('includes the stopped stage in timeout list and detail labels: %s', (stage,label)=>{
 const value={...event,type:'recovery.held',recoveryState:'HOLD',phase:stage,reason:'stage_timeout'};
 const expected=label === '단계 미기록' ? '복구 확인 정보 부족 (단계 미기록)' : `${label} 단계의 복구 확인 정보 부족`;
 expect(describeIncident(value,{recoverySummary:true}).reason).toBe(heldReasonText(expected));
 expect(describeHold(value).label).toBe(heldReasonText(expected));
 expect(matchesIncident(value,'','보류')).toBe(true);
});

it.each([
 ['init_s3_access_denied','S3 접근 권한 오류 (403/AccessDenied)'],
 ['init_world_size_mismatch','학습 프로세스 수 설정 불일치'],
 ['init_s3_connection_failed','S3 연결 실패·시간 초과'],
 ['init_nontransient_unknown','학습 초기화 실패 · 재시도 불가 (상세 원인 미확인)'],
])('shows verified init cause %s in list and detail', (code,label)=>{
 const value={...event,type:'recovery.held',phase:'CKPT_INIT',recoveryState:'HOLD',reason:'init_non_transient_failure',initFailureCode:code};
 expect(describeIncident(value).reason).toBe(heldReasonText(label));
 expect(describeHold(value).label).toBe(heldReasonText(label));
 expect(describeHold({...value,reason:'classifier_hold'}).label).toBe(heldReasonText(label));
});
it('does not turn missing init evidence or timeout into an S3 permission claim',()=>{
 const value={...event,type:'recovery.held',phase:'CKPT_INIT',reason:'init_non_transient_failure'};
 expect(describeHold(value).label).toContain('상세 원인 미확인');
 expect(describeHold({...value,initFailureCode:'unknown'}).label).toContain('상세 원인 미확인');
 expect(describeHold({...value,reason:'stage_timeout',initFailureCode:'init_s3_access_denied'}).label).toContain('복구 확인 정보 부족');
});
it('uses a noun phrase for unresolved recovery locks',()=>{
 const value={...event,type:'recovery.held',phase:'HOLD',reason:'another recovery holds job lock'};
 expect(describeIncident(value).reason).toBe('기존 복구 진행으로 추가 복구 보류');
 expect(describeHold(value).label).toBe('기존 복구 진행으로 추가 복구 보류');
});

it('includes actual raw init error when no precise classification survived',()=>{
 const value={...event,type:'recovery.held',phase:'CKPT_INIT',reason:'init_non_transient_failure',initFailureCode:'init_nontransient_unknown',initDetail:{error:'403 Forbidden'},rawStatus:'available'};
 expect(describeIncident(value).reason).toBe('403 Forbidden로 인해 복구 작업 보류');
 expect(describeHold(value).label).toBe('403 Forbidden로 인해 복구 작업 보류');
});
it('keeps Korean reason endings readable',()=>{
 expect(heldReasonText('복구 확인 정보 부족')).toBe('복구 확인 정보 부족으로 인해 복구 작업 보류');
 expect(heldReasonText('VPN 연결 단절')).toBe('VPN 연결 단절로 인해 복구 작업 보류');
});

it('shows lifecycle results and descriptions using the same presentation as the admin list',()=>{
 const started={...event,type:'job.started',phase:'job.started'};
 expect(summarize(started)).toMatchObject({origin:'학습 실행',phase:{label:'시작됨'}});
 expect(EVENT_FILTER_OPTIONS.some(option=>option.value==='학습 시작')).toBe(true);
 expect(RESULT_FILTER_OPTIONS.some(option=>option.value==='시작됨')).toBe(true);
 expect(matchesIncident(started,'학습 시작','시작됨',{jobFilter:'job',locationFilter:'eks-a',timeFrom:'2026-12-07T09:00',timeTo:'2026-12-07T09:01'})).toBe(true);
 expect(matchesIncident(started,'','',{jobFilter:'other'})).toBe(false);
 expect(matchesIncident(started,'','완료')).toBe(false);
});

it('uses the known lock message instead of generic other in HOLD titles',()=>{
 const value={...event,type:'recovery.held',phase:'HOLD',reason:'other',message:'another recovery holds job lock'};
 expect(describeHold(value).label).toBe('기존 복구 진행으로 추가 복구 보류');
 expect(describeHold(value).description).toContain('복구 권한을 보유');
 expect(describeIncident(value).reason).toBe('기존 복구 진행으로 추가 복구 보류');
 expect(describeHold({...value,message:'different unknown error'}).label).toBe('보류 사유 확인 필요');
});

it('renders events without a reason without breaking the incident feed',()=>{
 const value={...event,message:'batch size too large'};
 Reflect.deleteProperty(value,'reason');
 expect(()=>describeIncident(value)).not.toThrow();
 expect(describeIncident(value).reason).toBe('batch size too large');
 const lock={...value,type:'recovery.held',phase:'HOLD',message:'another recovery holds job lock'};
 expect(describeHold(lock).label).toBe('기존 복구 진행으로 추가 복구 보류');
});
