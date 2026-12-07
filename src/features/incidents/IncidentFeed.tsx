import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { formatDateTime } from '../training/lib/format';
import './incidents.css';
import { describeHold } from './hold';
import { describeIncident } from './presentation';
import type { IncidentEvent } from './types';

interface Page { items: IncidentEvent[]; nextCursor: string | null }
interface Props { admin?: boolean; holdOnly?: boolean; jobId?: string; origin?: string; recoveryId?: string; includeLifecycle?: boolean; timeline?: boolean; title: string; filters?: ReactNode; onSelect?: (event: IncidentEvent) => void }


async function readPage(url: string, signal: AbortSignal): Promise<Page> {
 const response = await fetch(url, { signal });
 if (!response.ok) throw new Error(`기록을 불러오지 못했습니다 (HTTP ${response.status}).`);
 const page: Page = await response.json();
 if (!Array.isArray(page.items)) throw new Error('기록 응답 형식을 확인할 수 없습니다.');
 return {items:page.items,nextCursor:page.nextCursor ?? null};
}

export function IncidentFeed(props: Props) {
 const params = new URLSearchParams();
 if (props.admin && props.jobId) params.set('jobId',props.jobId);
 if (props.origin) params.set('origin',props.origin);
 if (props.recoveryId) params.set('recoveryId',props.recoveryId);
 if (props.includeLifecycle) params.set('includeLifecycle','true');
 const base = props.admin ? '/api/admin/incidents' : `/api/jobs/${encodeURIComponent(props.jobId ?? '')}/incidents`;
 const url = `${base}${params.size ? `?${params}` : ''}`;
 const feed = <Feed key={url} {...props} url={url} />;
 if (!props.filters) return feed;
 return <Card padding={5}><VStack gap={3}>
  <Heading level={2}>{props.title}</Heading>
  {props.filters}
  {feed}
 </VStack></Card>;
}

