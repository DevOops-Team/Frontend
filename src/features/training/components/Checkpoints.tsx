import { useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { Heading, Text } from '@astryxdesign/core/Text';
import { checkpointDownloadUrl } from '../api';
import { formatBytes, formatDateTime } from '../lib/format';
import { checkpointKey, lossAt, lowestLossKey } from '../lib/lossChart';
import type { Checkpoint, Job } from '../types';
import type { CheckpointsState, LossState } from './runData';
import { orderCheckpoints, type CheckpointTimeOrder, type CheckpointLossOrder } from '../lib/checkpointSort';

// 중간 체크포인트 (GPU-369): 승인된 체크포인트를 loss와 같이 보여 주고, 고른 것의 파일을 내려받게 한다.
// 승인된 체크포인트는 모두 S3에 남는다 (버킷 jobs/ 아래 만료 규칙 없음). 학습 중에도 조회된다.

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
  const [timeOrder, setTimeOrder] = useState<CheckpointTimeOrder>('recent');
  const [lossOrder, setLossOrder] = useState<CheckpointLossOrder>('none');
  const selectedKey = selected ? checkpointKey(selected) : null;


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
    const newest = checkpointKey(orderCheckpoints(list, points, 'recent', 'none')[0]);
    const rows = orderCheckpoints(list, points, timeOrder, lossOrder);
    body = <VStack gap={4}>
      <div className="run-checkpoint-rows" style={{ maxHeight: 360, overflowY: 'auto' }}>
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
            endContent={<div className="checkpoint-row-end"><a className="checkpoint-download" href={checkpointDownloadUrl(job.id, c.generation, c.step)} download aria-label={`step ${c.step.toLocaleString('en-US')} 체크포인트 다운로드`} title="체크포인트 다운로드" onClick={event => event.stopPropagation()}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5" /></svg>
            </a><span className="checkpoint-row-loss" title={l === null ? 'loss -' : `loss ${l.toFixed(3)}`}><Text hasTabularNumbers color={l === null ? 'secondary' : undefined}>{l === null ? 'loss -' : `loss ${l.toFixed(3)}`}</Text></span></div>} />;
        })}</List>
      </div>
    </VStack>;
  }

  return <Card padding={5}>
    <VStack gap={4} as="section" aria-labelledby="run-checkpoints-title">
      <HStack gap={2} vAlign="end">
        <StackItem size="fill"><Heading level={2} id="run-checkpoints-title">체크포인트</Heading></StackItem>
        {list && list.length > 0 ? <Text type="supporting" hasTabularNumbers>{`${list.length}개`}</Text> : null}
      </HStack>
      <div className="checkpoint-sort-controls">
        <label htmlFor={'checkpoint-time-' + job.id}>정렬<select id={'checkpoint-time-' + job.id} value={timeOrder} onChange={event => setTimeOrder(event.target.value as CheckpointTimeOrder)}><option value="recent">최근순</option><option value="oldest">오래된순</option></select></label>
        <label htmlFor={'checkpoint-loss-' + job.id}>Loss<select id={'checkpoint-loss-' + job.id} value={lossOrder} onChange={event => setLossOrder(event.target.value as CheckpointLossOrder)}><option value="none">기본</option><option value="asc">오름차순</option><option value="desc">내림차순</option></select></label>
      </div>
      {lossOrder !== 'none' && <Text type="supporting">Loss 우선 · 같은 값은 {timeOrder === 'recent' ? '최근순' : '오래된순'} · Loss 없음은 마지막</Text>}
      {body}
    </VStack>
  </Card>;
}
