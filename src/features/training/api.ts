import type { CheckpointList, CreatedJob, FilePreview, Job, JobEvent, JobFile, JobStatus, LossHistory, RecoveryCriteria, SubmitSpec, TimelineEntry, TrainedModel, TrainingOptions, UploadTicket } from './types';
import { hashFile, type FileHash } from './lib/sha256';
import { forgetHeldProgress, holdProgress } from './lib/progress';

// 백엔드 API 클라이언트. 개발 서버에서는 Vite 프록시가 /api를 백엔드로 넘긴다(vite.config.ts).
// 실패를 가짜 데이터로 덮지 않고 ApiError로 화면까지 올린다.

export const JOB_LIST_POLL_MS = 5000; // 서비스 API 명세 §1: 목록 5초, 상세 3초
export const JOB_DETAIL_POLL_MS = 3000;
// FAILED는 끝이 아닐 수 있다: 복구 컨트롤러가 다음 세대를 내면 QUEUED → RUNNING으로 바뀐다 (GPU-300).
export const JOB_FAILED_POLL_MS = 10000;

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: string;
  code?: string;
  fields?: { field: string; message: string }[];
}

async function failure(res: Response): Promise<ApiError> {
  let body: ErrorBody = {};
  try {
    body = (await res.json()) as ErrorBody;
  } catch {
    // 프록시가 돌려준 HTML 등 JSON이 아닌 응답
  }
  const fields = body.fields?.map((f) => `${f.field}: ${f.message}`).join(', ');
  const base = body.error ?? `백엔드 응답 오류 (HTTP ${res.status})`;
  return new ApiError(fields ? `${base} (${fields})` : base, res.status, body.code);
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = init ? await fetch(url, init) : await fetch(url);
  if (!res.ok) throw await failure(res);
  return (await res.json()) as T;
}

async function items<T>(url: string): Promise<T[]> {
  return (await request<{ items: T[] }>(url)).items;
}

async function preview(url: string): Promise<FilePreview> {
  const res = await fetch(url);
  if (!res.ok) throw await failure(res);
  return {
    text: await res.text(),
    truncated: res.headers.get('X-Truncated') === 'true',
    totalSize: Number(res.headers.get('X-Total-Size') ?? 0),
  };
}

const seg = encodeURIComponent;

export const listJobs = async () => (await items<Job>('/api/jobs')).map(holdProgress);
export const getJob = async (id: string) => holdProgress(await request<Job>(`/api/jobs/${seg(id)}`));
export const jobEvents = (id: string) => request<JobEvent[]>(`/api/jobs/${seg(id)}/events`);
export const jobFiles = (id: string) => request<JobFile[]>(`/api/jobs/${seg(id)}/files`);
export const jobLoss = (id: string) => request<LossHistory>(`/api/jobs/${seg(id)}/loss`);
export const jobTimeline = (id: string) => request<TimelineEntry[]>(`/api/jobs/${seg(id)}/timeline`);
// ADR-55: 이 작업에 배정된 복구 판단 기준과 마지막 복구에 실제 쓴 기준
export const jobRecoveryCriteria = (id: string) => request<RecoveryCriteria>(`/api/jobs/${seg(id)}/recovery-criteria`);
export const jobFile = (id: string, kind: string, name: string) => preview(`/api/jobs/${seg(id)}/files/${seg(kind)}/${seg(name)}`);

// 학습 완료 모델. 학습 중이면 409 NOT_FINISHED, 승인 체크포인트가 없으면 404.
// 파일 링크는 백엔드가 누를 때마다 S3 presigned URL을 만들어 302로 보내므로, 브라우저가 S3에서 직접 받는다.
export const getTrainedModel = (id: string) => request<TrainedModel>(`/api/jobs/${seg(id)}/model`);
export const modelFileUrl = (id: string, name: string) => `/api/jobs/${seg(id)}/model/files/${seg(name)}`;
// 학습 중간 체크포인트 (GPU-369). 파일은 누를 때 백엔드가 presigned URL로 보낸다 (모델 파일과 같음).
export const listCheckpoints = (id: string) => request<CheckpointList>(`/api/jobs/${seg(id)}/checkpoints`);
export const getCheckpoint = (id: string, generation: number, step: number) =>
  request<TrainedModel>(`/api/jobs/${seg(id)}/checkpoints/${generation}/${step}`);
