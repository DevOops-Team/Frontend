export const stages = [
  { status: 'RUNNING', title: '정상 실행', detail: '체크포인트 저장 · gpu-worker-01에서 학습 중' },
  { status: 'HOLD', title: '장애 감지 · HOLD', detail: 'Node NotReady 감지. 자동 복구를 보류하고 할당 GPU를 반환했습니다.' },
  { status: 'HOLD', title: '외부 조치 대기', detail: '관리자가 원인 분석 결과를 확인하고 서버에서 직접 조치합니다.' },
  { status: 'RECOVERING', title: '외부 조치 감지', detail: 'Node Ready 및 GPU device plugin 정상화 감지. 체크포인트를 복원합니다.' },
  { status: 'RUNNING', title: '자동 재개', detail: '컨트롤러가 HOLD를 해제하고 gpu-worker-02에 재배치했습니다.' },
  { status: 'SUCCEEDED', title: '학습 완료', detail: '최종 모델 저장 완료. GPU 할당을 반환했습니다.' },
];
export function snapshot(step: number) {
  const active = step === 0 || step === 3 || step === 4;
  const jobs = [
    { id: 'job-1042', name: 'llama-3.2-finetune', status: stages[step].status, gpus: 4, node: active ? (step === 0 ? 'gpu-worker-01' : 'gpu-worker-02') : '—', allocated: active ? 4 : 0 },
    { id: 'job-1041', name: 'qwen-embedding', status: 'RUNNING', gpus: 2, node: 'gpu-worker-03', allocated: 2 },
    { id: 'job-1040', name: 'bert-classifier', status: 'RUNNING', gpus: 2, node: 'gpu-worker-03', allocated: 2 },
    { id: 'job-1043', name: 'mistral-evaluation', status: 'QUEUED', gpus: 4, node: '—', allocated: 0 },
    { id: 'job-1039', name: 'resnet-experiment', status: 'FAILED', gpus: 1, node: '—', allocated: 0 },
    { id: 'job-1038', name: 'gpt2-baseline', status: 'SUCCEEDED', gpus: 2, node: '—', allocated: 0 },
  ];
  const nodes = ['gpu-worker-01', 'gpu-worker-02', 'gpu-worker-03'].map((name, i) => ({
    name, capacity: 8, model: i === 2 ? 'NVIDIA A100' : 'NVIDIA H100',
    ready: !(i === 0 && (step === 1 || step === 2)),
    used: jobs.filter(j => j.node === name).reduce((sum, j) => sum + j.allocated, 0),
  }));
  const allocated = jobs.reduce((sum, j) => sum + j.allocated, 0);
  return { jobs, nodes, allocated, total: 24, available: nodes.filter(n => n.ready).reduce((sum, n) => sum + n.capacity - n.used, 0), unavailable: nodes.filter(n => !n.ready).reduce((sum, n) => sum + n.capacity, 0) };
}
