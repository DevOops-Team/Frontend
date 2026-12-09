import './runOverview.css';
import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { HStack, Layout, LayoutContent, StackItem, VStack } from '@astryxdesign/core/Layout';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Step, Stepper } from '@astryxdesign/core/Stepper';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Icon } from '@/shared/ui/Icon';
import { StateBadge } from '@/shared/ui/StateBadge';
import { JOB_DETAIL_POLL_MS, detailPollDelay, errorMessage, getJob, jobFile, jobFiles } from '../api';
import { formatDuration } from '../lib/upload';
import { STATUS_LABEL, runProgress, stepsPerEpoch, uiState } from '../lib/progress';
import type { Job, JobFile } from '../types';
import { FileList } from './FileList';
import { CheckpointPanel } from './Checkpoints';
import { LossChart } from './LossChart';
import { useCheckpoints, useLossHistory } from './runData';
import { checkpointKey } from '../lib/lossChart';
import { RestartJobButton } from './RestartJob';
import { StopJobButton } from './StopJob';
import { TrainedModelPanel } from './TrainedModel';
import { JobTimeline } from './JobTimeline';

export function RunOverview({ job, files, onBack, onChanged }: { job: Job; files: JobFile[]; onBack: () => void; onChanged?: () => void }) {
  const progress = runProgress(job);
  const state = uiState(job.status);
  const p = job.progress;
  // 인프라 진단 원문은 Admin에서 보고, 사용자 오류는 오른쪽 타임라인에서 확인한다.
  const failure = job.status === 'FAILED' ? '학습을 완료하지 못했습니다. 확인된 사용자 거절 사유는 타임라인에서 볼 수 있습니다.' : undefined;
  const cfg = job.config;
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isWide = useMediaQuery('(min-width: 1100px)');
  const stageStatus = (st: string) => st === 'done' ? 'success' as const : st === 'error' ? 'error' as const : st === 'active' ? 'accent' as const : undefined;

  // 진행 카드 아래: 1열 loss 이동평균 그래프, 2열 Step · 마지막 체크포인트 · 클러스터 (GPU-367). 좁으면 위아래로.
  const twoColumns = useMediaQuery('(min-width: 900px)');
  const live = job.status !== 'SUCCEEDED' && job.status !== 'CANCELLED' && job.status !== 'FAILED';
  // 오른쪽 타임라인: 시작 · 사용자 중단 · 다시 시작 요청 · 재개 · 완료 · 학습 실패 (GPU-368)
  const history = <JobTimeline jobId={job.id} live={live} />;
  // 중간 체크포인트 (GPU-369): 그래프 눈금과 목록 어느 쪽에서 골라도 같은 체크포인트가 선택된다.
  const loss = useLossHistory(job.id, live);
  const ckpts = useCheckpoints(job.id, live);
  const [picked, setPicked] = useState<{ jobId: string; key: string } | null>(null);
  const selected = picked?.jobId === job.id ? ckpts.list?.find((c) => checkpointKey(c) === picked.key) ?? null : null;
  const select = (c: Parameters<typeof checkpointKey>[0]) => setPicked({ jobId: job.id, key: checkpointKey(c) });
  const lossChart = <div className="run-loss-frame"><LossChart loss={loss} checkpoints={ckpts.list ?? []} selected={selected} onSelectCheckpoint={select} /></div>;
  const runFacts = <MetadataList>
    <MetadataListItem label="Step"><Text hasTabularNumbers>{p && p.totalSteps > 0 ? `${p.step.toLocaleString('en-US')} / ${p.totalSteps.toLocaleString('en-US')}` : '-'}</Text></MetadataListItem>
    <MetadataListItem label="마지막 체크포인트"><Text hasTabularNumbers>{p && p.lastCheckpointStep > 0 ? p.lastCheckpointStep.toLocaleString('en-US') : '-'}</Text></MetadataListItem>
    <MetadataListItem label="클러스터"><Text type="code">{job.cluster ?? '-'}</Text></MetadataListItem>
  </MetadataList>;

  return <>
    <div className="run-overview-page">
      <div className="run-overview-header">
        <HStack gap={4} vAlign="end" wrap="wrap">
          <StackItem size="fill">
            <VStack gap={1}>
              <HStack><span className="run-back-action"><Button label="학습 목록" variant="ghost" size="sm" icon={<Icon name="back" size={14} />} onClick={onBack} /></span></HStack>
              <div className="run-job-name"><Heading level={1} maxLines={1}><span title={job.name}>{job.name}</span></Heading></div>
              <HStack gap={2} vAlign="center" wrap="wrap"><Badge variant="neutral" label={job.strategy.toUpperCase()} />{job.finetune === 'qlora' && <Badge variant="neutral" label="QLoRA" />}<Badge variant="neutral" label={`GPU ${job.gpus}개`} /><StateBadge state={state} label={STATUS_LABEL[job.status]} /></HStack>
            </VStack>
          </StackItem>
          <HStack gap={2} vAlign="center">
            <StopJobButton job={job} size="md" onStopped={() => onChanged?.()} />
            <RestartJobButton job={job} size="md" onRestarted={() => onChanged?.()} /></HStack>
        </HStack>
      </div>
      <div className="run-overview-grid"><div className="run-overview-main">
        <VStack gap={5}>
          <Card padding={5}>
            <VStack gap={4} as="section" aria-labelledby="run-progress-title">
              <HStack gap={4} vAlign="start">
                <StackItem size="fill"><Heading level={2} id="run-progress-title">{progress.headline}</Heading></StackItem>
                <VStack gap={0} hAlign="end"><Text type="display-2" hasTabularNumbers>{progress.percent}%</Text><Text type="supporting">전체 진행률</Text></VStack>
              </HStack>
              <ProgressBar label="전체 학습 진행률" isLabelHidden value={progress.percent} formatValueLabel={(percent) => `${percent}%, ${progress.headline}`} variant={state === 'SUCCEEDED' ? 'success' : state === 'FAILED' ? 'error' : state === 'CANCELLED' || state === 'PENDING' ? 'neutral' : 'accent'} />
              <Stepper activeStep={progress.active} label="실행 단계" density="compact">
                {progress.stages.map((st, i) => <Step key={st.label} step={i} label={st.label} status={stageStatus(st.state)} description={st.state === 'done' ? '완료' : st.state === 'active' ? (job.status === 'QUEUED' ? '대기 중' : '진행 중') : st.state === 'error' ? '실패' : '대기'} />)}
              </Stepper>
              {failure && <Text color="secondary">{failure}</Text>}
              {twoColumns
                ? <HStack gap={6} vAlign="start"><StackItem size="fill">{lossChart}</StackItem><div style={{ width: 240, flexShrink: 0 }}>{runFacts}</div></HStack>
                : <VStack gap={4}>{lossChart}{runFacts}</VStack>}
            </VStack>
          </Card>
          <CheckpointPanel job={job} checkpoints={ckpts} loss={loss} selected={selected} onSelect={select} />
          <TrainedModelPanel job={job} />
          <Card padding={5}>
            <VStack gap={3} as="section" aria-labelledby="run-inputs-title">
              <HStack vAlign="center"><StackItem size="fill"><Heading level={2} id="run-inputs-title">학습 설정</Heading></StackItem><Button label="상세 보기" variant="secondary" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)} /></HStack>
              <Heading level={3}>작업 파일</Heading>
              <FileList label="작업 파일" preview="modal" files={files} load={(name) => jobFile(job.id, files.find((f) => f.name === name)?.kind ?? 'code', name)} />
            </VStack>
          </Card>
          {!isWide && history}
        </VStack>
      </div>
      {isWide && <aside className="run-overview-timeline" aria-label="타임라인">{history}</aside>}
      </div>
    </div>
    <Dialog purpose="info" isOpen={settingsOpen} onOpenChange={setSettingsOpen} width={640}>
      <Layout
        header={<DialogHeader title="학습 설정" subtitle="실제로 쓰인 값" onOpenChange={setSettingsOpen} />}
        content={<LayoutContent padding={4}>
          <MetadataList>
            <MetadataListItem label="학습 모델"><Text type="code"><span title={job.model}>{job.model}</span></Text></MetadataListItem>
            <MetadataListItem label="업로드 위치"><Text type="code"><span title={cfg?.dataset.uri}>{cfg?.dataset.uri ?? '-'}</span></Text></MetadataListItem>
            <MetadataListItem label="분산 방식">{job.strategy.toUpperCase()}</MetadataListItem>
            <MetadataListItem label="학습 방식">{job.finetune === 'qlora' ? 'QLoRA' : 'Full'}</MetadataListItem>
            <MetadataListItem label="사용 GPU">{job.gpus}개</MetadataListItem>
            <MetadataListItem label="큐"><Text type="code">{job.queue}</Text></MetadataListItem>
            {cfg ? <MetadataListItem label="batch_size_per_gpu">{cfg.batch_size_per_gpu}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="steps_per_epoch">{stepsPerEpoch(job) ?? '-'}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="epochs">{cfg.epochs}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="total_steps">{p && p.totalSteps > 0 ? p.totalSteps : '-'}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="learning_rate">{cfg.learning_rate}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="체크포인트 간격">{(cfg.checkpoint_policy.every_steps ?? 0) > 0
              ? <span title="고정 step 간격 (GPU-298)">{cfg.checkpoint_policy.every_steps} step마다</span>
              : <span title={`τ = √(2 · ${cfg.checkpoint_policy.estimated_save_seconds}s · ${cfg.checkpoint_policy.mtbf_seconds}s)`}>{formatDuration(cfg.checkpoint_policy.interval_seconds)}마다</span>}</MetadataListItem> : null}
            {cfg ? <MetadataListItem label="체크포인트 형식"><Text type="code">{cfg.checkpoint_format}</Text></MetadataListItem> : null}
            <MetadataListItem label="JobSet"><Text type="code"><span title={job.jobsetName}>{job.jobsetName}</span></Text></MetadataListItem>
          </MetadataList>
        </LayoutContent>}
      />
    </Dialog>
  </>;
}

