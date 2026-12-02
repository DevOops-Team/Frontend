import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, Layout, LayoutContent, LayoutHeader, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { snapshot, stages } from './simulation';
import './admin.css';

const labels: Record<string, string> = { RUNNING: '실행 중', HOLD: '외부 조치 대기', RECOVERING: '복구 중', QUEUED: '대기 중', FAILED: '실패', SUCCEEDED: '완료' };
function Status({ value }: { value: string }) {
  return <span className={`admin-status admin-status-${value.toLowerCase()}`}>{value} · {labels[value]}</span>;
}
export function AdminPage() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [selected, setSelected] = useState('job-1042');
  const [diagnosis, setDiagnosis] = useState<'idle' | 'loading' | 'done'>('idle');
  useEffect(() => {
    if (!playing || step === stages.length - 1) return;
    const timer = window.setInterval(() => { if (!document.hidden) setStep(s => Math.min(s + 1, stages.length - 1)); }, 6000);
    return () => window.clearInterval(timer);
  }, [playing, step]);
  useEffect(() => {
    if (diagnosis !== 'loading') return;
    const timer = window.setTimeout(() => setDiagnosis('done'), 1200);
    return () => window.clearTimeout(timer);
  }, [diagnosis]);
  const data = snapshot(step);
  const job = data.jobs.find(j => j.id === selected)!;
  const analyze = () => { setSelected('job-1042'); setPlaying(false); setDiagnosis('loading'); };
  const reset = () => { setStep(0); setDiagnosis('idle'); setPlaying(true); };
  const history = selected === 'job-1042' ? stages.slice(0, step + 1) : [
    { status: 'QUEUED', title: 'Job 제출', detail: '스케줄러에 GPU 할당을 요청했습니다.' },
    { status: job.status, title: labels[job.status], detail: job.node === '—' ? '현재 실행 Node 없음' : `${job.node} · GPU ${job.allocated}개 할당` },
  ];
  return <Layout height="fill" contentWidth={1200} header={<LayoutHeader hasDivider>
    <HStack gap={4} wrap="wrap" vAlign="center"><StackItem size="fill"><VStack gap={1}>
      <HStack gap={3} vAlign="center"><Heading level={1}>클러스터 관리자</Heading><Badge label="목업" variant="neutral" /></HStack>
    </VStack></StackItem></HStack>
  </LayoutHeader>} content={<LayoutContent><VStack gap={6}>
    <Card padding={4}><VStack gap={3}><HStack gap={3} wrap="wrap" vAlign="center">
      <StackItem size="fill"><Text weight="semibold">복구 시나리오 · {step + 1} / {stages.length}</Text></StackItem>
      <Button label={playing && step < 5 ? '일시정지' : '자동 재생'} variant="secondary" size="sm" isDisabled={step === 5} onClick={() => setPlaying(v => !v)} />
      <Button label="다음 단계" variant="secondary" size="sm" isDisabled={step === 5} onClick={() => { setPlaying(false); setStep(s => s + 1); }} />
      <Button label="처음부터" variant="ghost" size="sm" onClick={reset} />
    </HStack><div className="admin-stages" aria-label="시나리오 단계">{stages.map((s, i) => <span key={s.title} className={i <= step ? 'is-reached' : ''}>{i + 1}. {s.title}</span>)}</div>
      <div role="status"><Text>{stages[step].detail}</Text></div>
    </VStack></Card>
    <Grid columns={{ minWidth: 180 }} gap={4}>{[
      ['전체 GPU', data.total], ['할당 GPU', data.allocated], ['사용 가능 GPU', data.available], ['사용 불가 GPU', data.unavailable],
    ].map(([label, value]) => <Card padding={4} key={label}><VStack gap={2}><Text type="supporting">{label}</Text><Text type="display-2" hasTabularNumbers>{value}<small className="admin-unit"> 개</small></Text></VStack></Card>)}</Grid>
    <VStack gap={3}><HStack gap={3} wrap="wrap" vAlign="center"><StackItem size="fill"><Heading level={2}>Node별 GPU 배치</Heading></StackItem><div className="admin-legend"><span className="busy">● 정상 사용 중</span><span className="empty">● 비어 있음</span><span className="fault">● 장애</span></div></HStack>
      <div className="admin-capacity" aria-label={`전체 GPU ${data.total}개 중 할당 ${data.allocated}개, 사용 가능 ${data.available}개, 장애 ${data.unavailable}개`}>
        {data.nodes.flatMap(n => Array.from({ length: n.capacity }, (_, i) => <span key={`${n.name}-${i}`} className={!n.ready ? 'fault' : i < n.used ? 'busy' : 'empty'} title={`${n.name} · GPU ${i} · ${!n.ready ? '장애' : i < n.used ? '할당' : '사용 가능'}`} />))}
      </div>
      <Grid columns={{ minWidth: 250 }} gap={4}>{data.nodes.map(n => {
        const state = !n.ready ? 'fault' : n.used > 0 ? 'busy' : 'empty';
        const label = !n.ready ? '장애' : n.used > 0 ? '정상 사용 중' : '비어 있음';
        return <section className={`admin-node admin-node-${state}`} key={n.name} aria-label={`${n.name} ${label}`}><VStack gap={3}>
          <HStack gap={2}><StackItem size="fill"><Text weight="semibold">{n.name}</Text></StackItem><span className="admin-node-status">{!n.ready ? '⚠' : n.used > 0 ? '●' : '○'} {label}</span></HStack>
          <Text type="supporting">{n.model}</Text>
          <div className="admin-node-count"><strong>{n.used}<small> / {n.capacity}</small></strong><span>{n.ready ? `사용 가능 ${n.capacity - n.used}개` : `사용 불가 ${n.capacity}개`}</span></div>
          <div className="admin-gpus" aria-label={`${n.name} GPU ${n.used}개 할당, ${n.capacity}개 전체`}>{Array.from({ length: n.capacity }, (_, i) => <span key={i} className={!n.ready ? 'offline' : i < n.used ? 'allocated' : 'free'} title={`GPU ${i} · ${!n.ready ? '장애' : i < n.used ? '할당' : '사용 가능'}`}>{!n.ready ? '×' : i}</span>)}</div>
          <Text type="supporting">{data.jobs.filter(j => j.node === n.name).map(j => j.name).join(' · ') || (n.ready ? '실행 중인 Job 없음' : 'Node NotReady')}</Text>
        </VStack></section>;
      })}</Grid></VStack>
    <VStack gap={3}><Heading level={2}>전체 Job</Heading><Card padding={0}><div className="admin-table-wrap"><table className="admin-table"><caption className="admin-sr-only">Job 상태 및 GPU 배치</caption><thead><tr>{['Job', '현재 상태', '요청 / 할당 GPU', '현재 Node'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{data.jobs.map(j => <tr key={j.id} className={selected === j.id ? 'selected' : ''}>
      <td><button className="admin-link" onClick={() => setSelected(j.id)} aria-pressed={selected === j.id}>{j.name}</button><div className="admin-id">{j.id}</div></td>
      <td>{j.status === 'HOLD' ? <button className="admin-link" onClick={analyze} aria-label={`${j.name} HOLD 원인 분석`}><Status value={j.status} /> ↗ 원인 분석</button> : <Status value={j.status} />}</td>
      <td>{j.gpus} / {j.allocated}개</td><td>{j.node}</td>
    </tr>)}</tbody></table></div></Card></VStack>
    <Card padding={5}><VStack gap={4}><HStack gap={3} wrap="wrap"><StackItem size="fill"><Heading level={2}>{job.name} · 상태 이력</Heading></StackItem><Status value={job.status} /></HStack>
      <ol className="admin-history">{history.map((h, i) => <li key={`${selected}-${i}`}><div className="admin-history-head"><time>14:{String(20 + i).padStart(2, '0')}:00</time><strong>{h.title}</strong><Status value={h.status} />{selected === 'job-1042' && h.status === 'HOLD' && <button className="admin-link" onClick={analyze}>원인 분석 보기</button>}</div><p>{h.detail}</p></li>)}</ol>
      {selected === 'job-1042' && diagnosis !== 'idle' && <section className="admin-diagnosis" aria-label="복구 컨트롤러 원인 분석"><VStack gap={3}>
        <Heading level={3}>복구 컨트롤러 분석 · 목업</Heading><div role="status">{diagnosis === 'loading' ? 'Node 이벤트와 GPU 상태를 분석하고 있습니다…' : <>
          <p><strong>원인: gpu-worker-01의 NVIDIA device plugin 응답 중단</strong></p><p>Node NotReady 이후 GPU 리소스 광고가 사라졌습니다. 재시도 한도 초과로 HOLD에 진입했습니다.</p>
          <p>근거: kubelet heartbeat timeout · nvidia-device-plugin unavailable · 재시도 3/3</p>
          <p><strong>외부 조치 안내:</strong> 해당 서버의 GPU 드라이버·kubelet 상태를 확인하고 device plugin을 복구하세요.</p>
          <p>컨트롤러가 Node Ready와 GPU 리소스 정상화를 감지하면 체크포인트에서 자동 재개합니다.</p>
        </>}</div>
      </VStack></section>}
    </VStack></Card>
  </VStack></LayoutContent>} />;
}
