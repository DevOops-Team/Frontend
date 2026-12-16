import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { RecoveryWorkspace } from './RecoveryWorkspace';
import type { IncidentEvent } from './types';
function sample(changes: Partial<IncidentEvent> = {}): IncidentEvent {
 return {id:'event',type:'recovery.held',topic:'recovery.action',time:'2026-12-10T08:00:00Z',jobId:'job',generation:1,cluster:'eks-b',node:'',source:'recovery-controller',class:'recovery',origin:'platform',category:'',recoveryId:'rr1',phase:'RECEIVED',reason:'',message:'',suggestedAction:'',...changes};
}

afterEach(() => vi.unstubAllGlobals());

it('keeps the two panels mounted with skeletons while the batch and selected history load', async () => {
  const current = sample();
  let finishJobs!: (response: Response) => void;
  let finishHistory!: (response: Response) => void;
  const jobs = new Promise<Response>(resolve => { finishJobs = resolve; });
  const history = new Promise<Response>(resolve => { finishHistory = resolve; });
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.includes('view=jobs')) return jobs;
    if (url.includes('view=history')) return history;
    return Promise.resolve(Response.json({ counts: {all:5, attention:5, running:0, recovered:0, inactive:0} }));
  }));
  render(<RecoveryWorkspace events={[]} remoteQuery="" />);
  const sidebar = screen.getByRole('navigation', { name: '작업별 복구 목록' });
  expect(within(sidebar).getByRole('status', { name: /작업 목록을 불러오는 중/ })).toBeVisible();
  expect(screen.getByRole('region', { name: '작업 복구 흐름 불러오는 중' })).toBeVisible();
  await screen.findByRole('button', { name: '전체 5' });
  expect(sidebar.querySelectorAll('.recovery-job-choice')).toHaveLength(5);
  const rows = Array.from({ length: 5 }, (_, index) => {
    const jobId = index === 0 ? 'job' : `job${index}`;
    return { key:`job:${jobId}`, jobId, current:{ ...current, jobId }, status:'attention' };
  });
  await act(async () => finishJobs(Response.json({ jobs: rows })));
  expect(screen.getByRole('navigation', { name: '작업별 복구 목록' })).toBe(sidebar);
  expect(within(sidebar).getAllByRole('button')).toHaveLength(5);
  const timeline = screen.getByRole('region', { name: 'job 사건 이력' });
  expect(within(timeline).getByRole('status', { name: /선택한 작업의 이력을 불러오는 중/ })).toBeVisible();
  await act(async () => finishHistory(Response.json({ items:[current] })));
  expect(within(timeline).getByRole('list', { name: '세대 1 사건' })).toBeVisible();
  expect(within(timeline).queryByRole('status', { name: /선택한 작업의 이력을 불러오는 중/ })).not.toBeInTheDocument();
});

it.each([
  ['recovery.completed', 'RECOVERED', 'recovered'],
  ['recovery.decided', 'RESUMING', 'running'],
  ['recovery.held', 'HOLD', 'attention'],
  ['recovery.decided', 'REJECTED', 'inactive'],
])('uses the %s status for the progress colors', (type, phase, status) => {
  render(<RecoveryWorkspace events={[sample({ type, phase })]} />);
  expect(screen.getByRole('list', { name: '최근 복구 단계' })).toHaveAttribute('data-status', status);
});

it('keeps history-based filtering while showing only the current event cause', () => {
  render(<RecoveryWorkspace causeFilter="network" events={[
    sample({ id: 'vpn', type: 'fault.detected', vpnIncident: true }),
    sample({ id: 'done', generation: 2, time: '2026-12-10T08:20:00Z',
    type: 'recovery.decided', phase: 'RECOVERED', recoveryAction: 'FENCE_AND_EVACUATE',
    }),
  ]} />);
  const flow = within(screen.getByRole('region', { name: 'job 복구 흐름' }));
  expect(flow.getByText('미확정')).toBeVisible();
  expect(flow.queryByText('네트워크·VPN')).not.toBeInTheDocument();
  expect(flow.queryByText('클러스터 간 복구')).not.toBeInTheDocument();
});

