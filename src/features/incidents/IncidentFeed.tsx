import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { formatDateTime } from '../training/lib/format';
import './incidents.css';
import { matchesIncident, incidentRangeError, type IncidentRangeFilter } from './presentation';
import { IncidentTable } from './IncidentTable';
import { RecoveryWorkspace } from './RecoveryWorkspace';
import type { IncidentEvent } from './types';

interface Page { items: IncidentEvent[]; nextCursor: string | null }
interface Props extends IncidentRangeFilter { causeFilter?: string; refreshKey?: number; hideRefresh?: boolean; admin?: boolean; recoveryOverview?: boolean; eventFilter?: string; resultFilter?: string; jobId?: string; origin?: string; recoveryId?: string; jobFilter?: string; includeLifecycle?: boolean; timeline?: boolean; hideTitle?: boolean; title: string; filters?: ReactNode; onSelect?: (event: IncidentEvent) => void }


async function readPage(url: string, signal: AbortSignal): Promise<Page> {
 const response = await fetch(url, { signal });
 if (!response.ok) throw new Error(`기록을 불러오지 못했습니다 (HTTP ${response.status}).`);
 const page: Page = await response.json();
 if (!Array.isArray(page.items)) throw new Error('기록 응답 형식을 확인할 수 없습니다.');
 return {items:page.items,nextCursor:page.nextCursor ?? null};
}

function cursorURL(url: string, cursor: string) {
 return `${url}${url.includes('?')?'&':'?'}cursor=${encodeURIComponent(cursor)}`;
}

async function readHistory(url: string, firstCursor: string | null, signal: AbortSignal) {
 const items: IncidentEvent[] = [];
 const seen = new Set<string>();
 for (let cursor = firstCursor; cursor !== null;) {
  if (seen.has(cursor)) throw new Error('이전 기록을 계속 조회할 수 없습니다.');
  seen.add(cursor);
  const page = await readPage(cursorURL(url, cursor), signal);
  items.push(...page.items);
  cursor = page.nextCursor;
 }
 return items;
}


export function IncidentFeed(props: Props) {
 const [reload,setReload]=useState(0);
 const params = new URLSearchParams();
 if (props.admin && props.jobId) params.set('jobId',props.jobId);
 if (props.origin) params.set('origin',props.origin);
 if (props.recoveryId) params.set('recoveryId',props.recoveryId);
 if (props.includeLifecycle) params.set('includeLifecycle','true');
 const base = props.admin ? '/api/admin/incidents' : `/api/jobs/${encodeURIComponent(props.jobId ?? '')}/incidents`;
 const url = `${base}${params.size ? `?${params}` : ''}`;
 const feedKey = `${reload}/${props.refreshKey??0}`;
 const feed = props.admin && props.recoveryOverview
  ? <BatchedRecoveryFeed key={feedKey} {...props} url={url} />
  : <Feed key={feedKey} {...props} url={url} />;
 if (!props.filters) return feed;
 return <div className="incident-feed"><VStack gap={3}>
  {!(props.hideTitle&&props.hideRefresh)&&<HStack vAlign="center" gap={3}><StackItem size="fill">{!props.hideTitle&&<Heading level={2}>{props.title}</Heading>}</StackItem>
   <button type="button" className="incident-refresh" aria-label={`${props.title} 새로고침`} title="새로고침" onClick={()=>setReload(n=>n+1)}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
     <path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 4v7h-7" />
    </svg>
   </button>
  </HStack>}
  {!props.recoveryOverview&&props.filters}
  {feed}
 </VStack></div>;
}

function BatchedRecoveryFeed(props: Props & {url: string}) {
 const [legacy, setLegacy] = useState(false);
 const onUnsupported = useCallback(() => setLegacy(true), []);
 if (legacy) return <Feed {...props} />;
 const rangeError = incidentRangeError(props);
 const query = new URLSearchParams();
 if (!rangeError) {
  if (props.jobId) query.set('jobId', props.jobId);
  if (props.locationFilter) query.set('cluster', props.locationFilter);
  if (props.causeFilter) query.set('cause', props.causeFilter);
  if (props.timeFrom) query.set('from', new Date(props.timeFrom + '+09:00').toISOString());
  if (props.timeTo) query.set('until', new Date(props.timeTo + '+09:00').toISOString());
 }
 return <RecoveryWorkspace events={[]} remoteQuery={query.toString()}
  rangeError={rangeError} filters={props.filters} onSelect={props.onSelect} onUnsupported={onUnsupported} />;
}

