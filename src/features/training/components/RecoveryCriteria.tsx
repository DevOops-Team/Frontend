import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { errorMessage, jobRecoveryCriteria } from '../api';
import type { Criterion, CriterionAssignment, RecoveryCriteria as Criteria } from '../types';
import './recoveryCriteria.css';

// 비율 · 라벨을 바꾸면 다음 판단부터 달라지므로 학습 중에는 30초마다 다시 읽는다.
export const CRITERIA_POLL_MS = 30_000;

const NAME: Record<string, string> = { baseline: '기존 기준', candidate: '신규 기준' };

const FLAG_NOTE: Record<Criteria['flagStatus'], string> = {
  available: '',
  unavailable: '플래그 서버가 응답하지 않아 모든 판단에 기존 기준을 씁니다.',
  disabled: '플래그가 설정되지 않아 모든 판단에 기존 기준을 씁니다.',
};

const LAST_NOTE: Record<Criteria['lastRecoveryStatus'], string> = {
  available: '',
  no_recovery: '아직 자동 복구가 없었습니다.',
  not_recorded: '마지막 복구는 기준 기록 전(ADR-55 이전)이라 알 수 없습니다.',
  unavailable: '복구 기록을 읽지 못했습니다.',
  identity_mismatch: '복구 기록이 이 작업과 맞지 않아 표시하지 않습니다.',
};

// 기준 이름 → 화면 이름 · 한 줄 설명. 설정의 기준 목록이 먼저, 없으면 GPU-439 이전 필드.
function label(f: CriterionAssignment, c: Criterion) {
  const o = f.options?.find((x) => x.name === c);
  return o ? (c === 'baseline' ? o.label : `${o.label} (기준 ${(f.options?.indexOf(o) ?? 0) + 1})`) : NAME[c] ?? c;
}
function rule(f: CriterionAssignment, c: Criterion) {
  return f.options?.find((x) => x.name === c)?.text ?? (c === 'candidate' ? f.candidate : c === 'baseline' ? f.baseline : undefined);
}

// 학습 화면 「복구 판단 기준」 (ADR-55): 장애가 나면 어떤 기준으로 복구를 판단하는지와,
// 마지막 자동 복구가 실제로 쓴 기준. 둘이 다르면 마지막 복구 쪽이 실제로 일어난 일이다.
export function RecoveryCriteria({ jobId, live }: { jobId: string; live: boolean }) {
  const [data, setData] = useState<Criteria | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const got = await jobRecoveryCriteria(jobId);
        if (!alive) return;
        if (!got || !Array.isArray(got.flags)) throw new Error('응답 형식이 올바르지 않습니다');
        setData(got);
        setError('');
      } catch (e) {
        if (alive) setError(errorMessage(e));
      }
      if (alive && live) timer = setTimeout(() => { void load(); }, CRITERIA_POLL_MS);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId, live]);

  const used = data?.lastRecovery?.criteria ?? {};
  const flagNote = data ? FLAG_NOTE[data.flagStatus] : '';
  const lastNote = data ? LAST_NOTE[data.lastRecoveryStatus] : '';
  return <Card padding={5}>
    <VStack gap={3} as="section" aria-label="복구 판단 기준">
      <Heading level={2}>복구 판단 기준</Heading>
      {error && <Text color="secondary" role="status">복구 판단 기준을 불러오지 못했습니다: {error}</Text>}
      {!data && !error && <Text color="secondary">불러오는 중입니다.</Text>}
      {data && <>
        {data.testName && <Text type="supporting">시험 작업 · <Text type="code">{data.testName}</Text></Text>}
        {flagNote && <Text color="secondary">{flagNote}</Text>}
        {data.flags.length === 0 && !flagNote && <Text color="secondary">시험 중인 기준이 없습니다. 모든 판단에 기존 기준을 씁니다.</Text>}
        {data.flags.length > 0 && <ul className="recovery-criteria" aria-label="기준별 배정">
          {data.flags.map((f) => {
            const actual = used[f.key];
            return <li key={f.key}>
              <Text><strong>{f.title || f.key}</strong></Text>
              <div className="recovery-criteria-row">
                <Text type="supporting">배정된 기준</Text>
                <Badge variant={f.assigned === 'baseline' ? 'neutral' : 'info'} label={label(f, f.assigned)} />
              </div>
              {rule(f, f.assigned) && <Text type="supporting" display="block">{rule(f, f.assigned)}</Text>}
              {actual && <div className="recovery-criteria-row">
                <Text type="supporting">마지막 복구에 쓴 기준</Text>
                <Badge variant={actual === 'baseline' ? 'neutral' : 'info'} label={label(f, actual)} />
              </div>}
              {actual && actual !== f.assigned && <Text type="supporting" display="block">
                배정이 바뀌기 전에 판단한 복구입니다. 실제 복구에 쓴 기준은 「{label(f, actual)}」입니다.
              </Text>}
            </li>;
          })}
        </ul>}
        {lastNote && <Text type="supporting">{lastNote}</Text>}
      </>}
    </VStack>
  </Card>;
}