it.each([
  { reason: 'vpn_management_path_down', label: '네트워크·VPN' },
  { reason: '', label: '미확정' },
])('summarizes the latest current-generation HOLD with cause $label', ({ reason, label }) => {
  render(<RecoveryWorkspace events={[
    sample({ id: 'earlier-hold', generation: 2, time: '2026-12-10T08:10:00Z',
      phase: 'HOLD', reason: 'config_mismatch' }),
    sample({ id: 'current-hold', generation: 2, time: '2026-12-10T08:15:00Z',
      phase: 'HOLD', category: 'network', reason, message: 'recovery.held' }),
    sample({ id: 'old-generation-hold', generation: 1, time: '2026-12-10T08:20:00Z',
      phase: 'HOLD', reason: 'config_mismatch' }),
  ]} />);
  const flow = screen.getByRole('region', { name: 'job 복구 흐름' });
  const summary = flow.querySelector('.recovery-current-summary')!;
  expect(summary.querySelector('.recovery-summary-note')).toHaveTextContent(new RegExp(`^${label}$`));
  expect(summary.querySelector('time')).toHaveAttribute('datetime', '2026-12-10T08:15:00Z');
  expect(summary).toHaveTextContent('세대 2');
  expect(summary).not.toHaveTextContent('학습·설정 오류');
});

it('filters a single count per task and changes the selected flow when a task is clicked', async () => {
  const user = userEvent.setup();
  render(<RecoveryWorkspace events={[sample(), sample({ id: 'done', jobId: 'done', type: 'recovery.completed', phase: 'RECOVERED' }), sample({ id: 'second-hold' })]} />);
  const tabs = within(screen.getByRole('group', { name: '복구 상태 필터' }));
  expect(tabs.getByRole('button', { name: '전체 2' })).toHaveAttribute('aria-pressed', 'true');
  expect(tabs.getByRole('button', { name: '확인 필요 1' })).toBeInTheDocument();
  await user.click(tabs.getByRole('button', { name: '복구 완료 1' }));
  expect(screen.getByRole('heading', { name: 'done 작업 복구 흐름' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: '작업별 복구 목록' })).queryByText('job')).not.toBeInTheDocument();
});
it('preserves the full task flow when an old HOLD matches the advanced filters', () => {
  render(<RecoveryWorkspace resultFilter="보류" events={[sample(), sample({ id: 'done', type: 'recovery.completed', generation: 2, phase: 'RECOVERED', time: '2026-12-10T08:10:00Z' })]} />);
  expect(screen.getByRole('button', { name: '복구 완료 1' })).toBeInTheDocument();
  const timeline = screen.getByRole('region', { name: 'job 사건 이력' });
  expect(within(timeline).getAllByRole('listitem')).toHaveLength(2);
});
it('separates reference events and explains the actual decision while keeping user stops in the flow', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  const hold = sample();
  render(<RecoveryWorkspace events={[
    hold,
    sample({ id: 'linked', type: 'recovery.decided', phase: 'IGNORED', reason: 'existing_recovery_linked' }),
    sample({ id: 'failed', type: 'job.failed', time: '2026-12-10T09:03:00Z' }),
    sample({ id: 'old', type: 'recovery.decided', phase: 'STALE', reason: 'execution_generation_superseded',
      sourceEventId: 'failed', time: '2026-12-10T09:04:00Z' }),
    sample({ id: 'placed', type: 'job.placed', generation: 2, time: '2026-12-10T09:00:00Z' }),
    sample({ id: 'stop', type: 'recovery.decided', phase: 'IGNORED', generation: 2,
      reason: 'user_stop_recorded_without_active_rr', time: '2026-12-10T09:05:00Z' }),
  ]} onSelect={onSelect} />);

  const flow = within(screen.getByRole('region', { name: 'job 사건 이력' }));
  const references = within(screen.getByRole('region', { name: '참고 사건' }));
  await user.click(flow.getByRole('button', { name: 'event 상세 조치' }));
  expect(onSelect).toHaveBeenCalledWith(hold);
  expect(flow.getByText('사용자 중단')).toBeVisible();
  expect(references.queryByText('사용자 중단')).not.toBeInTheDocument();
  expect(references.getByText('같은 세대의 장애를 이미 진행 중이던 복구에 연결했습니다. 새 복구는 시작하지 않았습니다.')).toBeVisible();
  expect(references.getByText('세대 2 실행이 확인된 뒤, 세대 1의 학습 실패(job.failed) 사건이 늦게 도착했습니다.')).toBeVisible();
  expect(references.getByRole('heading', { name: '참고 사건 2건' })).toBeInTheDocument();
});

