import { WorkspaceSwitch } from '@/shared/ui/WorkspaceSwitch';
import { TrainingStats } from '@/features/training/TrainingStats';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { TopBar } from './shared/ui/TopBar';
import { LandingPage } from './features/landing/LandingPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { OperatorGate } from './features/auth/OperatorGate';
import { AdminPage } from '@/features/admin/AdminPage';
import { UserManagementPage } from '@/features/admin/UserManagementPage';
import { RecoveryCriteriaPage } from '@/features/admin/RecoveryCriteriaPage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Selector } from '@astryxdesign/core/Selector';
import { SideNav, SideNavItem } from '@astryxdesign/core/SideNav';
import { Table, TableSelectionToolbar, pixel, proportional, useTableSelection, useTableSelectionState } from '@astryxdesign/core/Table';
import { Heading, Text } from '@astryxdesign/core/Text';
import { ToastViewport, useToast } from '@astryxdesign/core/Toast';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useTheme } from '@/features/theme';
import { CreatePipeline, JOB_LIST_POLL_MS, RestartJobButton, RunPage, STATUS_LABEL, StopJobButton, UPLOAD_LABEL, UploadPage, UploadToasts, deleteJob, deleteJobs, errorMessage, isDeletable, isUploadActive, listJobs, runProgress, uiState, uploadStats, uploadUiState, useUploads, type Job, type PendingUpload } from '@/features/training';
import { formatBytes } from '@/features/training/lib/format';
import { PATHS, navigate, parseRoute, usePathname, type Route } from '@/shared/lib/router';
import { Icon } from '@/shared/ui/Icon';
import { ChipIcon, DocIcon, GridIcon } from '@/shared/ui/navIcons';
import { StateBadge } from '@/shared/ui/StateBadge';

// 목록 한 줄 = 실제 학습 또는 아직 S3로 올리는 중인 학습 (GPU-195). 업로드는 Backend가 201을 줘야 job id가 생긴다.
type Row = { id: string; name: string; strategy: string; finetune?: string; gpus: number } & ({ kind: 'job'; job: Job } | { kind: 'upload'; upload: PendingUpload });

const openRow = (r: Row) => navigate(r.kind === 'upload' ? PATHS.upload(r.upload.key) : PATHS.run(r.id));

function UploadProgress({ upload }: { upload: PendingUpload }) {
  const { percent } = uploadStats(upload, upload.updatedAt);
  const variant = upload.state === 'failed' ? 'error' : upload.state === 'cancelled' ? 'neutral' : 'accent';
  return <HStack gap={3} vAlign="center">
    <StackItem size="fill"><ProgressBar label={`${upload.summary.name} S3 업로드 진행률`} isLabelHidden value={percent} variant={variant} /></StackItem>
    <Text type="supporting" hasTabularNumbers textWrap="nowrap">{formatBytes(upload.loaded)} / {formatBytes(upload.total)}</Text>
  </HStack>;
}

// 목록의 진행 칸: 실제 step / 전체 step과 그 비율. step이 아직 없으면 비워 둔다.
function RowProgress({ job }: { job: Job }) {
  const p = job.progress;
  if (!p || p.totalSteps <= 0) return <Text color="secondary">-</Text>;
  const { percent } = runProgress(job);
  const state = uiState(job.status);
  const variant = state === 'SUCCEEDED' ? 'success' : state === 'FAILED' ? 'error' : state === 'RUNNING' ? 'accent' : 'neutral';
  return <HStack gap={3} vAlign="center">
    <StackItem size="fill"><ProgressBar label={`${job.name} 진행률`} isLabelHidden value={percent} variant={variant} /></StackItem>
    <Text type="supporting" hasTabularNumbers textWrap="nowrap">{p.step.toLocaleString()} / {p.totalSteps.toLocaleString()}</Text>
  </HStack>;
}

