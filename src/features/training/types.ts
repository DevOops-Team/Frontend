// 백엔드 API 응답 모양. 정본은 Backend api/openapi.yaml(Swagger)이다.
// 필드 이름은 camelCase이고, config.json 키만 snake_case 그대로다.

// Backend가 Kafka job.lifecycle 사건으로 정한다 (GPU-146). RECOVERING: 재배치로 다음 세대 대기, CANCELLED: 중지.
// STOPPING: 사용자가 중단해 JobSet은 지웠고 종료 사건(job.cancelled)을 기다리는 중 (GPU-204).
export type JobStatus = 'QUEUED' | 'ADMITTED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'RECOVERING' | 'CANCELLED' | 'STOPPING';

export interface HyperparameterDef {
  key: string;
  level: 'basic' | 'advanced';
  type: 'integer' | 'number';
  nullable?: boolean;
  default: number | null;
  min?: number;
  exclusiveMin?: number;
  max?: number;
}

// GET /api/training/options. 어떤 Hugging Face 모델 폴더든 받으므로 기본값 · 범위는 하나다.
export interface TrainingOptions {
  strategies: { name: string; minGpus: number; checkpointFormat: string }[];
  defaultStrategy: string;
  // 학습 방식 (GPU-262). 옛 백엔드는 이 칸이 없다 → 화면은 full만 보여 준다
  finetunes?: FinetuneOption[];
  defaultFinetune?: string;
  gpus: { min: number; max: number; default: number; options: number[] };
  datasetFormat: string;
  hyperparameters: HyperparameterDef[];
  limits: { maxModelBytes: number; maxDataBytes: number; maxTrainBytes: number; maxFiles: number };
  // 저장 간격 계산 입력 (GPU-261): C = 저장 파라미터 수 · bytesPerParam ÷ 쓰는 Pod 수 ÷ writeBytesPerSecond
  // everySteps > 0이면 τ 대신 그 step마다 저장 (GPU-298, 옛 백엔드는 이 칸이 없다)
  checkpoint: { everySteps?: number; bytesPerParam: number; writeBytesPerSecond: number; mtbfSeconds: number; minIntervalSeconds: number };
  // 학습 이름 → S3 고정 데이터셋 (GPU-160). 이 이름을 적으면 모델 · 데이터 · 학습 코드를 올리지 않고 spec.dataset으로 제출한다.
  // 옛 백엔드는 이 칸이 없다
  namedDatasets?: NamedDataset[];
}

export interface NamedDataset { name: string; id: string; version: number }

export interface LoraConfig {
  r: number;
  alpha: number;
  dropout: number;
  target_modules: string[];
}

export interface FinetuneOption {
  name: string; // full · qlora
  strategies: string[]; // 이 학습 방식을 쓸 수 있는 분산 방식 (QLoRA는 fsdp만)
  lora?: LoraConfig;
}

export interface CheckpointPolicy {
  every_steps?: number; // schema 4 (GPU-298): 0보다 크면 고정 step 간격, 0이면 interval_seconds
  interval_seconds: number;
  estimated_save_seconds: number;
  mtbf_seconds: number;
  warmup_measure_steps: number;
}

export interface TrainConfig {
  schema_version: number;
  model: string;
  training_mode: string;
  checkpoint_format: string;
  dataset: { uri: string; format: string; manifest_sha256: string };
  epochs: number;
  max_steps: number | null;
  batch_size_per_gpu: number;
  learning_rate: number;
  warmup_steps: number;
  seed: number;
  world_size: number;
  checkpoint_policy: CheckpointPolicy;
  finetune?: { method: string; lora: LoraConfig | null }; // schema 3 (GPU-262)
}

export interface Progress {
  status: string;
  generation: number;
  step: number;
  totalSteps: number;
  loss: number;
  lastCheckpointStep: number;
  nodeName?: string;
  updatedAt: string;
  held?: boolean; // 화면에서만: 새 세대가 아직 진행률을 보내지 않아 이전 세대의 마지막 값을 보여 주는 중 (GPU-327)
}

export interface Job {
  id: string;
  name: string;
  model: string;
  strategy: string;
  finetune?: string; // GPU-262 전에 제출한 학습은 없음 = full
  gpus: number;
  status: JobStatus;
  statusMessage?: string;
  generation: number;
  jobsetName: string;
  queue: string;
  cluster?: string;
  phase: string;
  dataset?: { id: string; version: number; format?: string; manifestSha256?: string };
  hyperparameters?: Record<string, unknown>;
  configSha256?: string;
  recoveryCount: number;
  createdAt: string;
  updatedAt: string;
  config?: TrainConfig;
  images?: Record<string, string>;
  progress: Progress | null;
}

