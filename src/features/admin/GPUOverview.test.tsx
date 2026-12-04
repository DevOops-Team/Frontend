import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GPUOverview } from './GPUOverview';

afterEach(() => vi.unstubAllGlobals());
it('shows real CPU-only nodes and clearly separates absent telemetry from zero utilization', async () => {
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({cluster:'eks-a',inventoryStatus:'ok',clusters:['eks-a','eks-b'],observedAt:'2026-12-04T00:00:00Z',metricsStatus:'no_data',nodes:[{name:'worker1',ready:true,unschedulable:false,registered:false,product:'',capacity:0,allocatable:0,requested:0,unallocated:0,pods:[]}],devices:[]}))));
 render(<GPUOverview />);
 expect(await screen.findByRole('rowheader',{name:'worker1'})).toBeInTheDocument();
 expect(screen.getByText('GPU 미등록')).toBeInTheDocument();
 expect(screen.getByText(/사용률·메모리·온도 지표가 없습니다/)).toBeInTheDocument();
 expect(screen.queryByText('0%')).not.toBeInTheDocument();
});
it('shows a fetch error without inventing an empty inventory',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response('{}',{status:403})));
 render(<GPUOverview />);
 expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 403');
 expect(screen.queryByText('등록된 노드가 없습니다.')).not.toBeInTheDocument();
});
it('renders GPU requests, job identity and partially missing device metrics',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({cluster:'eks-a',inventoryStatus:'ok',clusters:['eks-a','eks-b'],observedAt:new Date().toISOString(),metricsStatus:'partial',nodes:[{name:'gpu1',ready:true,unschedulable:true,registered:true,product:'NVIDIA T4',capacity:2,allocatable:2,requested:1,unallocated:1,pods:[{namespace:'training',name:'trainer-0',jobId:'abc123',generation:'2',phase:'Running',requested:1}]}],devices:[{node:'gpu1',uuid:'GPU-1',index:'0',product:'T4',sampledAt:new Date().toISOString(),utilization:25,memoryUsedMiB:1024,memoryFreeMiB:15360,temperature:null}]}))));
 render(<GPUOverview />);
 expect(await screen.findByRole('button',{name:'training/trainer-0 · abc123 흐름 보기'})).toBeInTheDocument();
 expect(screen.getByText('25%')).toBeInTheDocument();
 expect(screen.getByText('배치 중지')).toBeInTheDocument();
 expect(screen.getByText(/일부 지표가 누락되었거나/)).toBeInTheDocument();
});

it('missing EKS collection never looks like a healthy cluster with zero GPUs',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({cluster:'eks-b',clusters:['eks-a','eks-b'],inventoryStatus:'no_data',observedAt:new Date().toISOString(),metricsStatus:'no_data',nodes:[],devices:[]}))));
 render(<GPUOverview />);
 expect(await screen.findByText(/EKS 미구축 또는 수집 미연결/)).toBeInTheDocument();
 expect(screen.queryByText('0개')).not.toBeInTheDocument();
 expect(screen.queryByText('등록된 GPU 노드가 없습니다.')).not.toBeInTheDocument();
});