function Feed({admin,holdOnly,jobId,includeLifecycle,timeline,title,filters,onSelect,url}: Props & {url:string}) {
 const [page,setPage] = useState<Page | null>(null);
 const [error,setError] = useState('');
 const [busy,setBusy] = useState(true);
 const [refresh,setRefresh] = useState(0);
 const [viewingHistory,setViewingHistory] = useState(false);
 const expanded = useRef(false);
 const controller = useRef<AbortController | null>(null);
 useEffect(()=>{
  const abort = new AbortController(); controller.current=abort;
  const load = async()=>{
   try { const result=await readPage(url,abort.signal); if(!abort.signal.aborted&&!expanded.current){setPage(result);setError('');} }
   catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'기록을 불러오지 못했습니다.');}
   finally{if(!abort.signal.aborted&&!expanded.current)setBusy(false);}
  };
  void load();
  const timer=setInterval(()=>{if(!document.hidden&&!expanded.current)void load();},10000);
  return ()=>{abort.abort();clearInterval(timer);};
 },[url,refresh]);
 async function more(){
  if(busy || !page?.nextCursor || !controller.current)return;
  expanded.current=true;setViewingHistory(true);setBusy(true);
  const signal=controller.current.signal;
  try{
   const result=await readPage(`${url}${url.includes('?')?'&':'?'}cursor=${encodeURIComponent(page.nextCursor)}`,signal);
   if(!signal.aborted){setPage(previous=>({items:[...new Map([...(previous?.items??[]),...result.items].map(item=>[item.id,item])).values()],nextCursor:result.nextCursor}));setError('');}
  }catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:'기록을 불러오지 못했습니다.');}
  finally{if(!signal.aborted)setBusy(false);}
 }
 // Defence against stale/misconfigured servers: training renders only the classifier's explicit app/refuse contract.
 const items=(page?.items??[]).filter(e=>admin ? !holdOnly || e.type==='recovery.held' : (e.jobId===jobId&&e.origin==='user'&&e.topic==='gpu.fault'&&e.type==='fault.detected'&&e.category==='app'&&e.suggestedAction==='refuse'));
 const ordered=(includeLifecycle||timeline)?[...items].reverse():items;
 const content = <VStack gap={3}>
  <HStack vAlign="center" gap={3}><StackItem size="fill">{!filters&&<Heading level={2}>{title}</Heading>}</StackItem>
   <Button label="새로고침" aria-label={`${title} 새로고침`} variant="secondary" size="sm" onClick={()=>{controller.current?.abort();expanded.current=false;setViewingHistory(false);setBusy(true);setRefresh(n=>n+1);}} />
  </HStack>
  {error&&<Banner status="error" role="alert" title="기록을 불러오지 못했습니다" description={error} />}
  {!page&&busy&&<Text color="secondary">기록을 불러오는 중입니다.</Text>}
  {holdOnly&&<Text type="supporting">HOLD 상세·조치에서 현재 상태와 실행 가능한 요청을 확인하세요.</Text>}
  {holdOnly&&page&&items.length===0&&<Text color="secondary">{page.nextCursor?'불러온 범위에 HOLD 사건이 없습니다. 이전 기록을 더 볼 수 있습니다.':'해당하는 HOLD 사건이 없습니다.'}</Text>}
  {!holdOnly&&page&&items.length===0&&<Text color="secondary">{admin?'해당하는 장애·복구 기록이 없습니다.':'분류기가 app/refuse로 판정한 사용자 오류가 없습니다.'}</Text>}
  {admin&&holdOnly&&ordered.length>0&&onSelect&&<div className="incident-table-wrap admin-table-wrap" role="region" aria-label="HOLD 사건 목록" tabIndex={0}>
   <table className="incident-table admin-table admin-hold-table">
    <caption>HOLD 기록을 최신순으로 표시합니다.</caption>
    <thead><tr>{['작업·세대','멈춘 단계','HOLD 사유','다음 조치'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{ordered.map(event=>{
     const hold=describeHold(event);
     return <tr key={event.id} onClick={click=>{if(!(click.target instanceof Element && click.target.closest('button')))onSelect(event);}}>
      <th scope="row"><Text type="code">{event.jobId||'작업 미연결'}</Text>
       <div className="admin-table-secondary">세대 {event.generation??'미확정'} · <time dateTime={event.time}>{formatDateTime(event.time)}</time></div>
      </th>
      <td>{hold.stage}</td><td>{hold.label}</td><td>
       <Badge variant="warning" label={hold.action} />
       <div className="admin-table-secondary"><Button label="HOLD 상세·조치" aria-label={`${event.jobId||event.id} HOLD 상세·조치`} variant="secondary" size="sm" onClick={()=>onSelect(event)} /></div>
      </td>
     </tr>;
    })}</tbody>
   </table>
  </div>}
  {admin&&!holdOnly&&ordered.length>0&&<div className="incident-table-wrap admin-table-wrap" role="region" aria-label={title} tabIndex={0}>
   <table className="incident-table admin-table admin-incident-table"><caption>{includeLifecycle?'같은 작업의 전체 세대를 시간순으로 표시합니다.':'장애·복구 사건을 최신순으로 표시합니다.'}</caption>
    <thead><tr>{['작업·세대','사건·판정','원인·사유','위치','발생 시각',...(onSelect?['상세']:[])].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{ordered.map(event=>{
     const display=describeIncident(event);
     const held=event.type==='recovery.held';
     const actionLabel=held?'HOLD 상세·조치':'자세히 보기';
     return <tr key={event.id}>
      <th scope="row"><Text type="code">{event.jobId||'작업 미연결'}</Text>
       <div className="admin-table-secondary">{event.generation==null?'세대 미기록':`세대 ${event.generation}`}</div>
      </th>
      <td><div className="admin-incident-state"><strong>{display.type}</strong>
       {display.phase&&<Badge variant={display.phase.tone} label={display.phase.label} />}
      </div></td>
      <td className="admin-incident-reason">{!display.hideListReason&&<>
       <strong>{display.origin}</strong>
       <div className="admin-table-secondary">{display.reason}</div>
      </>}
      </td>
      <td>{display.location}
       {event.cluster&&event.node&&<div className="admin-table-secondary">{event.node}</div>}
      </td>
      <td className="admin-numeric"><time dateTime={event.time}>{formatDateTime(event.time)}</time></td>
      {onSelect&&<td className="admin-table-action"><Button label={actionLabel} aria-label={`${event.jobId||event.id} ${actionLabel}`} variant={held?undefined:'secondary'} size="sm" onClick={()=>onSelect(event)} /></td>}
     </tr>;
    })}</tbody>
   </table>
  </div>}
  {!admin&&ordered.length>0&&<ol className="incident-refusals">{ordered.map(e=><li key={e.id}><strong>{e.message}</strong><p>세대 {e.generation??'-'} · <time dateTime={e.time}>{formatDateTime(e.time)}</time></p>{e.reason&&e.reason!==e.message&&<code>{e.reason}</code>}</li>)}</ol>}
  {page?.nextCursor&&<Button label="이전 기록 더 보기" variant="secondary" isDisabled={busy} onClick={()=>{void more();}} />}
  {viewingHistory&&<Text type="supporting">이전 기록을 보는 동안 자동 갱신을 멈춥니다. 새로고침하면 최신 기록으로 돌아갑니다.</Text>}
 </VStack>;
 return filters ? content : <Card padding={5}>{content}</Card>;
}