export interface JobEvent {
  jobId: string;
  key: string;
  time: string;
  lastTime: string;
  cluster: string;
  source: string;
  reason: string;
  message: string;
  type: 'Normal' | 'Warning';
  object: string;
  count: number;
}

export interface JobFile {
  kind: 'code' | 'data';
  name: string;
  size: number;
}

// POST /api/jobs의 첫 파트 "spec". 모델 폴더와 학습 데이터는 파일 파트로 따로 보낸다.
export interface SubmitSpec {
  name?: string;
  strategy: string;
  finetune?: string; // full · qlora (GPU-262). 없으면 백엔드 기본값
  gpus: number;
  hyperparameters: Record<string, number | null>;
  // S3 고정 데이터셋 datasets/<id>/v<version>/ (GPU-200 · GPU-160). 있으면 파일 파트를 보내지 않는다
  dataset?: { id: string; version: number };
  // POST /api/uploads로 S3에 직접 올린 업로드 (GPU-278). 있으면 파일 파트를 보내지 않는다
  upload?: { id: string };
}

// POST /api/uploads (GPU-278): 파일마다 presigned PUT. headers는 서명된 값이라 그대로 보낸다
export interface UploadTicket {
  id: string;
  expiresAt: string;
  // 작은 파일은 url · headers(PUT 하나), 큰 파일은 parts(S3 multipart 조각마다 PUT)
  files: { path: string; url?: string; headers?: Record<string, string>; parts?: { number: number; size: number; url: string; headers: Record<string, string> }[] }[];
}

export interface CreatedJob {
  id: string;
  name: string;
  status: JobStatus;
  generation: number;
  jobsetName: string;
  queue: string;
  config: TrainConfig;
  configSha256: string;
  createdAt: string;
}

export interface FilePreview {
  text: string;
  truncated: boolean;
  totalSize: number;
}

// GET /api/jobs/{id}/model: 학습이 끝난 작업의 최종 모델 = 마지막 승인 체크포인트 (ADR-30).
export interface TrainedModelFile {
  name: string;
  size: number;
  sha256: string;
}

export interface TrainedModel {
  jobId: string;
  generation: number;
  step: number;
  format: string; // fsdp-dcp · ddp-pt
  worldSize: number;
  sizeBytes: number;
  approvedAt: string;
  files: TrainedModelFile[];
}

// GET /api/jobs/:id/checkpoints (GPU-369): 승인된 체크포인트 전부, step 순. 학습 중에도 조회된다.
// 하나를 고르면 GET /api/jobs/:id/checkpoints/:generation/:step 이 TrainedModel 형식으로 파일 목록을 준다.
export interface Checkpoint {
  generation: number;
  step: number;
  format: string;
  worldSize: number;
  sizeBytes: number;
  approvedAt: string;
}
export interface CheckpointList { jobId: string; checkpoints: Checkpoint[] }

// GET /api/jobs/:id/loss (GPU-367): 이동평균 loss 곡선, step 순.
// step_average: 최근 100 step 평균 · time_average: 최근 5분 표본 평균 (예전 trainer 이미지) · none: 아직 없음
export interface LossPoint { step: number; loss: number }
// 학습 화면 타임라인 (GPU-368): 사용자에게 보여 줄 사건만. 오래된 것부터.
export type TimelineKind = 'started' | 'user_stopped' | 'restart_requested' | 'resumed' | 'completed' | 'failed';
export interface TimelineEntry {
  time: string;
  generation: number;
  kind: TimelineKind;
  cluster?: string;
  fromStep?: number; // resumed: 이어받은 승인 체크포인트 step
  message?: string; // failed: 거절 사유
}

// 복구 판단 기준 (ADR-55): Unleash 플래그 recovery.<기준>이 작업마다 기존(baseline) · 신규(candidate)를 고른다.
// 기준 이름: baseline(기존) · candidate · 그 밖의 variant 이름 (GPU-439)
export type Criterion = string;
export interface CriterionAssignment {
  key: string;
  assigned: Criterion;
  title?: string;
  options?: { name: string; label: string; text: string }[]; // 기준 목록, 화면 순서
  baseline?: string; // 기존 기준 한 줄
  candidate?: string; // 신규 기준 한 줄
}
export interface RecoveryCriteria {
  jobId: string;
  testName?: string; // 시험 라벨 devoops/ff-test
  flagStatus: 'available' | 'unavailable' | 'disabled';
  flags: CriterionAssignment[];
  lastRecoveryStatus: 'available' | 'not_recorded' | 'no_recovery' | 'unavailable' | 'identity_mismatch';
  lastRecovery?: { recoveryId: string; criteria: Record<string, Criterion> };
}

export interface LossHistory { source: 'step_average' | 'time_average' | 'none'; points: LossPoint[] }
