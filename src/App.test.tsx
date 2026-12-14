import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import type { Job } from '@/features/training';

beforeEach(() => { window.history.replaceState(null, '', '/trainings'); });

function job(id: string, name: string, status: Job['status']): Job {
  return {
    id, name, model: 'gpt2', strategy: 'ddp', gpus: 1, status, generation: 1, jobsetName: `job-${id}-g0001`, queue: 'queue-light', phase: '',
    recoveryCount: 0, createdAt: '2026-11-17T00:00:00Z', updatedAt: '2026-11-17T00:00:00Z', progress: null,
  };
}

// 목록 · DELETE를 흉내 내는 fetch. 지운 학습은 다음 목록에서 빠진다.
function backend(jobs: Job[], failId?: string) {
  let list = jobs;
  const deleted: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') {
      const id = url.split('/').pop() as string;
      if (id === failId) return new Response(JSON.stringify({ error: 'delete s3://jobs/x/ failed: AccessDenied', code: 'UPSTREAM' }), { status: 502 });
      deleted.push(id);
      list = list.filter((j) => j.id !== id);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ items: list }), { status: 200 });
  }));
  return deleted;
}

const JOBS = [job('aa', 'done-one', 'SUCCEEDED'), job('bb', 'broken', 'FAILED'), job('cc', 'busy', 'RUNNING')];

describe('job list deletion', () => {
  it('selects only finished jobs with select-all and deletes them after confirmation', async () => {
    const deleted = backend(JOBS);
    render(<App />);
    await screen.findByText('done-one');

    expect(screen.getByRole('checkbox', { name: 'Select busy 선택' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
    expect(screen.getByText('2개 선택됨')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '선택 삭제' }));

    const dialog = screen.getByText('학습 2개를 영구 삭제할까요?').closest('dialog') as HTMLElement;
    expect(within(dialog).getByText(/done-one, broken/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '영구 삭제' }));

    expect((await screen.findAllByText(/^학습 2개를 삭제했습니다/))[0]).toBeInTheDocument(); // 토스트 + 스크린 리더 안내 (GPU-302)
    expect(deleted.sort()).toEqual(['aa', 'bb']);
    await waitFor(() => expect(screen.queryByText('done-one')).not.toBeInTheDocument());
    expect(screen.getByText('busy')).toBeInTheDocument();
  });

  it('reports a failed delete and keeps that job selected', async () => {
    backend(JOBS, 'bb');
    render(<App />);
    await screen.findByText('broken');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select broken 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    await userEvent.click(screen.getByRole('button', { name: '영구 삭제' }));
    expect((await screen.findAllByText(/^1개를 삭제하지 못했습니다: broken: delete s3:\/\/jobs\/x\/ failed: AccessDenied/))[0]).toBeInTheDocument(); // 토스트 (GPU-302)
    expect(screen.getByText('1개 선택됨')).toBeInTheDocument();
  });
});

// 목록 · POST stop을 흉내 내는 fetch. 중단한 학습은 다음 목록에서 STOPPING이 된다.
function stopBackend(jobs: Job[], fail?: { status: number; body: object }) {
  let list = jobs;
  const stopped: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && url.endsWith('/stop')) {
      if (fail) return new Response(JSON.stringify(fail.body), { status: fail.status });
      const id = url.split('/').at(-2) as string;
      stopped.push(id);
      list = list.map((j) => j.id === id ? { ...j, status: 'STOPPING' as const } : j);
      return new Response(null, { status: 202 });
    }
    return new Response(JSON.stringify({ items: list }), { status: 200 });
  }));
  return stopped;
}

