import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminPage } from './AdminPage';

afterEach(() => vi.unstubAllGlobals());
it('loads real incidents of every origin and opens the selected job flow', async () => {
 const event = { id:'fault1',type:'fault.detected',time:'2026-12-04T01:00:00Z',jobId:'abc123',generation:1,cluster:'eks-a',node:'node-1',source:'classifier',class:'failure',origin:'platform',category:'infra',recoveryId:'r1',phase:'isolate_migrate',reason:'',message:'node lost' };
 const fetchMock = vi.fn(async (url:string) => new Response(JSON.stringify({items:url.includes('includeLifecycle')?[{...event,id:'resume',type:'job.resumed',generation:2,message:'resumed from checkpoint'}]:[event],nextCursor:null})));
 vi.stubGlobal('fetch', fetchMock);
 render(<AdminPage />);
 expect(await screen.findByText('node lost')).toBeInTheDocument();
 expect(screen.queryByText('목업')).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole('button',{name:'abc123 흐름 보기'}));
 expect(await screen.findByText('resumed from checkpoint')).toBeInTheDocument();
 expect(fetchMock.mock.calls.some(([url])=>url.includes('jobId=abc123')&&url.includes('includeLifecycle=true'))).toBe(true);
});
it('shows a data error without generating a simulated recovery', async () => {
 vi.stubGlobal('fetch', vi.fn(async()=>new Response('{}',{status:502})));
 render(<AdminPage />);
 expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(/조회 실패|불러오지 못했습니다/);
 expect(screen.queryByText('다음 단계')).not.toBeInTheDocument();
});
