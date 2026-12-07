import { useEffect, useRef, useState } from 'react';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { errorMessage, jobLoss } from '../api';
import { formatStep, lossDomain, nearestIndex, niceTicks } from '../lib/lossChart';
import type { LossHistory } from '../types';

// 학습 중에는 30초마다 다시 읽는다. 지표는 15초마다 수집되고 그래프는 추세만 보면 된다.
export const LOSS_POLL_MS = 30_000;

const HEIGHT = 220;
const M = { top: 12, right: 16, bottom: 28, left: 48 };
const LINE = 'var(--color-data-categorical-blue)';
const INK = 'var(--color-text-secondary)';
const GRID = 'var(--color-border)';
const SOURCE: Record<LossHistory['source'], string> = {
  step_average: '최근 100 step 평균',
  time_average: '최근 5분 평균',
  none: '',
};

const fmtStep = (n: number) => n.toLocaleString('en-US');

// x축 step, y축 loss 이동평균 선 그래프 (GPU-367). 단일 step loss는 배치마다 크게 튀어서 평균만 그린다.
export function LossChart({ jobId, live }: { jobId: string; live: boolean }) {
  const [history, setHistory] = useState<LossHistory | null>(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState(-1);
  const [width, setWidth] = useState(560);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const h = await jobLoss(jobId);
        if (!alive) return;
        setHistory(h);
        setError('');
      } catch (e) {
        if (alive) setError(errorMessage(e));
      }
      if (alive && live) timer = setTimeout(() => { void load(); }, LOSS_POLL_MS);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId, live]);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(entry.contentRect.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points = history?.points ?? [];
  const header = <HStack gap={2} vAlign="end">
    <StackItem size="fill"><Heading level={3}>Loss</Heading></StackItem>
    {history && points.length > 0 ? <Text type="supporting">{SOURCE[history.source]}</Text> : null}
  </HStack>;

  let body: React.ReactNode;
  if (points.length === 0) {
    body = <div style={{ height: HEIGHT, display: 'grid', placeItems: 'center' }}>
      <Text color="secondary">{error ? `loss 기록을 불러오지 못했습니다: ${error}`
        : history ? '아직 loss 기록이 없습니다. 학습이 시작되면 1분 안에 그려집니다.' : '불러오는 중…'}</Text>
    </div>;
  } else {
    const plotW = Math.max(40, width - M.left - M.right);
    const plotH = HEIGHT - M.top - M.bottom;
    const x0 = points[0].step, x1 = Math.max(points[points.length - 1].step, x0 + 1);
    const [y0, y1] = lossDomain(points);
    const sx = (s: number) => M.left + ((s - x0) / (x1 - x0)) * plotW;
    const sy = (l: number) => M.top + (1 - (l - y0) / (y1 - y0)) * plotH;
    const xTicks = niceTicks(x0, x1, 4).filter((t) => t >= x0 && t <= x1);
    const yTicks = niceTicks(y0, y1, 4).filter((t) => t >= y0 && t <= y1);
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.step).toFixed(1)},${sy(p.loss).toFixed(1)}`).join('');
    const first = points[0], last = points[points.length - 1];
    const label = `Loss 그래프: step ${fmtStep(first.step)}~${fmtStep(last.step)}, loss ${first.loss.toFixed(2)} → ${last.loss.toFixed(2)}`;
    const hp = hover >= 0 ? points[hover] : null;

    const onMove = (e: React.PointerEvent<SVGRectElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = Math.min(Math.max(e.clientX - rect.left, 0), plotW);
      setHover(nearestIndex(points, x0 + (px / plotW) * (x1 - x0)));
    };

    body = <div style={{ position: 'relative' }}>
      <svg role="img" aria-label={label} width={width} height={HEIGHT} style={{ display: 'block', overflow: 'visible' }}>
        {yTicks.map((t) => <g key={`y${t}`}>
          <line x1={M.left} x2={M.left + plotW} y1={sy(t)} y2={sy(t)} stroke={GRID} strokeWidth={1} />
          <text x={M.left - 8} y={sy(t)} dy="0.32em" textAnchor="end" fontSize={12} fill={INK}>{t}</text>
        </g>)}
        {xTicks.map((t) => <text key={`x${t}`} x={sx(t)} y={HEIGHT - 8} textAnchor="middle" fontSize={12} fill={INK}>{formatStep(t)}</text>)}
        <text x={M.left - 8} y={HEIGHT - 8} textAnchor="end" fontSize={12} fill={INK} aria-hidden>Step</text>
        <path data-series="loss" d={d} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hp ? <g aria-hidden>
          <line x1={sx(hp.step)} x2={sx(hp.step)} y1={M.top} y2={M.top + plotH} stroke={INK} strokeWidth={1} strokeDasharray="3 3" />
          <circle cx={sx(hp.step)} cy={sy(hp.loss)} r={4} fill={LINE} stroke="var(--color-background-card)" strokeWidth={2} />
        </g> : null}
        <rect data-testid="loss-hover" x={M.left} y={M.top} width={plotW} height={plotH} fill="transparent"
          onPointerMove={onMove} onPointerLeave={() => setHover(-1)} />
      </svg>
      {hp ? <div role="status" style={{
        position: 'absolute', top: M.top, pointerEvents: 'none',
        left: sx(hp.step) > M.left + plotW / 2 ? undefined : sx(hp.step) + 12,
        right: sx(hp.step) > M.left + plotW / 2 ? width - sx(hp.step) + 12 : undefined,
        padding: '6px 8px', borderRadius: 6, background: 'var(--color-background-popover)',
        border: '1px solid var(--color-border)', boxShadow: '0 2px 8px rgb(0 0 0 / 0.12)', whiteSpace: 'nowrap',
      }}>
        <VStack gap={0}>
          <Text type="supporting" hasTabularNumbers>Step {fmtStep(hp.step)}</Text>
          <Text hasTabularNumbers>Loss {hp.loss.toFixed(3)}</Text>
        </VStack>
      </div> : null}
    </div>;
  }

  return <VStack gap={2} as="section" aria-label="Loss 추이">
    {header}
    <div ref={box} style={{ minWidth: 0, width: '100%' }}>{body}</div>
  </VStack>;
}