describe('job list stop (GPU-204)', () => {
  it('stops a running job after confirmation and shows it as stopping', async () => {
    const stopped = stopBackend([job('aa', 'done-one', 'SUCCEEDED'), job('cc', 'busy', 'RUNNING')]);
    render(<App />);
    await screen.findByText('busy');
    expect(screen.queryByRole('button', { name: 'done-one 중단' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'busy 중단' }));
    const dialog = screen.getByText("'busy' 학습을 중단할까요?").closest('dialog') as HTMLElement;
    expect(within(dialog).getByText(/아직 저장된 체크포인트가 없어/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '중단' }));

    expect(stopped).toEqual(['cc']);
    expect(await screen.findByText('중단 중')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'busy 중단' })).not.toBeInTheDocument();
  });

  it('disables stop while the job is moved to another GPU', async () => {
    stopBackend([job('rr', 'moving', 'RECOVERING')]);
    render(<App />);
    await screen.findByText('moving');
    expect(screen.getByRole('button', { name: 'moving 중단' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the dialog open with the reason when the stop fails', async () => {
    stopBackend([job('cc', 'busy', 'RUNNING')], { status: 409, body: { error: 'the job has already ended (status SUCCEEDED)', code: 'FINISHED' } });
    render(<App />);
    await screen.findByText('busy');
    await userEvent.click(screen.getByRole('button', { name: 'busy 중단' }));
    await userEvent.click(within(screen.getByText("'busy' 학습을 중단할까요?").closest('dialog') as HTMLElement).getByRole('button', { name: '중단' }));
    expect(await screen.findByText(/중단하지 못했습니다: the job has already ended/)).toBeInTheDocument();
  });
});

// 목록 · POST restart를 흉내 내는 fetch. 재개한 학습은 다음 목록에서 QUEUED가 된다.
function restartBackend(jobs: Job[], fail?: { status: number; body: object }) {
  let list = jobs;
  const restarted: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && url.endsWith('/restart')) {
      if (fail) return new Response(JSON.stringify(fail.body), { status: fail.status });
      const id = url.split('/').at(-2) as string;
      restarted.push(id);
      list = list.map((j) => j.id === id ? { ...j, status: 'QUEUED' as const } : j);
      return new Response(null, { status: 202 });
    }
    return new Response(JSON.stringify({ items: list }), { status: 200 });
  }));
  return restarted;
}

describe('job list restart (GPU-240)', () => {
  it('restarts a stopped job after confirmation and shows it queued again', async () => {
    const restarted = restartBackend([job('aa', 'done-one', 'SUCCEEDED'), job('cc', 'paused', 'CANCELLED'), job('rr', 'busy', 'RUNNING')]);
    render(<App />);
    await screen.findByText('paused');
    expect(screen.queryByRole('button', { name: 'done-one 재개' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'busy 재개' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'paused 재개' }));
    const dialog = screen.getByText("'paused' 학습을 재개할까요?").closest('dialog') as HTMLElement;
    expect(within(dialog).getByText(/저장된 체크포인트가 없으면 처음부터/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '재개' }));

    expect(restarted).toEqual(['cc']);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'paused 재개' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'paused 중단' })).toBeInTheDocument();
  });

  it('keeps the dialog open with the reason when the restart fails', async () => {
    restartBackend([job('cc', 'paused', 'CANCELLED')], { status: 409, body: { error: 'the job is still stopping', code: 'STOPPING' } });
    render(<App />);
    await screen.findByText('paused');
    await userEvent.click(screen.getByRole('button', { name: 'paused 재개' }));
    await userEvent.click(within(screen.getByText("'paused' 학습을 재개할까요?").closest('dialog') as HTMLElement).getByRole('button', { name: '재개' }));
    expect(await screen.findByText(/재개하지 못했습니다: the job is still stopping/)).toBeInTheDocument();
  });
});

it('관리자는 인증 후 관리자 전용 메뉴와 API 문서를 이용한다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ username: 'admin', role: 'operator' }), { status: 200 })));
  window.history.replaceState(null, '', '/admin');
  render(<App />);
  expect(await screen.findByRole('heading', { name: '장애복구 관리' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: '주 메뉴' })).not.toBeInTheDocument();
  const nav = screen.getByRole('navigation', { name: '운영자 메뉴' });
  expect(within(nav).queryByText('개요')).not.toBeInTheDocument();
  expect(within(nav).queryByText('학습 실행')).not.toBeInTheDocument();
  expect(within(nav).getByRole('link', { name: 'API 문서' })).toHaveAttribute('href', '/swagger/');
});



it('홈은 세션만 확인하고 로그아웃 방문자의 학습 시작을 로그인으로 연결한다', async () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState(null, '', '/');
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: /빠른 장애 감지.*신속한 학습 복구/ })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /콘솔 열기/ })).not.toBeInTheDocument();
  for (const link of screen.getAllByRole('link', { name: /^학습 시작하기/ })) {
    expect(link).toHaveAttribute('href', '/login');
  }
  expect(within(screen.getByRole('banner')).getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  for (const name of ['노찬경', '김성모', '한송이', '김현수', '박기현', '이태림']) {
    expect(screen.getByRole('heading', { name })).toBeInTheDocument();
  }
  expect(window.location.pathname).toBe('/');
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' })));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('학습 화면 로그인 링크는 사이드바가 아닌 상단 사용자 메뉴에 표시한다', async () => {
  backend([]);
  render(<App />);
  const topNav = screen.getByRole('navigation', { name: '사용자 메뉴' });
  expect(within(topNav).getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  expect(screen.queryByRole('link', { name: '운영자 로그인' })).not.toBeInTheDocument();
  await screen.findByRole('heading', { name: '내 학습' });
});