it('shows events from every recovery of the selected job', () => {
  render(<RecoveryWorkspace events={[sample(), sample({ id: 'two', recoveryId: 'rr2' })]} />);
  expect(screen.queryByRole('combobox', { name: '복구 ID' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'job 사건 이력' })).getAllByRole('listitem')).toHaveLength(2);
});

it('hides repeated result text in event rows while keeping separate explanations', () => {
  render(<RecoveryWorkspace events={[
    sample({ id: 'stop', type: 'recovery.decided', phase: 'IGNORED', reason: 'user_stop_recorded_without_active_rr' }),
    sample({ id: 'failed', type: 'job.failed', message: 'trainer exited' }),
  ]} />);
  const history = screen.getByRole('region', { name: 'job 사건 이력' });
  expect(history).toHaveTextContent('사용자 중단');
  expect(history).not.toHaveTextContent('중단 기록 완료');
  expect(history).toHaveTextContent('trainer exited');
});

it.each(['job.cancelled', 'job.stopped'])('does not show a previous fault as the cause of %s', type => {
  render(<RecoveryWorkspace causeFilter="infra" events={[
    sample({ id: 'fault', type: 'fault.detected', category: 'infra' }),
    sample({ id: 'stop', type, generation: 2, time: '2026-12-10T08:04:10Z' }),
  ]} />);
  const flow = screen.getByRole('region', { name: 'job 복구 흐름' });
  expect(flow.querySelector('.recovery-current-summary')).not.toHaveTextContent('노드·인프라');
  expect(within(flow).getByRole('region', { name: 'job 사건 이력' })).toHaveTextContent('장애 감지');
});

it('groups a recovery decision by the original fault while keeping the resumed run in its own generation', () => {
  const decision = sample({ id: 'fault:result', type: 'recovery.decided', generation: 2,
    phase: 'RECOVERED', sourceEventId: 'fault', recoveryId: 'fault' });
  render(<RecoveryWorkspace events={[
    sample({ id: 'fault', type: 'fault.detected', generation: 1 }),
    decision,
    sample({ id: 'resumed', type: 'job.resumed', generation: 2, cluster: 'eks-a', recoveryId: 'fault' }),
  ]} />);

  const first = within(screen.getByRole('list', { name: '세대 1 사건' }));
  const second = within(screen.getByRole('list', { name: '세대 2 사건' }));
  const row = first.getByText('복구 완료').closest('li');
  expect(row?.querySelector('.recovery-flow-context')).toHaveTextContent(/^eks-a$/);
  expect(second.getByText('학습 재개')).toBeInTheDocument();
  expect(second.queryByText('복구 완료')).not.toBeInTheDocument();
});

it('shows the verified destination alone for a late recovery completion row', () => {
  render(<RecoveryWorkspace events={[
    sample({ id: 'placed', type: 'job.placed', generation: 2, cluster: 'eks-a', recoveryId: 'rr1' }),
    sample({ id: 'other-placement', type: 'job.placed', generation: 2, cluster: 'eks-c', recoveryId: 'other' }),
    sample({ id: 'stop', type: 'job.cancelled', generation: 2, cluster: 'eks-a', time: '2026-12-10T08:04:10Z' }),
    sample({ id: 'done', type: 'recovery.decided', phase: 'RECOVERED', generation: 2,
      cluster: 'eks-b', node: 'old-node', time: '2026-12-10T08:04:32Z' }),
  ]} />);
  const history = within(screen.getByRole('region', { name: 'job 사건 이력' }));
  const row = history.getByText('복구 완료').closest('li');
  expect(row?.querySelector('.recovery-flow-context')).toHaveTextContent(/^eks-a$/);
  const flow = screen.getByRole('region', { name: 'job 복구 흐름' });
  expect(flow.querySelector('.recovery-flow-header .recovery-overview-badge')).toHaveTextContent('사용자 취소');
  const jobs = screen.getByRole('navigation', { name: '작업별 복구 목록' });
  expect(within(jobs).getByTitle('현재 상태의 사건 발생 시각')).toHaveAttribute('datetime', '2026-12-10T08:04:10Z');
  expect(within(flow).getByTitle('현재 상태의 사건 발생 시각')).toHaveAttribute('datetime', '2026-12-10T08:04:10Z');
});