function Feed({admin,recoveryOverview,causeFilter,eventFilter,resultFilter,locationFilter,timeFrom,timeTo,jobId,jobFilter,includeLifecycle,timeline,hideTitle,title,filters,onSelect,url}: Props & {url:string}) {
 const [loaded,setPage] = useState<(Page & {url:string}) | null>(null);
 const page=loaded?.url===url?loaded:null;
 const [error,setError] = useState('');
 const [busy,setBusy] = useState(true);
 const [refresh,setRefresh] = useState(0);
 const expanded = useRef(false);
 const controller = useRef<AbortController | null>(null);
 useEffect(()=>{
  expanded.current=false;
  const abort = new AbortController(); controller.current=abort;
  let loading = false;
  let history: { cursor: string | null; items: IncidentEvent[] } | undefined;
  const load = async()=>{
   if (loading) return;
   loading = true;
   try {
    const result = await readPage(url, abort.signal);
    if (admin && recoveryOverview) {
     // A stable first-page boundary lets polling update the latest records
     // without fetching the complete history every ten seconds.
     if (!history || history.cursor !== result.nextCursor) {
      history = { cursor: result.nextCursor, items: await readHistory(url, result.nextCursor, abort.signal) };
     }
     result.items = [...new Map([...history.items, ...result.items].map(item => [item.id, item])).values()];
     result.nextCursor = null;
    }
    if (!abort.signal.aborted && !expanded.current) {
     setPage({...result,url});
     setError('');
    }
   } catch(e) {
    if(!abort.signal.aborted)setError(e instanceof Error?e.message:'기록을 불러오지 못했습니다.');
   } finally {
    loading = false;
    if(!abort.signal.aborted&&!expanded.current)setBusy(false);
   }
  };
  void load();
  const timer=setInterval(()=>{if(!document.hidden&&!expanded.current)void load();},10000);
  return ()=>{abort.abort();clearInterval(timer);};
 },[url,refresh,admin,recoveryOverview]);
 async function more(){
  if(busy || !page?.nextCursor || !controller.current)return;
  expanded.current=true;setBusy(true);
  const signal=controller.current.signal;
  try{
   const result=await readPage(cursorURL(url,page.nextCursor),signal);
   if(!signal.aborted){setPage(previous=>({url,items:[...new Map([...(previous?.url===url?previous.items:[]),...result.items].map(item=>[item.id,item])).values()],nextCursor:result.nextCursor}));setError('');}
  }catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:'기록을 불러오지 못했습니다.');}
  finally{if(!signal.aborted)setBusy(false);}
 }
 // Defence against stale/misconfigured servers: training renders only the classifier's explicit app/refuse contract.
 const items=(page?.items??[]).filter(e=>admin ? !e.type.startsWith('checkpoint.') && e.type !== 'job.progress' : (e.jobId===jobId&&e.origin==='user'&&e.topic==='gpu.fault'&&e.type==='fault.detected'&&e.category==='app'&&e.suggestedAction==='refuse'));
 const range={locationFilter,timeFrom,timeTo,jobFilter};
 const rangeError=incidentRangeError(range);
 const matchingItems=items.filter(event=>matchesIncident(event,eventFilter,resultFilter,range));
 const ordered=(includeLifecycle||timeline)?[...items].reverse():items;
 const pagination = page?.nextCursor
  ? <Button label="이전 기록 더 보기" variant="secondary" isDisabled={busy} onClick={()=>{void more();}} />
  : null;
 const content = <VStack gap={3}>
  {!filters&&<HStack vAlign="center" gap={3}><StackItem size="fill">{!hideTitle&&<Heading level={2}>{title}</Heading>}</StackItem>
   <button type="button" className="incident-refresh" aria-label={`${title} 새로고침`} title="새로고침"
    onClick={()=>{controller.current?.abort();expanded.current=false;setBusy(true);setRefresh(n=>n+1);}}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
     <path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 4v7h-7" />
    </svg>
   </button>
  </HStack>}
  {error&&<Banner status="error" role="alert" title="기록을 불러오지 못했습니다" description={error} />}
  {!page&&!error&&<Text color="secondary">기록을 불러오는 중입니다.</Text>}
  {rangeError&&<p role="alert">{rangeError}</p>}
  {admin&&recoveryOverview&&<RecoveryWorkspace causeFilter={causeFilter} events={items} filters={filters} rangeError={rangeError} unavailable={!page}
    eventFilter={eventFilter} resultFilter={resultFilter} locationFilter={locationFilter} timeFrom={timeFrom} timeTo={timeTo} jobFilter={jobFilter ?? jobId} onSelect={onSelect} />}
  {admin&&!recoveryOverview&&!rangeError&&ordered.length>0&&<IncidentTable events={ordered} title={title}
    includeLifecycle={includeLifecycle} eventFilter={eventFilter} resultFilter={resultFilter} locationFilter={locationFilter} timeFrom={timeFrom} timeTo={timeTo} jobFilter={jobFilter} onSelect={onSelect} />}
  {page&&!recoveryOverview&&!rangeError&&matchingItems.length===0&&<Text color="secondary">{admin
    ? page.nextCursor ? '불러온 범위에 선택한 조건과 일치하는 사건이 없습니다. 이전 기록을 더 볼 수 있습니다.'
      : eventFilter||resultFilter||locationFilter||timeFrom||timeTo ? '선택한 조건과 일치하는 사건이 없습니다.' : '해당하는 장애·복구 기록이 없습니다.'
    : '분류기가 app/refuse로 판정한 사용자 오류가 없습니다.'}</Text>}
  {!admin&&ordered.length>0&&<ol className="incident-refusals">{ordered.map(e=><li key={e.id}><strong>{e.message}</strong><p>세대 {e.generation??'-'} · <time dateTime={e.time}>{formatDateTime(e.time)}</time></p>{e.reason&&e.reason!==e.message&&<code>{e.reason}</code>}</li>)}</ol>}
  {pagination}
 </VStack>;
 return filters || hideTitle ? content : admin ? <div className="incident-feed">{content}</div> : <Card padding={5}>{content}</Card>;
}