function Overview({ jobs, pending, listError, reload }: { jobs: Job[]; pending: PendingUpload[]; listError: string; reload: () => void }) {
  const count = (...statuses: Job['status'][]) => jobs.filter((j) => statuses.includes(j.status)).length;
  // 올리는 중인 학습을 맨 위에. 제출이 끝난(done) 업로드는 실제 학습 줄로 대신한다.
  const shown = useMemo(() => pending.filter((u) => u.state !== 'done'), [pending]);
  const rows: Row[] = useMemo(() => [
    ...shown.slice().reverse().map((u): Row => ({ kind: 'upload', id: `upload:${u.key}`, name: u.summary.name, strategy: u.summary.strategy, finetune: u.summary.finetune, gpus: u.summary.gpus, upload: u })),
    ...jobs.map((j): Row => ({ kind: 'job', id: j.id, name: j.name, strategy: j.strategy, finetune: j.finetune, gpus: j.gpus, job: j })),
  ], [shown, jobs]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [strategyFilter, setStrategyFilter] = useState('all');
  const [nameQuery, setNameQuery] = useState('');
  const filteredRows = useMemo(() => rows.filter(r => {
    const status = r.kind === 'job' ? r.job.status : r.upload.state === 'failed' ? 'FAILED' : r.upload.state === 'cancelled' ? 'CANCELLED' : 'UPLOADING';
    return (statusFilter === 'all' || status === statusFilter)
      && (strategyFilter === 'all' || r.strategy.toLowerCase() === strategyFilter)
      && r.name.toLocaleLowerCase().includes(nameQuery.trim().toLocaleLowerCase());
  }), [rows, statusFilter, strategyFilter, nameQuery]);
  const strategies = [...new Set(['ddp', 'fsdp', ...rows.map(r => r.strategy.toLowerCase())])].sort();
  const uploading = shown.filter((u) => isUploadActive(u.state)).length;

  // 선택 삭제 (GPU-196). 끝난 학습만 고를 수 있고, 진행 중인 학습은 체크박스가 꺼져 있다. 업로드 줄은 업로드 상세에서 취소 · 지운다.
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const visibleSelectedKeys = useMemo(() => new Set(filteredRows.filter(r => selectedKeys.has(r.id)).map(r => r.id)), [filteredRows, selectedKeys]);
  const clearSelection = () => setSelectedKeys(new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();
  const selectable = (r: Row) => r.kind === 'job';
  const enabled = (r: Row) => r.kind === 'job' && isDeletable(r.job.status);
  const { selectionConfig, selectionState } = useTableSelectionState<Row>({
    data: filteredRows, idKey: 'id', getIsItemSelectable: selectable, getIsItemEnabled: enabled, selectedKeys: visibleSelectedKeys, setSelectedKeys,
  });
  const selection = useTableSelection<Row>({ ...selectionConfig, getIsItemSelectable: selectable, getIsItemEnabled: enabled, getRowLabel: (r) => `${r.name} 선택` });
  const plugins = useMemo(() => ({ selection }), [selection]);
  const targets = jobs.filter((j) => visibleSelectedKeys.has(j.id) && isDeletable(j.status));
  const nameOf = (id: string) => jobs.find((j) => j.id === id)?.name ?? id;

  async function removeSelected() {
    setDeleting(true);
    const result = await deleteJobs(targets.map((j) => j.id), deleteJob);
    setDeleting(false);
    setConfirming(false);
    setSelectedKeys((prev) => new Set([...prev].filter((k) => !result.deleted.includes(k))));
    // 삭제 결과는 오른쪽 아래 토스트로 (GPU-302). 성공은 저절로 사라지고, 실패는 직접 닫는다.
    if (result.failed.length === 0) toast({ body: `학습 ${result.deleted.length}개를 삭제했습니다. 최종 모델과 체크포인트, 올린 파일을 S3에서 모두 지웠습니다.` });
    else toast({
      type: 'error',
      body: `${result.failed.length}개를 삭제하지 못했습니다${result.deleted.length > 0 ? ` (${result.deleted.length}개는 삭제함)` : ''}: ${result.failed.map((f) => `${nameOf(f.id)}: ${f.message}`).join(' · ')}`,
    });
    reload();
  }
  const columns = useMemo(() => [
    { key: 'name', align: 'center' as const, header: '학습 이름', width: proportional(2, { minWidth: 160 }), renderCell: (r: Row) => <Button label={r.name} variant="ghost" size="sm" onClick={() => openRow(r)} /> },
    { key: 'strategy', align: 'center' as const, header: '방식', width: pixel(128), renderCell: (r: Row) => <Text>{r.finetune === 'qlora' ? `${r.strategy.toUpperCase()} · QLoRA` : r.strategy.toUpperCase()}</Text> },
    { key: 'gpus', align: 'center' as const, header: '사용 GPU', width: pixel(96), renderCell: (r: Row) => <Text hasTabularNumbers>{r.gpus}개</Text> },
    { key: 'progress', align: 'center' as const, header: '진행', width: proportional(2, { minWidth: 200 }), renderCell: (r: Row) => r.kind === 'upload' ? <UploadProgress upload={r.upload} /> : <RowProgress job={r.job} /> },
    { key: 'status', align: 'center' as const, header: '상태', width: pixel(130), renderCell: (r: Row) => r.kind === 'upload' ? <StateBadge state={uploadUiState(r.upload.state)} label={UPLOAD_LABEL[r.upload.state]} /> : <StateBadge state={uiState(r.job.status)} label={STATUS_LABEL[r.job.status]} /> },
    { key: 'detail', header: '', width: pixel(220), align: 'end' as const, renderCell: (r: Row) => <div className="training-row-actions">
      {r.kind === 'job' && <StopJobButton job={r.job} onStopped={reload} />}
      {r.kind === 'job' && <RestartJobButton job={r.job} onRestarted={reload} />}
      <Button label={r.kind === 'upload' ? '업로드 보기' : '상세 보기'} aria-label={`${r.name} ${r.kind === 'upload' ? '업로드' : '상세'} 보기`} variant="secondary" size="sm" onClick={() => openRow(r)} />
    </div> },
  ], [reload]);

  return <><div className="training-overview-page">
    <header className="training-overview-header">
      <div className="training-overview-intro"><HStack gap={4} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            <Heading level={1}>다음 모델을 함께 만들어 볼까요?</Heading>
            <Text color="secondary">Hugging Face 모델과 학습 데이터를 등록하면 GPU 클러스터에서 실행할 수 있습니다.</Text>
          </VStack>
        </StackItem>
        <span className="training-new-action"><Button label="새 학습 만들기" variant="primary" icon={<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 4v16M4 12h16" /></svg>} onClick={() => navigate(PATHS.create)} /></span>
      </HStack></div>
    </header>
    <div className="training-overview-content">
      <VStack gap={6}>
        {listError && <Banner status="error" role="alert" title="학습 목록을 불러오지 못했습니다" description={listError} />}
        <TrainingStats total={rows.length} completed={count('SUCCEEDED')} active={count('QUEUED', 'ADMITTED', 'RUNNING', 'RECOVERING', 'STOPPING') + uploading} />
        <div className="training-list-section"><VStack gap={3}>
          <HStack vAlign="center"><StackItem size="fill"><Heading level={2}>내 학습</Heading></StackItem><Text type="supporting" hasTabularNumbers>총 {filteredRows.length}개{filteredRows.length !== rows.length ? ` / 전체 ${rows.length}개` : ''}{uploading > 0 ? ` · S3 업로드 중 ${uploading}개` : ''}</Text></HStack>
          {selectionState.hasSelection
            ? <TableSelectionToolbar selection={selectionState} label="선택한 학습" clearLabel="선택 해제" renderSelectionLabel={(n) => `${n}개 선택됨`}
              startContent={<Button label="선택 삭제" variant="destructive" size="sm" icon={<Icon name="cross" size={16} />} isDisabled={targets.length === 0} onClick={() => setConfirming(true)} />} />
            : <Text type="supporting">끝난 학습(성공 · 실패 · 중단됨)을 골라 삭제할 수 있습니다. 진행 중인 학습은 먼저 중단해야 합니다.</Text>}
          <div className="training-list-filters">
            <Selector label="상태" width={150} value={statusFilter} onChange={value => { setStatusFilter(value); clearSelection(); }} options={[{ value: 'all', label: '전체 상태' }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })), { value: 'UPLOADING', label: '업로드 중' }]} />
            <Selector label="방식" width={140} value={strategyFilter} onChange={value => { setStrategyFilter(value); clearSelection(); }} options={[{ value: 'all', label: '전체 방식' }, ...strategies.map(value => ({ value, label: value.toUpperCase() }))]} />
            <label className="training-name-filter"><span>학습 이름</span><input type="search" aria-label="학습 이름 검색" placeholder="학습 이름 검색" value={nameQuery} onChange={event => { setNameQuery(event.target.value); clearSelection(); }} /></label>
          </div>
          {filteredRows.length === 0 && rows.length > 0 && <Text color="secondary">조건에 맞는 학습이 없습니다.</Text>}
          <Card padding={0}>
            <Table<Row> data={filteredRows} columns={columns} idKey="id" density="balanced" hasHover plugins={plugins} />
          </Card>
        </VStack></div>
      </VStack>
    </div>
    </div>
    <AlertDialog
      isOpen={confirming}
      onOpenChange={(open) => { if (!deleting) setConfirming(open); }}
      title={`학습 ${targets.length}개를 영구 삭제할까요?`}
      description={`${targets.map((j) => j.name).join(', ')}의 학습 완료 모델과 모든 체크포인트, 올린 모델 · 데이터 · 학습 코드가 S3에서 모든 버전까지 지워집니다. 되돌릴 수 없습니다.`}
      cancelLabel="취소"
      actionLabel="영구 삭제"
      actionVariant="destructive"
      isActionLoading={deleting}
      onAction={() => { void removeSelected(); }}
    />
  </>;
}