it('상단 로고는 홈으로 연결하고 테마 전환 시 제공된 다크·화이트 이미지를 선택한다', async () => {
 backend([]); render(<App />);
 const nav = screen.getByRole('navigation', { name: '사용자 메뉴' });
 const logo = screen.getByRole('img', { name: 'DevOops!' });
 expect(logo.closest('a')).toHaveAttribute('href', '/');
 const previous = logo.getAttribute('src');
 expect(within(nav).queryByRole('button', { name: /모드로 전환/ })).not.toBeInTheDocument();
 const controls = screen.getByRole('group', { name:'화면 모드' });
 const next = within(controls).getAllByRole('button').find(button => button.getAttribute('aria-pressed') === 'false');
 await userEvent.click(next!);
 expect(logo.getAttribute('src')).not.toBe(previous);
 expect(logo.getAttribute('src')).toMatch(/\/brand\/horizontal-(dark|light)\.png/);
});

describe('training list filters', () => {
 it('combines status, strategy and literal case-insensitive name search including recovery', async () => {
  backend([{...job('aa','Vision [A]','RECOVERING'),strategy:'fsdp'},job('bb','Vision B','RUNNING'),{...job('cc','Other','RECOVERING'),strategy:'fsdp'}]);
  render(<App/>);
  await screen.findByText('Vision [A]');
  await userEvent.click(screen.getByRole('combobox',{name:'상태'}));
  await userEvent.click(screen.getByRole('option',{name:'복구 중'}));
  await userEvent.click(screen.getByRole('combobox',{name:'방식'}));
  await userEvent.click(screen.getByRole('option',{name:'FSDP'}));
  await userEvent.type(screen.getByRole('searchbox',{name:'학습 이름 검색'}),'VISION [a]');
  expect(screen.getByText('Vision [A]')).toBeInTheDocument();
  expect(screen.queryByText('Vision B')).not.toBeInTheDocument();
  expect(screen.queryByText('Other')).not.toBeInTheDocument();
 });
 it('clears hidden selections when searching so select-all only deletes visible finished jobs',async()=>{
  const deleted=backend(JOBS);
  render(<App/>);
  await screen.findByText('done-one');
  await userEvent.click(screen.getByRole('checkbox',{name:'Select all rows'}));
  await userEvent.type(screen.getByRole('searchbox',{name:'학습 이름 검색'}),'broken');
  expect(screen.queryByText('2개 선택됨')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox',{name:'Select all rows'}));
  await userEvent.click(screen.getByRole('button',{name:'선택 삭제'}));
  await userEvent.click(screen.getByRole('button',{name:'영구 삭제'}));
  await waitFor(()=>expect(deleted).toEqual(['bb']));
 });
});

describe('admin workspace',()=>{
 it('shares the page frame and exposes only administration sections',async()=>{
  window.history.replaceState(null,'','/admin');
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(url.includes('/auth/session'))return Response.json({username:'admin',role:'operator'});
   if(url.includes('/admin/gpus'))return Response.json({cluster:'eks-a',inventoryStatus:'no_data',observedAt:new Date().toISOString(),metricsStatus:'no_data',nodes:[],devices:[]});
   return Response.json({items:[]});
  }));
  render(<App/>);
  const nav=await screen.findByRole('navigation',{name:'운영자 메뉴'});
  expect(nav.closest('.training-workspace')).toBeInTheDocument();
  expect(within(nav).queryByText('개요')).not.toBeInTheDocument();
  expect(within(nav).queryByText('학습 실행')).not.toBeInTheDocument();
  await userEvent.click(within(nav).getByText('사용자 관리'));
  expect(await screen.findByRole('heading',{name:'사용자 관리',level:1})).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'운영자 관리',level:2})).toBeInTheDocument();
  const banner=document.querySelector('.site-topbar')!;
  const scroll=document.querySelector('.training-workspace-content')!;
  Object.defineProperty(scroll,'scrollTop',{configurable:true,value:60});
  scroll.dispatchEvent(new Event('scroll',{bubbles:true}));
  await waitFor(()=>expect(banner).toHaveAttribute('data-scrolled','true'));
 });
 it('switches between administration tabs without exposing training entries',async()=>{
  window.history.replaceState(null,'','/admin');
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(url.includes('/auth/session'))return Response.json({username:'admin',role:'operator'});
   if(url.includes('/admin/gpus'))return Response.json({cluster:'eks-a',inventoryStatus:'no_data',observedAt:new Date().toISOString(),metricsStatus:'no_data',nodes:[],devices:[]});
   return Response.json({items:[]});
  }));
  render(<App/>);
  const nav=await screen.findByRole('navigation',{name:'운영자 메뉴'});
  expect(within(nav).getByRole('link',{name:'API 문서'})).toHaveAttribute('href','/swagger/');
  expect(within(nav).queryByText('개요')).not.toBeInTheDocument();
  expect(within(nav).queryByText('학습 실행')).not.toBeInTheDocument();
  await userEvent.click(within(nav).getByText('사용자 관리'));
  expect(await screen.findByRole('heading',{name:'사용자 관리',level:1})).toBeInTheDocument();
  const accordion=within(nav).getByRole('button',{name:'장애복구 관리'});
  expect(accordion).toHaveAttribute('aria-expanded','true');
  await userEvent.click(accordion);
  expect(accordion).toHaveAttribute('aria-expanded','false');
  await userEvent.click(accordion);
  await userEvent.click(within(nav).getByRole('button',{name:'GPU 현황'}));
  expect(await screen.findByRole('heading',{name:'장애복구 관리'})).toBeInTheDocument();
  expect(window.location.pathname).toBe('/admin');
  expect(screen.getByText('GPU 자원과 학습 작업의 장애·복구 상태를 확인합니다.')).toBeInTheDocument();
 });
 it.each([['learner','user'],['admin','user'],['admin','root']] as const)('does not expose operator navigation to %s with role %s',async(username,role)=>{
  window.history.replaceState(null,'','/admin');
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({username,role})));
  render(<App/>);
  await screen.findByRole('alert');
  expect(screen.queryByRole('navigation',{name:'운영자 메뉴'})).not.toBeInTheDocument();
 });
});