it('explains the reported stall duration in Korean and removes the generic attention notice', () => {
 render(<RecoveryWorkspace events={[sample({type:'fault.detected', phase:'', message:'train_current_step: no progress for 90s while trainer is running'})]} />);
 expect(screen.getByText('학습 프로세스는 실행 중이지만, 90초 동안 완료한 학습 단계(step)가 늘지 않았습니다.')).toBeInTheDocument();
 expect(screen.queryByText(/확인 필요는 학습 중단을 뜻하지 않습니다/)).not.toBeInTheDocument();
});

it('combines cause and current state without hiding the selected task history',async()=>{
 const events=[sample({id:'vpn',jobId:'vpn',type:'fault.detected',vpnIncident:true}),sample({id:'vpn-done',jobId:'vpn',type:'recovery.completed',phase:'RECOVERED',time:'2026-12-10T09:00:00Z'}),sample({id:'unknown',jobId:'unknown'}),sample({id:'s3',jobId:'s3',initFailureCode:'init_s3_access_denied'})];
 const {rerender}=render(<RecoveryWorkspace causeFilter="network" events={events}/>);
 expect(screen.getByRole('heading',{name:'vpn 작업 복구 흐름'})).toBeInTheDocument();
 expect(within(screen.getByRole('region',{name:'vpn 사건 이력'})).getAllByRole('listitem')).toHaveLength(2);
 await userEvent.click(screen.getByRole('button',{name:'확인 필요 0'}));
 expect(screen.queryByRole('heading',{name:'vpn 작업 복구 흐름'})).not.toBeInTheDocument();
 rerender(<RecoveryWorkspace causeFilter="unknown" events={events}/>);
 expect(screen.getByRole('heading',{name:'unknown 작업 복구 흐름'})).toBeInTheDocument();
 expect(screen.queryByRole('heading',{name:'vpn 작업 복구 흐름'})).not.toBeInTheDocument();
 rerender(<RecoveryWorkspace causeFilter="storage" events={events}/>);
 expect(screen.getByRole('heading',{name:'s3 작업 복구 흐름'})).toBeInTheDocument();
});

it('shows the latest event first without a sort selector', () => {
 render(<RecoveryWorkspace events={[sample({id:'old',message:'old-event'}),sample({id:'new',message:'new-event',time:'2026-12-10T09:00:00Z',type:'recovery.completed',phase:'RECOVERED'})]} />);
 const history=screen.getByRole('region',{name:'job 사건 이력'});
 expect(within(history).getAllByRole('listitem')[0].querySelector('time')).toHaveAttribute('datetime','2026-12-10T09:00:00Z');
 expect(screen.getByRole('button',{name:'복구 완료 1'})).toBeInTheDocument();
 expect(screen.queryByRole('combobox',{name:'사건 흐름 정렬'})).not.toBeInTheDocument();
 expect(screen.queryByRole('heading',{name:'사건 흐름'})).not.toBeInTheDocument();
});

it('shows every generation and keeps all events visible in newest-first order', () => {
  render(<RecoveryWorkspace events={[
    sample({ id: 'g1', generation: 1 }),
    sample({ id: 'g2', generation: 2, time: '2026-12-10T09:00:00Z' }),
    sample({ id: 'g1-later', generation: 1, time: '2026-12-10T10:00:00Z' }),
  ]} />);
  const history = screen.getByRole('region', { name: 'job 사건 이력' });
  expect(within(history).getAllByRole('heading').map(heading => heading.textContent)).toEqual(['복구 흐름', '세대 2', '세대 1']);
  expect(within(history).getAllByRole('list').map(list => list.getAttribute('aria-label'))).toEqual(['세대 2 사건', '세대 1 사건']);
  expect(within(history).getAllByRole('listitem')).toHaveLength(3);
  expect(history.querySelector('summary')).toBeNull();
  expect(within(within(history).getByRole('list', { name: '세대 1 사건' })).getAllByRole('listitem')[0].querySelector('time'))
    .toHaveAttribute('datetime', '2026-12-10T10:00:00Z');
});