// Training and administration have separate navigation menus.
function WorkspaceMenuItems({ route, goHome }: { route: Route; goHome: () => void }) {
  return <>
    <SideNavItem label="개요" icon={GridIcon} isSelected={route.name === 'list'} onClick={goHome} />
    <SideNavItem label="학습 실행" icon={ChipIcon} isSelected={['create', 'run', 'upload'].includes(route.name)} onClick={() => navigate(PATHS.create)} />
  </>;
}

export function App() {
  const [adminView, setAdminView] = useState<'gpu' | 'recovery' | 'criteria' | 'users'>('gpu');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [listError, setListError] = useState('');
  const route = parseRoute(usePathname());
  const { theme } = useTheme();
  const pending = useUploads();
  // 업로드가 끝나 학습이 만들어지면 목록을 바로 다시 읽는다.
  const submitted = pending.filter((u) => u.state === 'done').length;
  const goHome = useCallback(() => navigate(PATHS.list), []);
  const openJob = useCallback((id: string) => navigate(PATHS.run(id)), []);
  // 모르는 주소는 학습 목록 주소로 바꿔 둔다.
  useEffect(() => { if (route.name === 'list' && window.location.pathname !== PATHS.list) navigate(PATHS.list, { replace: true }); }, [route.name]);
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh((n) => n + 1), []);

  useEffect(() => {
    if (route.name !== 'list') return undefined;
    let live = true;
    const load = () => listJobs().then((items) => { if (live) { setJobs(items); setListError(''); } }).catch((e: unknown) => { if (live) setListError(errorMessage(e)); });
    void load();
    const timer = setInterval(() => { void load(); }, JOB_LIST_POLL_MS);
    return () => { live = false; clearInterval(timer); };
  }, [route.name, submitted, refresh]);

  if (route.name === 'landing') return <LandingPage />;

  if (route.name === 'login') return <OperatorGate login />;

  if (route.name === 'register') return <RegisterPage />;

  if (route.name === 'admin') {
    const adminSideNav = <SideNav aria-label="운영자 메뉴" footer={<VStack gap={3} paddingInline={2}><ThemeToggle /></VStack>}>
      <div className="workspace-menu-items">
        <SideNavItem label="장애복구 관리" icon={GridIcon} collapsible>
          <SideNavItem label="GPU 현황" isSelected={adminView === 'gpu'} onClick={() => setAdminView('gpu')} />
          <SideNavItem label="장애복구" isSelected={adminView === 'recovery'} onClick={() => setAdminView('recovery')} />
          <SideNavItem label="복구 판단 기준" isSelected={adminView === 'criteria'} onClick={() => setAdminView('criteria')} />
        </SideNavItem>
        <SideNavItem label="사용자 관리" icon={<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>} isSelected={adminView === 'users'} onClick={() => setAdminView('users')} />
        <SideNavItem label="API 문서" icon={DocIcon} endContent={<svg className="api-docs-external-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>} href="/swagger/" {...{ target: '_blank', rel: 'noreferrer' }} />
        <WorkspaceSwitch to="training" />
      </div>
    </SideNav>;
    return <Theme theme={neutralTheme} mode={theme}>
      <OperatorGate workspace><AppShell height="fill" className="admin-workspace-shell" sideNav={adminSideNav}>
        {adminView === 'users' ? <UserManagementPage /> : adminView === 'criteria' ? <RecoveryCriteriaPage /> : <AdminPage view={adminView} />}
      </AppShell></OperatorGate>
    </Theme>;
  }

  const sideNav = <SideNav
    aria-label="주 메뉴"
    
    footer={<VStack gap={3} paddingInline={2}>
      <ThemeToggle />
      
    </VStack>}>
    <div className="workspace-menu-items">
      <WorkspaceMenuItems route={route} goHome={goHome} />
      <WorkspaceSwitch to="admin" />
    </div>
  </SideNav>;

  return <Theme theme={neutralTheme} mode={theme}>
    {/* 학습 생성 · 삭제 · S3 업로드 알림은 오른쪽 아래 토스트로 (GPU-302) */}
    <ToastViewport position="bottomEnd">
    <UploadToasts onOpenJob={openJob} />
    <div className="training-workspace">
      <TopBar />
      <div className="training-workspace-content">
    <AppShell height="fill" sideNav={sideNav}>
      {route.name === 'create' ? <CreatePipeline onSubmitted={(key) => navigate(PATHS.upload(key))} onCancel={goHome} />
        // 업로드가 끝나 학습이 생기면 업로드 주소를 학습 주소로 바꾼다(뒤로 가기 = 목록).
        : route.name === 'upload' ? <UploadPage key={route.key} uploadKey={route.key} onBack={goHome} onCreated={(id) => navigate(PATHS.run(id), { replace: true })} />
          : route.name === 'run' ? <RunPage key={route.id} id={route.id} onBack={goHome} />
            : <Overview jobs={jobs} pending={pending} listError={listError} reload={reload} />}
    </AppShell>
      </div>
    </div>
    </ToastViewport>
  </Theme>;
}