it('training navigation has overview and execution without API documentation',async()=>{
 backend([]);render(<App/>);
 await screen.findByRole('heading',{name:'내 학습'});
 const nav=screen.getByRole('navigation',{name:'주 메뉴'});
 expect(within(nav).getByText('개요')).toBeInTheDocument();
 expect(within(nav).getByText('학습 실행')).toBeInTheDocument();
 expect(within(nav).queryByRole('link',{name:'API 문서'})).not.toBeInTheDocument();
});

it.each(['admin','admin_songyi'])('lets operator %s switch workspaces below the sidebar tabs',async(username)=>{
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(url.includes('/auth/session'))return Response.json({username,role:'operator',isRoot:username==='admin'});
  if(url.includes('/admin/gpus'))return Response.json({cluster:'eks-a',inventoryStatus:'no_data',observedAt:new Date().toISOString(),metricsStatus:'no_data',nodes:[],devices:[]});
  return Response.json({items:[]});
 }));
 render(<App/>);
 const training=screen.getByRole('navigation',{name:'주 메뉴'});
 const enter=await within(training).findByRole('button',{name:'운영자 페이지로 가기'});
 expect(screen.queryByRole('link',{name:'운영자 관리'})).not.toBeInTheDocument();
 await userEvent.click(enter);
 const admin=await screen.findByRole('navigation',{name:'운영자 메뉴'});
 await userEvent.click(await within(admin).findByRole('button',{name:'사용자 페이지로 가기'}));
 await waitFor(()=>expect(window.location.pathname).toBe('/trainings'));
 expect(await screen.findByRole('navigation',{name:'주 메뉴'})).toBeInTheDocument();
});
it('does not expose the administrator workspace switch to regular users',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/auth/session')?Response.json({username:'learner',role:'user'}):Response.json({items:[]})));
 render(<App/>);
 await screen.findByRole('button',{name:'learner 프로필'});
 expect(screen.queryByRole('button',{name:'운영자 페이지로 가기'})).not.toBeInTheDocument();
});
