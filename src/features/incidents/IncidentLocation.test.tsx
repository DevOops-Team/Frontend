import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { IncidentLocation } from './IncidentLocation';
import type { IncidentEvent } from './types';
afterEach(cleanup);
const event={id:'done',type:'recovery.completed',cluster:'eks-a',node:'fault-node',reason:'',message:'',phase:'RECOVERED'} as IncidentEvent;
it('never treats a fault node as a verified recovery destination',()=>{
 render(<IncidentLocation event={event}/>);
 expect(screen.getByText('fault-node')).toBeInTheDocument();
 expect(screen.getByText('사건 기록 노드 · 복구 후 배치 비교 불가')).toBeInTheDocument();
 expect(screen.queryByText('다른 노드로 재배치')).not.toBeInTheDocument();
});
it('shows explicit previous/current placement evidence without claiming physical node or Pod identity',()=>{
 render(<IncidentLocation event={{...event,placement:{cluster:'eks-b',generation:2,sourceEventId:'new',previousSourceEventId:'old',previousNodes:['n1'],previousCluster:'eks-a',evidence:'node_name',nodes:[{name:'n2',relation:'different_node'}]}}}/>);
 expect(screen.getByText('n2')).toBeInTheDocument();
 expect(screen.getByText('다른 노드로 재배치')).toBeInTheDocument();
 expect(screen.getByText(/복구 후 클러스터: eks-b/)).toBeInTheDocument();
 expect(screen.queryByText('fault-node')).not.toBeInTheDocument();
});
it('distinguishes matching node names from missing evidence',()=>{
 render(<IncidentLocation event={{...event,placement:{cluster:'eks-a',generation:2,sourceEventId:'new',evidence:'node_name',nodes:[{name:'n1',relation:'same_node_name'},{name:'n2',relation:'unknown'}]}}}/>);
 expect(screen.getByText('이전 배치와 같은 노드명')).toBeInTheDocument();
 expect(screen.getByText('이전 배치 정보 부족 · 비교 불가')).toBeInTheDocument();
});
