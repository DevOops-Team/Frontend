export const stages = [
  { status: 'RUNNING', title: '정상 실행', detail: '체크포인트 저장 · GPU 클러스터 01의 Node 4대에서 학습 중' },
  { status: 'HOLD', title: '장애 감지 · HOLD', detail: 'Node NotReady 감지. 자동 복구를 보류하고 할당 GPU를 반환했습니다.' },
  { status: 'HOLD', title: '외부 조치 대기', detail: '관리자가 원인 분석 결과를 확인하고 서버에서 직접 조치합니다.' },
  { status: 'RECOVERING', title: '외부 조치 감지', detail: 'Node Ready 및 GPU device plugin 정상화 감지. 체크포인트를 복원합니다.' },
  { status: 'RUNNING', title: '자동 재개', detail: '컨트롤러가 HOLD를 해제하고 GPU 클러스터 02의 Node 4대에 재배치했습니다.' },
  { status: 'SUCCEEDED', title: '학습 완료', detail: '최종 모델 저장 완료. GPU 할당을 반환했습니다.' },
];
export function snapshot(step: number) {
  const active = step === 0 || step === 3 || step === 4;
  const names = (cluster: number, start: number, count: number) => Array.from({ length: count }, (_, i) => `gpu-worker-${cluster}-node-${String(start + i).padStart(2, '0')}`);
  const jobs = [
    { id: 'job-1042', name: 'llama-3.2-finetune', status: stages[step].status, gpus: 4, nodes: active ? names(step === 0 ? 1 : 2, 1, 4) : [], allocated: active ? 4 : 0 },
    { id: 'job-1041', name: 'qwen-embedding', status: 'RUNNING', gpus: 2, nodes: names(3, 1, 2), allocated: 2 },
    { id: 'job-1040', name: 'bert-classifier', status: 'RUNNING', gpus: 2, nodes: names(3, 3, 2), allocated: 2 },
    { id: 'job-1043', name: 'mistral-evaluation', status: 'QUEUED', gpus: 4, nodes: [], allocated: 0 },
    { id: 'job-1039', name: 'resnet-experiment', status: 'FAILED', gpus: 1, nodes: [], allocated: 0 },
    { id: 'job-1038', name: 'gpt2-baseline', status: 'SUCCEEDED', gpus: 2, nodes: [], allocated: 0 },
  ].map(j => ({ ...j, node: j.nodes.join(', ') || '—' }));
  const clusters = [1, 2, 3].map(id => ({
    name: `GPU 클러스터 ${String(id).padStart(2, '0')}`,
    nodes: names(id, 1, 5).map((name, index) => ({
      name, capacity: 1, instance: 'g4dn.xlarge', model: 'NVIDIA T4',
      ready: !(id === 1 && index === 0 && (step === 1 || step === 2)),
      used: jobs.some(j => j.nodes.includes(name)) ? 1 : 0,
      jobs: jobs.filter(j => j.nodes.includes(name)).map(j => j.name),
    })),
  }));
  const nodes = clusters.flatMap(c => c.nodes);
  const allocated = jobs.reduce((sum, j) => sum + j.allocated, 0);
  return { jobs, clusters, nodes, allocated, total: nodes.length, available: nodes.filter(n => n.ready).reduce((sum, n) => sum + n.capacity - n.used, 0), unavailable: nodes.filter(n => !n.ready).length };
}