export const checkpointFileUrl = (id: string, generation: number, step: number, name: string) =>
  `/api/jobs/${seg(id)}/checkpoints/${generation}/${step}/files/${seg(name)}`;

export const getOptions = () => request<TrainingOptions>('/api/training/options');

// 끝난 학습 삭제 (GPU-196): S3의 체크포인트 · 최종 모델 · 올린 파일을 모든 버전까지 영구 삭제한 뒤 목록에서 뺀다. 성공은 204.
export async function deleteJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${seg(id)}`, { method: 'DELETE' });
  if (!res.ok) throw await failure(res);
  forgetHeldProgress(id);
}

// 학습 중단 (GPU-204): 대기 · 실행 중인 학습의 JobSet을 지운다. 성공은 202이고 상태는 STOPPING → CANCELLED로 바뀐다.
// 복구 중이면 409 RECOVERING, 이미 끝났으면 409 FINISHED.
export async function stopJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${seg(id)}/stop`, { method: 'POST' });
  if (!res.ok) throw await failure(res);
}

// 학습 다시 시작 (GPU-240): 중단한(CANCELLED) 학습을 새 세대로 다시 제출해 마지막 승인 체크포인트부터 이어서 학습한다.
// 성공은 202이고 상태는 다시 QUEUED부터. 아직 중단 중이면 409 STOPPING, 중단한 학습이 아니면 409 NOT_STOPPED · FINISHED.
export async function restartJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${seg(id)}/restart`, { method: 'POST' });
  if (!res.ok) throw await failure(res);
}

// 업로드할 파일 하나. path는 모델 폴더 안 경로(폴더명/...) 또는 데이터 · 학습 코드 파일 이름이다.
export interface UploadFile {
  path: string;
  file: Blob;
}

export interface Upload {
  done: Promise<CreatedJob>;
  abort: () => void;
}

// POST /api/jobs (multipart). 첫 파트는 spec(JSON), 이어서 model/<폴더>/<경로> · data/<파일> · train/<파일>.py.
// train.py는 학습 환경 이미지에 없고, 올린 파일이 학습 Pod의 /data/code/train.py로 들어간다.
// 경로는 파트 이름에 넣는다: 서버가 파일명은 기본 이름만 쓰기 때문이다.
// 진행률을 보여 주려고 fetch 대신 XMLHttpRequest를 쓴다 (fetch는 업로드 진행 이벤트가 없다).
// spec.dataset(S3 고정 데이터셋)으로 낼 때는 파일 없이 spec만 보낸다 (model · data 빈 배열, train null).
export function createJob(spec: SubmitSpec, model: UploadFile[], data: UploadFile[], train: UploadFile | null, onProgress: (sent: number, total: number) => void): Upload {
  const form = new FormData();
  form.append('spec', new Blob([JSON.stringify(spec)], { type: 'application/json' }), 'spec.json');
  for (const f of model) form.append(`model/${f.path}`, f.file, f.path.split('/').pop());
  for (const f of data) form.append(`data/${f.path}`, f.file, f.path);
  if (train) form.append(`train/${train.path}`, train.file, train.path);

  const xhr = new XMLHttpRequest();
  const done = new Promise<CreatedJob>((resolve, reject) => {
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded, e.total); };
    xhr.onload = () => {
      let body: { error?: string; code?: string; fields?: { field: string; message: string }[] } & Partial<CreatedJob> = {};
      try { body = JSON.parse(xhr.responseText) as typeof body; } catch { /* 프록시 HTML 등 */ }
      if (xhr.status === 201) { resolve(body as CreatedJob); return; }
      const fields = body.fields?.map((f) => `${f.field}: ${f.message}`).join(', ');
      const base = body.error ?? `백엔드 응답 오류 (HTTP ${xhr.status})`;
      reject(new ApiError(fields ? `${base} (${fields})` : base, xhr.status, body.code));
    };
    xhr.onerror = () => reject(new ApiError('업로드 중 연결이 끊겼습니다.', 0));
    xhr.onabort = () => reject(new ApiError('업로드를 취소했습니다.', 0, 'ABORTED'));
  });
  xhr.open('POST', '/api/jobs');
  xhr.send(form);
  return { done, abort: () => xhr.abort() };
}

export interface JobForm {
  name: string;
  strategy: string;
  finetune?: string; // full · qlora (GPU-262)
  gpus: number;
}

// 입력하지 않은 값: 이름은 백엔드가 {모델 폴더}-{id}로 짓고, 바꾸지 않은 hyperparameters는 기본값을 쓴다.
export function buildSpec(f: JobForm, hyperparameters: Record<string, number | null> = {}): SubmitSpec {
  const name = f.name.trim();
  return { ...(name ? { name } : {}), strategy: f.strategy, ...(f.finetune ? { finetune: f.finetune } : {}), gpus: f.gpus, hyperparameters };
}

// 화면이 더 읽지 않아도 되는 상태. STOPPING은 곧 CANCELLED가 되므로 계속 읽는다.
export function isTerminal(s: JobStatus): boolean {
  return s === 'SUCCEEDED' || s === 'FAILED' || s === 'CANCELLED';
}

// 상세 화면이 다음에 다시 읽을 때까지의 시간. null이면 더 읽지 않는다.
// FAILED는 복구로 다음 세대가 올 수 있어 간격만 늘려 계속 읽는다 (GPU-300).
export function detailPollDelay(s: JobStatus): number | null {
  if (s === 'SUCCEEDED' || s === 'CANCELLED') return null;
  return s === 'FAILED' ? JOB_FAILED_POLL_MS : JOB_DETAIL_POLL_MS;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// 학습 제출: 브라우저 → S3 직접 업로드 (GPU-278).
// devoops.site는 Cloudflare 프록시(요청 본문 100MB 제한)를 거치므로 모델 폴더를 /api/jobs multipart로 보낼 수 없다.
// ① 파일마다 SHA-256(큰 파일은 64MiB 조각마다도) → ② POST /api/uploads로 presigned URL(작은 파일은 PUT 하나,
// 큰 파일은 S3 multipart 조각마다) → ③ S3에 PUT: 최대 4개 동시, 실패한 PUT만 다시(3번까지) → ④ POST /api/jobs에
// spec.upload.id만(Backend가 multipart를 확인 · 완료). 진행률은 S3로 보낸 바이트만 센다(해시는 로컬이라 보여 주지 않음).
// /api/uploads가 없는 옛 백엔드(404)면 예전 multipart/form-data로 보낸다. 파일이 없으면(S3 고정 데이터셋) spec만 보낸다.
export const PART_BYTES = 64 << 20;
const PUT_CONCURRENCY = 4;
const PUT_ATTEMPTS = 3;

export function submitJob(spec: SubmitSpec, model: UploadFile[], data: UploadFile[], train: UploadFile | null, onProgress: (sent: number, total: number) => void): Upload {
  let aborted = false;
  const active = new Set<{ abort: () => void }>();
  const files = [
    ...model.map((f) => ({ path: `model/${f.path}`, file: f.file })),
    ...data.map((f) => ({ path: `data/${f.path}`, file: f.file })),
    ...(train ? [{ path: `train/${train.path}`, file: train.file }] : []),
  ];
  const total = Math.max(1, files.reduce((n, f) => n + f.file.size, 0));
  const stop = () => { if (aborted) throw new ApiError('업로드를 취소했습니다.', 0, 'ABORTED'); };
  const track = <T,>(h: { done: Promise<T>; abort: () => void }) => {
    active.add(h);
    return h.done.finally(() => active.delete(h));
  };

  const done = (async (): Promise<CreatedJob> => {
    if (files.length === 0) return track(createJob(spec, [], [], null, () => {}));
    const hashes: FileHash[] = [];
    for (const f of files) {
      try {
        hashes.push(await hashFile(f.file, () => aborted, PART_BYTES));
      } catch (e) {
        stop();
        throw e;
      }
    }
    stop();
    const res = await fetch('/api/uploads', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partBytes: PART_BYTES, files: files.map((f, i) => ({ path: f.path, size: f.file.size, ...hashes[i] })) }),
    });
    if (res.status === 404 || res.status === 405) return track(createJob(spec, model, data, train, onProgress)); // 옛 백엔드
    if (!res.ok) throw await failure(res);
    const ticket = (await res.json()) as UploadTicket;

    // PUT 할 일: 작은 파일은 통째로, multipart 파일은 조각마다 (Blob.slice라 메모리에 복사하지 않음)
    const byPath = new Map(files.map((f) => [f.path, f.file]));
    const puts: { url: string; headers: Record<string, string>; body: Blob }[] = [];
    for (const t of ticket.files) {
      const file = byPath.get(t.path);
      if (!file) throw new ApiError(`업로드 목록에 없는 파일: ${t.path}`, 0);
      if (t.parts?.length) {
        for (const p of t.parts) puts.push({ url: p.url, headers: p.headers, body: file.slice((p.number - 1) * PART_BYTES, (p.number - 1) * PART_BYTES + p.size) });
      } else if (t.url) {
        puts.push({ url: t.url, headers: t.headers ?? {}, body: file });
      }
    }
    const loaded = new Array<number>(puts.length).fill(0);
    // 화면 진행률은 뒤로 가지 않는다 (GPU-333). 실패한 PUT을 다시 보낼 때 그 PUT의 값이 0으로 돌아가
    // 진행률이 최대 64MiB × 동시 4개만큼 떨어졌다 다시 오르며 튀었다. 다시 보낸 양이 앞선 값을 넘을 때까지 머문다.
    let shown = 0;
    const report = () => {
      shown = Math.max(shown, Math.min(loaded.reduce((a, b) => a + b, 0), total - 1));
      onProgress(shown, total);
    };
    let next = 0;
    const worker = async () => {
      while (next < puts.length) {
        const i = next++;
        for (let attempt = 1; ; attempt++) {
          stop();
          try {
            await track(putObject(puts[i].url, puts[i].headers, puts[i].body, (n) => { loaded[i] = n; report(); }));
            loaded[i] = puts[i].body.size;
            report();
            break;
          } catch (e) {
            loaded[i] = 0;
            report();
            const retryable = e instanceof ApiError && e.code !== 'ABORTED' && (e.status === 0 || e.status >= 500);
            if (aborted || !retryable || attempt >= PUT_ATTEMPTS) throw e;
            await new Promise((r) => setTimeout(r, 1000 * attempt));
          }
        }
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PUT_CONCURRENCY, puts.length) }, worker));
    } catch (e) {
      aborted = true; // 하나가 끝내 실패하면 나머지 PUT도 멈춘다
      active.forEach((h) => h.abort());
      throw e;
    }
    stop();
    onProgress(total, total);
    return track(createJob({ ...spec, upload: { id: ticket.id } }, [], [], null, () => {}));
  })();
  return { done, abort: () => { aborted = true; active.forEach((h) => h.abort()); } };
}

// S3 presigned PUT 하나(파일 또는 조각). 진행률 때문에 XMLHttpRequest. 서명된 헤더(x-amz-checksum-sha256)를 그대로 보낸다.
function putObject(url: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void): { done: Promise<void>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const done = new Promise<void>((resolve, reject) => {
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
      const code = /<Code>([^<]+)<\/Code>/.exec(xhr.responseText)?.[1];
      reject(new ApiError(`S3 업로드 실패 (HTTP ${xhr.status}${code ? `, ${code}` : ''}). URL이 만료됐으면 다시 시도하세요.`, xhr.status, code));
    };
    xhr.onerror = () => reject(new ApiError('S3에 연결할 수 없습니다 (네트워크 또는 버킷 CORS).', 0));
    xhr.onabort = () => reject(new ApiError('업로드를 취소했습니다.', 0, 'ABORTED'));
  });
  xhr.open('PUT', url);
  for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
  xhr.send(body);
  return { done, abort: () => xhr.abort() };
}

export const checkpointDownloadUrl = (id: string, generation: number, step: number) => `/api/jobs/${seg(id)}/checkpoints/${generation}/${step}/download`;
