import { useEffect, useRef, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { Heading, Text } from '@astryxdesign/core/Text';
import { checkpointFileUrl, errorMessage, getCheckpoint } from '../api';
import { formatBytes, formatDateTime } from '../lib/format';
import { checkpointKey, lossAt, lowestLossKey } from '../lib/lossChart';
import type { Checkpoint, Job, TrainedModel } from '../types';
import type { CheckpointsState, LossState } from './runData';
import { ModelFileList } from './TrainedModel';

// 중간 체크포인트 (GPU-369): 승인된 체크포인트를 loss와 같이 보여 주고, 고른 것의 파일을 내려받게 한다.
// 승인된 체크포인트는 모두 S3에 남는다 (버킷 jobs/ 아래 만료 규칙 없음). 학습 중에도 조회된다.

type Detail = { key: string; model: TrainedModel | null; error: string };

function CheckpointFiles({ jobId, checkpoint }: { jobId: string; checkpoint: Checkpoint }) {
  const key = checkpointKey(checkpoint);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    getCheckpoint(jobId, checkpoint.generation, checkpoint.step)
      .then((model) => { if (live) setDetail({ key, model, error: '' }); })
      .catch((e: unknown) => { if (live) setDetail({ key, model: null, error: errorMessage(e) }); });
    return () => { live = false; };
  }, [jobId, key, checkpoint.generation, checkpoint.step, attempt]);

  const current = detail?.key === key ? detail : null;
  const title = `step ${checkpoint.step.toLocaleString('en-US')} 파일`;
  if (!current) {
    return <VStack gap={2} aria-busy aria-label={`${title} 불러오는 중`}><Skeleton height={20} width="30%" /><Skeleton height={16} /><Skeleton height={16} /></VStack>;
  }
  if (current.error || !current.model) {
    return <VStack gap={3} hAlign="start">
      <Banner status="error" role="alert" title="체크포인트 파일 목록을 불러오지 못했습니다" description={current.error} />
      <Button label="다시 불러오기" variant="secondary" onClick={() => { setDetail(null); setAttempt((n) => n + 1); }} />
    </VStack>;
  }
  const { generation, step } = checkpoint;
  return <ModelFileList files={current.model.files} title={`${title} ${current.model.files.length}개`}
    label={`step ${step} 체크포인트 파일`} href={(name) => checkpointFileUrl(jobId, generation, step, name)} />;
}

interface Props {
  job: Job;
  checkpoints: CheckpointsState;
  loss: LossState;
  selected: Checkpoint | null;
  onSelect: (c: Checkpoint) => void;
}

export function CheckpointPanel({ job, checkpoints, loss, selected, onSelect }: Props) {
  const { list, error } = checkpoints;
  const points = loss.history?.points ?? [];
  const detailRef = useRef<HTMLDivElement>(null);
  const selectedKey = selected ? checkpointKey(selected) : null;

  // 그래프에서 고르면 파일 목록이 보이도록 내려 준다.
  useEffect(() => {
    if (selectedKey) detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [selectedKey]);

  let body: React.ReactNode;
  if (list === null && error) {
    body = <VStack gap={3} hAlign="start">
      <Banner status="error" role="alert" title="체크포인트 목록을 불러오지 못했습니다" description={error} />
      <Button label="다시 불러오기" variant="secondary" onClick={checkpoints.reload} />
    </VStack>;
  } else if (list === null) {
    body = <VStack gap={2} aria-hidden="true"><Skeleton height={16} /><Skeleton height={16} /><Skeleton height={16} /></VStack>;
  } else if (list.length === 0) {
    const finished = job.status === 'SUCCEEDED' || job.status === 'FAILED' || job.status === 'CANCELLED';
    body = <Text color="secondary">{finished ? '승인된 체크포인트가 없습니다.' : '첫 체크포인트가 승인되면 여기에 나타납니다.'}</Text>;
  } else {
    const best = lowestLossKey(points, list);
    const newest = checkpointKey(list[list.length - 1]);
    const rows = [...list].reverse(); // 최근 것이 위
    body = <VStack gap={4}>
      <Text type="supporting">loss 그래프의 주황 눈금을 누르거나 목록에서 골라 파일을 내려받을 수 있습니다.</Text>
      <div style={{ maxHeight: 280, overflowY: 'auto' }}>
        <List density="compact" hasDividers aria-label="승인된 체크포인트">{rows.map((c) => {
          const key = checkpointKey(c);
          const l = lossAt(points, c.step);
          return <ListItem key={key} isSelected={key === selectedKey} onClick={() => onSelect(c)}
            label={<HStack gap={2} vAlign="center">
              <Text weight="semibold" hasTabularNumbers>{`step ${c.step.toLocaleString('en-US')}`}</Text>
              {key === best ? <Badge variant="success" label="loss 최저" /> : null}
              {key === newest ? <Badge variant="neutral" label="최근" /> : null}
            </HStack>}
            description={<Text type="supporting" hasTabularNumbers>
              {`세대 ${c.generation} · `}<time dateTime={c.approvedAt}>{formatDateTime(c.approvedAt)}</time>{` 승인 · ${formatBytes(c.sizeBytes)}`}
            </Text>}
            endContent={<Text hasTabularNumbers color={l === null ? 'secondary' : undefined}>{l === null ? 'loss -' : `loss ${l.toFixed(3)}`}</Text>} />;
        })}</List>
      </div>
      <div ref={detailRef}>
        {selected
          ? <CheckpointFiles jobId={job.id} checkpoint={selected} />
          : <Text color="secondary">체크포인트를 고르면 파일 목록이 나타납니다.</Text>}
      </div>
    </VStack>;
  }

  return <Card padding={5}>
    <VStack gap={4} as="section" aria-labelledby="run-checkpoints-title">
      <HStack gap={2} vAlign="end">
        <Heading level={2} id="run-checkpoints-title">체크포인트</Heading>
        {list && list.length > 0 ? <Text type="supporting" hasTabularNumbers>{`${list.length}개`}</Text> : null}
      </HStack>
      {body}
    </VStack>
  </Card>;
}