// 작업 하나를 3초마다 다시 읽는다. 완료 · 중지된 작업은 더 읽지 않고, 실패한 작업은 복구로 다시
// 실행될 수 있어 10초마다 읽는다 (서비스 API 명세 §1, GPU-300).
export function RunPage({ id, onBack }: { id: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [files, setFiles] = useState<JobFile[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0); // 중단 · 재개 직후 바로 다시 읽는다

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      let delay: number | null = JOB_DETAIL_POLL_MS;
      try {
        const [j, fs] = await Promise.all([getJob(id), jobFiles(id)]);
        if (!live) return;
        setJob(j);
        setFiles(fs);
        setError('');
        delay = detailPollDelay(j.status);
      } catch (e) {
        if (!live) return;
        setError(errorMessage(e));
      }
      if (delay !== null) timer = setTimeout(() => { void poll(); }, delay);
    }
    void poll();
    return () => { live = false; clearTimeout(timer); };
  }, [id, refresh]);

  if (!job) return <Layout height="fill" content={<LayoutContent>
    <VStack gap={3} hAlign="start">
      {error ? <Banner status="error" role="alert" title="작업 정보를 불러오지 못했습니다" description={error} /> : <HStack gap={2} vAlign="center"><Spinner size="sm" /><Text color="secondary">작업 정보를 불러오는 중입니다.</Text></HStack>}
      {error && <Button label="학습 목록" variant="ghost" icon={<Icon name="back" size={16} />} onClick={onBack} />}
    </VStack>
  </LayoutContent>} />;
  return <>
    {error && <Banner status="error" role="alert" title="최신 상태를 불러오지 못했습니다" description={error} />}
    <RunOverview job={job} files={files} onBack={onBack} onChanged={() => setRefresh((n) => n + 1)} />
  </>;
}
