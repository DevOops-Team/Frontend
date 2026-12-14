import { useEffect, useId, useRef, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Field } from '@astryxdesign/core/Field';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Grid } from '@astryxdesign/core/Grid';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { HStack, Layout, LayoutContent, LayoutFooter, LayoutHeader, LayoutPanel, StackItem, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Step, Stepper } from '@astryxdesign/core/Stepper';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { buildSpec, errorMessage, getOptions, type UploadFile } from '../api';
import type { FinetuneOption, TrainingOptions } from '../types';
import { formatBytes } from '../lib/format';
import { parseHyperparameters, rangeText } from '../lib/hyperparameters';
import { Icon } from '@/shared/ui/Icon';
import { checkpointInterval, checkpointWriters, formatDuration, pickData, pickModel, pickTrain, readTensorShapes, savedParams, type PickedFile } from '../lib/upload';
import { uploads } from '../uploads';

const YOLO_DEFAULTS: Record<string, number> = { epochs: 100, batch_size_per_gpu: 8, learning_rate: 0.01, warmup_steps: 2400 }; // GPU-383: 백엔드 YOLO 기본값과 같게

const NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const STRATEGY_TEXT: Record<string, { tag: string; title: string; body: string; choice: string }> = {
  fsdp: { tag: '메모리 절약', title: '모델을 여러 GPU에 나눠 담을 때', body: '모델을 나눠 GPU 메모리를 절약합니다.', choice: '큰 모델을 여러 GPU에 나눠 담습니다.' },
  ddp: { tag: '적은 GPU', title: '모델이 GPU 한 장에 들어갈 때', body: '같은 모델로 데이터를 나눠 학습합니다.', choice: '모델을 GPU마다 복사하고 데이터를 나눠 학습합니다.' },
};
// 학습 방식 (GPU-262). QLoRA는 train.py가 config.json finetune을 읽어야 한다 (기본 train.py의 fit()은 Full만).
const FINETUNE_TEXT: Record<string, { label: string; tag: string; title: string; body: string }> = {
  full: { label: 'Full', tag: '모든 파라미터', title: '모델 전체를 학습할 때', body: '모든 가중치를 학습합니다. 체크포인트에 모델 전체와 옵티마이저가 들어갑니다.' },
  qlora: { label: 'QLoRA', tag: '4bit + 어댑터', title: '큰 모델을 적은 GPU 메모리로', body: '기본 가중치는 4bit로 얼리고 LoRA 어댑터만 학습합니다. 체크포인트가 작습니다. config.json finetune을 읽는 train.py가 필요합니다.' },
};
const finetuneLabel = (name: string | undefined) => FINETUNE_TEXT[name ?? 'full']?.label ?? (name ?? 'full');

interface Chosen<T> { pick: T; uploads: UploadFile[] }

function toPicked(list: FileList | File | File[] | null, relative: boolean): { picked: PickedFile[]; byPath: Map<string, File> } {
  const byPath = new Map<string, File>();
  const picked: PickedFile[] = [];
  const files = list instanceof File ? [list] : Array.from(list ?? []);
  for (const f of files) {
    const path = relative && f.webkitRelativePath ? f.webkitRelativePath : f.name;
    byPath.set(path, f);
    picked.push({ path, size: f.size });
  }
  return { picked, byPath };
}

// 로컬의 Hugging Face 모델 폴더, jsonl 학습 데이터, 학습 코드(train.py)를 골라 설정과 함께 올린다.
// 업로드는 앱 단위 큐(uploads)가 맡는다. 제출하면 바로 업로드 상세로 넘어가고, 다른 화면으로 가도 계속 올린다 (GPU-195).
export function CreatePipeline({ onSubmitted, onCancel }: { onSubmitted: (uploadKey: string) => void; onCancel: () => void }) {
  const [options, setOptions] = useState<TrainingOptions | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [model, setModel] = useState<Chosen<ReturnType<typeof pickModel>> | null>(null);
  const [data, setData] = useState<Chosen<ReturnType<typeof pickData>> | null>(null);
  const [train, setTrain] = useState<{ pick: ReturnType<typeof pickTrain>; upload: UploadFile | null } | null>(null);
  const [strategy, setStrategy] = useState('');
  const [finetune, setFinetune] = useState('full');
  // 모델 safetensors 헤더에서 읽은 텐서 모양: undefined = 읽는 중 · 아직 없음, null = 읽을 수 없음
  const [shapes, setShapes] = useState<Record<string, number[]> | null | undefined>(undefined);
  const [gpus, setGpus] = useState(0);
  const [hyper, setHyper] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const folderInput = useRef<HTMLInputElement>(null);
  const shapesFor = useRef(0); // 폴더를 다시 고르면 앞선 헤더 읽기 결과는 버린다
  const strategyGroup = useId();
  const finetuneGroup = useId();
  const isWide = useMediaQuery('(min-width: 1100px)');

  useEffect(() => {
    let live = true;
    getOptions().then((o) => {
      if (!live) return;
      setOptions(o);
      setStrategy(o.defaultStrategy);
      setFinetune(o.defaultFinetune ?? 'full');
      setGpus(o.gpus.default);
    }).catch((e: unknown) => { if (live) setLoadError(errorMessage(e)); });
    return () => { live = false; };
  }, []);

  const limits = options?.limits ?? { maxModelBytes: 0, maxDataBytes: 0, maxTrainBytes: 0, maxFiles: 0 };
  // 옛 백엔드(finetunes 없음)는 Full만
  const finetunes: FinetuneOption[] = options?.finetunes ?? [{ name: 'full', strategies: (options?.strategies ?? []).map((s) => s.name) }];
  const finetuneInfo = finetunes.find((f) => f.name === finetune);
  const allowed = (f: FinetuneOption, st: string) => f.strategies.includes(st);
  const strategyInfo = options?.strategies.find((s) => s.name === strategy);
  const minGpus = strategyInfo?.minGpus ?? 1;
  const strategyText = STRATEGY_TEXT[strategy] ?? { tag: '', title: strategy, body: '', choice: '' };
  // 고를 수 없는 값도 이유와 함께 보여 준다. 할당량이 늘면 백엔드 설정의 max만 올리면 된다.
  const gpuOptions = (options?.gpus.options ?? []).map((n) => ({
    n, reason: n < minGpus ? `${strategy.toUpperCase()}는 ${minGpus}개 이상` : options && n > options.gpus.max ? '현재 할당량 초과' : '',
  }));
  const parsed = parseHyperparameters(options?.hyperparameters ?? [], hyper);
  const nameError = name.trim() && !NAME.test(name.trim()) ? '학습 이름은 1~63자의 소문자 · 숫자 · 하이픈만 쓸 수 있습니다.' : '';
  // 이 이름이면 S3에 올려 둔 고정 데이터셋(모델 · 데이터 · train.py)으로 낸다: 모델 · 데이터 · 학습 코드 단계를 건너뛴다 (GPU-160)
  const named = options?.namedDatasets?.find((d) => d.name === name.trim()) ?? null;
  const isYolo = named?.id === 'yolo26n-visdrone';
  function chooseName(value: string) {
    setName(value);
    const nextYolo = options?.namedDatasets?.some((d) => d.name === value.trim() && d.id === 'yolo26n-visdrone');
    if (nextYolo && !isYolo) {
      setStrategy('ddp');
      setFinetune('full');
      setGpus(1);
      setHyper(Object.fromEntries(Object.entries(YOLO_DEFAULTS).map(([key, value]) => [key, String(value)])));
    }
  }
  const namedPath = named ? `datasets/${named.id}/v${named.version}/` : '';
  // 저장 간격 미리보기 (GPU-261, 백엔드와 같은 계산). 텐서 모양을 못 읽으면 Full은 폴더 크기 ÷ 2(16bit)로, QLoRA는 보여 주지 않는다
  const params = named ? 0 : shapes ? savedParams(shapes, finetuneInfo?.lora ?? null) : shapes === null && finetune === 'full' && model ? model.pick.bytes / 2 : 0;
  const ckpt = params > 0 && options?.checkpoint.bytesPerParam ? checkpointInterval(params, checkpointWriters(strategy, gpus), options.checkpoint) : null;
  const everySteps = options?.checkpoint.everySteps ?? 0; // 고정 step 간격 (GPU-298)
  const qloraProblem = named ? '' : finetune === 'qlora' && shapes === null ? 'QLoRA는 safetensors 모델 폴더만 쓸 수 있습니다 (텐서 모양으로 어댑터 크기를 계산합니다).'
    : finetune === 'qlora' && shapes && params === 0 ? `QLoRA 대상 층(${finetuneInfo?.lora?.target_modules.join(', ')})이 모델에 없습니다.` : '';
  const changed = Object.entries(parsed.values);
  const fileCount = named ? 0 : (model?.pick.files.length ?? 0) + (data?.pick.files.length ?? 0) + (train?.upload ? 1 : 0);

  function chooseModel(list: FileList | File | File[] | null) {
    const { picked, byPath } = toPicked(list, true);
    const pick = pickModel(picked, limits);
    const files = pick.files.map((f) => ({ path: f.path, file: byPath.get(f.path) as File }));
    setModel({ pick, uploads: files });
   
    // 저장 간격 미리보기 · QLoRA 어댑터 크기용 텐서 모양 (safetensors 헤더만 읽음, GPU-261)
    const token = ++shapesFor.current;
    setShapes(undefined);
    readTensorShapes(files.filter((u) => u.path.endsWith('.safetensors')).map((u) => u.file))
      .then((s) => { if (token === shapesFor.current) setShapes(s); })
      .catch(() => { if (token === shapesFor.current) setShapes(null); });
  }

  function chooseData(list: FileList | File | File[] | null) {
    const { picked, byPath } = toPicked(list, false);
    const pick = pickData(picked, limits);
    setData({ pick, uploads: pick.files.map((f) => ({ path: f.path, file: byPath.get(f.path) as File })) });
   
  }

  function chooseTrain(list: FileList | File | File[] | null) {
    const { picked, byPath } = toPicked(list, false);
    const pick = pickTrain(picked, limits);
    setTrain({ pick, upload: pick.file ? { path: pick.file.path, file: byPath.get(pick.file.path) as File } : null });
   
  }

  function chooseStrategy(next: string) {
    setStrategy(next);
    // 고른 학습 방식을 이 분산 방식에서 못 쓰면 기본값으로 (QLoRA → DDP)
    if (finetuneInfo && !allowed(finetuneInfo, next)) setFinetune(options?.defaultFinetune ?? 'full');
    const needed = options?.strategies.find((s) => s.name === next)?.minGpus ?? 1;
    if (options && gpus < needed) setGpus(options.gpus.options.find((n) => n >= needed && n <= options.gpus.max) ?? options.gpus.default);
  }

  function submit() {
    const spec = buildSpec({ name, strategy, finetune: options?.finetunes ? finetune : undefined, gpus }, parsed.values);
    if (named) {
     
      onSubmitted(uploads.start({ name: named.name, spec: { ...spec, dataset: { id: named.id, version: named.version } }, model: { folder: named.id, files: [] }, data: [], train: null }));
      return;
    }
    if (!model || !data || !train?.upload) return;
   
    onSubmitted(uploads.start({
      name: name.trim() || `${model.pick.folder}-(자동)`,
      // 옛 백엔드(finetunes 없음)는 spec의 모르는 칸을 거절하므로 보내지 않는다
      spec,
      model: { folder: model.pick.folder, files: model.uploads },
      data: data.uploads,
      train: train.upload,
    }));
  }

  // 단계는 아무 순서로 오가도 되고, 비어 있는 단계도 건너뛸 수 있다. 검사는 마지막 단계에서 한 번에 한다 (GPU-319).
  // step: 고칠 단계(없으면 null), invalid: 고른 값이 잘못됨(그 단계에서도 바로 보여 줌). 아니면 아직 안 고른 것.
  const missing: { step: number | null; message: string; invalid?: boolean }[] = [];
  if (!options) missing.push({ step: null, message: loadError ? '학습 설정을 불러오지 못했습니다.' : '설정을 불러오는 중입니다.' });
  if (nameError) missing.push({ step: 0, message: nameError, invalid: true });
  if (!named) {
    if (!model) missing.push({ step: 0, message: '모델 폴더를 선택해 주세요.' });
    else if (model.pick.errors.length > 0) missing.push({ step: 0, message: model.pick.errors.join(' '), invalid: true });
    if (!data) missing.push({ step: 1, message: '학습 데이터(.jsonl)를 선택해 주세요.' });
    else if (data.pick.errors.length > 0) missing.push({ step: 1, message: data.pick.errors.join(' '), invalid: true });
    if (!train) missing.push({ step: 2, message: '학습 코드(.py) 파일 하나를 선택해 주세요.' });
    else if (train.pick.errors.length > 0) missing.push({ step: 2, message: train.pick.errors.join(' '), invalid: true });
  }
  if (qloraProblem) missing.push({ step: 3, message: qloraProblem, invalid: true });
  if (parsed.errors.length > 0) missing.push({ step: 3, message: parsed.errors.join(' '), invalid: true });
  if (options && fileCount > limits.maxFiles) missing.push({ step: null, message: `파일이 너무 많습니다 (최대 ${limits.maxFiles}개).`, invalid: true });
  const skipped = (i: number) => named !== null && i > 0 && i < 3; // S3 데이터셋이면 모델 · 데이터 · 학습 코드 단계가 없다
  const stepIssues = (i: number) => missing.filter((m) => m.step === i);
  const invalidHere = stepIssues(step).filter((m) => m.invalid && m.message !== nameError); // 이름 오류는 입력 칸 아래에 이미 보인다

  function go(i: number) { if (!skipped(i)) setStep(i); }
  function next() {
    if (step === 4) { if (missing.length === 0) submit(); return; }
    setStep(named && step === 0 ? 3 : step + 1);
  }

  const STEPS = [
    { label: '모델', description: 'Hugging Face 폴더' },
    { label: '데이터', description: '.jsonl 파일' },
    { label: '학습 코드', description: 'train.py' },
    { label: '방식·GPU', description: '분산 · 학습 방식' },
    { label: '최종 확인', description: '업로드하고 시작' },
  ];
  const problem = loadError;

  const body = <VStack gap={5}>
    {step < 4 && invalidHere.length > 0 && <Banner status="warning" title="이 단계의 값을 확인해 주세요" description={invalidHere.map((m) => m.message).join(' ')} />}
    {step === 0 && <VStack gap={4}>
      <VStack gap={1}><Heading level={2}>어떤 모델을 학습할까요?</Heading><Text color="secondary">config.json이 들어 있는 Hugging Face 모델 폴더를 통째로 고르세요.</Text></VStack>
      <Grid columns={{ minWidth: 260 }} gap={4}>
        <TextInput label="학습 이름" isDisabled={!options} isOptional placeholder="예: gpt2-demo" value={name} onChange={chooseName} description="소문자, 숫자, 하이픈. 비워 두면 폴더 이름" status={nameError ? { type: 'error', message: nameError } : undefined} />
        {!named && <Field label="모델 폴더" inputID="model-folder" description={`최대 ${formatBytes(limits.maxModelBytes)}`}>
          <HStack gap={2} vAlign="center">
            <Button label="폴더 선택" variant="secondary" icon={<Icon name="layers" size={16} />} onClick={() => folderInput.current?.click()} />
            <Text color="secondary" maxLines={1}>{model?.pick.folder || '선택한 폴더 없음'}</Text>
          </HStack>
          <input ref={folderInput} id="model-folder" aria-label="모델 폴더" type="file" hidden {...{ webkitdirectory: '', directory: '' }} multiple onChange={(e) => chooseModel(e.target.files)} />
        </Field>}
      </Grid>
      {named && <Banner status="info" title="S3에 올려 둔 데이터셋으로 학습합니다" description={`S3 ${namedPath}의 모델 · 학습 데이터 · 학습 코드를 그대로 씁니다. 모델 · 데이터 · 학습 코드 단계를 건너뛰고 학습 방식만 고릅니다.`} />}
      {!options && !loadError && <HStack gap={2} vAlign="center"><Spinner size="sm" /><Text color="secondary">설정을 불러오는 중입니다.</Text></HStack>}
      {!named && model && model.pick.files.length > 0 && <Card padding={0}>
        <List density="compact" hasDividers header={<HStack paddingInline={4} paddingBlock={3} vAlign="center"><StackItem size="fill"><Text weight="medium">{model.pick.folder}</Text></StackItem><Text type="supporting" hasTabularNumbers>파일 {model.pick.files.length}개, {formatBytes(model.pick.bytes)}</Text></HStack>}>
          {model.pick.files.slice(0, 8).map((f) => <ListItem key={f.path} label={<Text type="code">{f.path.slice(model.pick.folder.length + 1)}</Text>} endContent={<Text type="supporting" hasTabularNumbers>{formatBytes(f.size)}</Text>} />)}
          {model.pick.files.length > 8 && <ListItem label={`외 ${model.pick.files.length - 8}개`} />}
        </List>
      </Card>}
    </VStack>}
    {step === 1 && <VStack gap={4}>
      <VStack gap={1}><Heading level={2}>어떤 데이터로 학습할까요?</Heading><Text color="secondary">한 줄에 {'{"text": "..."}'} 하나씩 담긴 .jsonl 파일을 고르세요.</Text></VStack>
      <FileInput label="학습 데이터" mode="dropzone" accept=".jsonl" isMultiple description={`최대 ${formatBytes(limits.maxDataBytes)}`} value={data?.uploads.map((u) => u.file as File) ?? []} onChange={(files) => chooseData(files)} />
    </VStack>}
    {step === 2 && <VStack gap={4}>
      <VStack gap={1}><Heading level={2}>어떤 코드로 학습할까요?</Heading><Text color="secondary">torchrun으로 실행할 학습 코드(.py) 파일 하나를 고르세요.</Text></VStack>
      <FileInput label="학습 코드" mode="dropzone" accept=".py" description={`최대 ${formatBytes(limits.maxTrainBytes)}`} value={(train?.upload?.file as File | undefined) ?? null} onChange={(file) => chooseTrain(file)} />
      <MetadataList title="학습 Pod 안의 경로">
        <MetadataListItem label="실행 위치"><Text type="code">/data/code/train.py</Text></MetadataListItem>
        <MetadataListItem label="설정"><Text type="code">TRAIN_CONFIG</Text></MetadataListItem>
        <MetadataListItem label="모델, 데이터"><Text type="code">DATA_DIR/model  DATA_DIR/data</Text></MetadataListItem>
        <MetadataListItem label="체크포인트"><Text type="code">CKPT_DIR</Text></MetadataListItem>
      </MetadataList>
      {train?.upload && <Text type="supporting">{formatBytes(train.upload.file.size)}, train.py로 저장</Text>}
    </VStack>}
    {step === 3 && <VStack gap={4}>
      <VStack gap={1}><Heading level={2}>학습 방식과 GPU를 선택하세요</Heading><Text color="secondary">큰 모델은 FSDP, GPU 한 장에 들어가는 모델은 DDP를 고르세요. 모델 전체를 학습하면 Full, 큰 모델의 어댑터만 학습하면 QLoRA입니다.</Text></VStack>
      <Heading level={3}>분산 방식</Heading>
      <Grid columns={{ minWidth: 240 }} gap={3} role="radiogroup" aria-label="분산 방식">
        {(options?.strategies ?? []).map((s, i) => {
          const text = STRATEGY_TEXT[s.name] ?? strategyText;
          const id = `${strategyGroup}-${i}`;
          return <Card key={s.name} className="strategy-card" padding={4}>
            <input id={id} className="strategy-card-input" type="radio" name={strategyGroup} checked={strategy === s.name}
              disabled={isYolo && s.name !== 'ddp'} aria-label={s.name.toUpperCase()} aria-describedby={`${id}-description`} onChange={() => chooseStrategy(s.name)} />
            <label className="strategy-card-hit-area" htmlFor={id} />
            <VStack gap={2}>
              <HStack gap={2} vAlign="center"><Heading level={3}>{s.name.toUpperCase()}</Heading><Badge variant="neutral" label={text.tag} /></HStack>
              <VStack gap={2} id={`${id}-description`}><Text weight="medium">{text.title}</Text><Text type="supporting">{text.body}</Text></VStack>
            </VStack>
          </Card>;
        })}
      </Grid>
      <Heading level={3}>학습 방식</Heading>
      <Grid columns={{ minWidth: 240 }} gap={3} role="radiogroup" aria-label="학습 방식">
        {finetunes.map((f, i) => {
          const text = FINETUNE_TEXT[f.name] ?? { label: f.name, tag: '', title: f.name, body: '' };
          const id = `${finetuneGroup}-${i}`;
          const reason = isYolo && f.name !== 'full' ? 'YOLO는 Full 학습' : allowed(f, strategy) ? '' : `${f.strategies.map((s) => s.toUpperCase()).join(' · ')}에서만`;
          return <Card key={f.name} className="strategy-card" padding={4}>
            <input id={id} className="strategy-card-input" type="radio" name={finetuneGroup} checked={finetune === f.name} disabled={Boolean(reason)}
              aria-label={text.label} aria-describedby={`${id}-description`} onChange={() => setFinetune(f.name)} />
            <label className="strategy-card-hit-area" htmlFor={id} />
            <VStack gap={2}>
              <HStack gap={2} vAlign="center"><Heading level={3}>{text.label}</Heading><Badge variant="neutral" label={reason || text.tag} /></HStack>
              <VStack gap={2} id={`${id}-description`}>
                <Text weight="medium">{text.title}</Text><Text type="supporting">{text.body}</Text>
                {f.lora && <Text type="supporting">LoRA r {f.lora.r} · alpha {f.lora.alpha} · {f.lora.target_modules.join(' · ')}</Text>}
              </VStack>
            </VStack>
          </Card>;
        })}
      </Grid>
      {everySteps > 0 ? <Text type="supporting">체크포인트 {everySteps} step마다 (고정 간격)</Text> : ckpt ? <Text type="supporting">체크포인트 약 {formatDuration(ckpt.intervalSeconds)}마다 (저장 파라미터 {(params / 1e6).toFixed(1)}M, 저장 약 {formatDuration(ckpt.saveSeconds)})</Text> : null}
      <Selector label="총 GPU 개수 (노드당 1개)" value={String(gpus)} onChange={(v) => setGpus(Number(v))} width={320} options={gpuOptions.map(({ n, reason }) => ({ value: String(n), label: `${n}개${reason ? ` (${reason})` : ''}`, disabled: Boolean(reason) }))} />
      <VStack gap={3} paddingBlockStart={2}>
        <VStack gap={1}><Heading level={3}>상세 설정</Heading><Text type="supporting">비워 두면 기본값으로 학습합니다.</Text></VStack>
        <Grid columns={{ minWidth: 200 }} gap={3}>{options?.hyperparameters.map((h) => <TextInput key={h.key} label={h.key} inputMode="decimal" autoComplete="off" placeholder={isYolo && h.key in YOLO_DEFAULTS ? String(YOLO_DEFAULTS[h.key]) : h.default === null ? '없음' : String(h.default)} value={hyper[h.key] ?? ''} description={rangeText(h)} onChange={(v) => setHyper({ ...hyper, [h.key]: v })} />)}</Grid>
      </VStack>
    </VStack>}
    {step === 4 && <VStack gap={4}>
      <VStack gap={1}><Heading level={2}>이 설정으로 학습을 시작할까요?</Heading><Text color="secondary">{named ? `파일을 올리지 않고 S3 ${namedPath}에 있는 모델 · 데이터 · 학습 코드로 학습을 시작합니다.` : '파일을 S3로 올린 뒤 학습을 시작합니다. 올리는 동안 다른 화면으로 가도 되고, 개요의 학습 목록에서 진행을 확인하거나 취소할 수 있습니다.'}</Text></VStack>
      <MetadataList columns="multi">
        <MetadataListItem label="학습 이름">{name.trim() || `${model?.pick.folder ?? ''}-(자동)`}</MetadataListItem>
        {named && <MetadataListItem label="데이터셋"><Text type="code">S3 {namedPath}</Text></MetadataListItem>}
        <MetadataListItem label="방식, GPU">{strategy.toUpperCase()} · {finetuneLabel(finetune)} · {gpus}개</MetadataListItem>
        {!named && <MetadataListItem label="모델">{model ? `${model.pick.folder} (${formatBytes(model.pick.bytes)})` : '선택 안 함'}</MetadataListItem>}
        {!named && <MetadataListItem label="데이터">{data ? `파일 ${data.pick.files.length}개 (${formatBytes(data.pick.bytes)})` : '선택 안 함'}</MetadataListItem>}
        {!named && <MetadataListItem label="학습 코드">{train?.upload ? `${train.upload.path} (${formatBytes(train.upload.file.size)})` : '선택 안 함'}</MetadataListItem>}
        {everySteps > 0 ? <MetadataListItem label="체크포인트 간격">{everySteps} step마다</MetadataListItem> : ckpt ? <MetadataListItem label="체크포인트 간격">약 {formatDuration(ckpt.intervalSeconds)}마다</MetadataListItem> : null}
        <MetadataListItem label="상세 설정">{changed.length === 0 ? '기본값' : changed.map(([k, v]) => `${k} ${v}`).join(', ')}</MetadataListItem>
      </MetadataList>
      {missing.length > 0 && <Card padding={0}>
        <List density="compact" hasDividers header={<VStack gap={1} paddingInline={4} paddingBlock={3}><Text weight="medium">시작하기 전에 채워야 할 항목 {missing.length}개</Text><Text type="supporting">해당 단계로 가서 채운 뒤 다시 최종 확인으로 오세요.</Text></VStack>}>
          {missing.map((m) => <ListItem key={m.message} label={m.message} endContent={m.step === null ? undefined : <Button label={`${STEPS[m.step].label} 단계로`} variant="secondary" size="sm" onClick={() => go(m.step as number)} />} />)}
        </List>
      </Card>}
    </VStack>}
    {problem && <Banner status="error" role="alert" title="진행할 수 없습니다" description={problem} />}
  </VStack>;

  return <Layout
    height="fill"
    header={<LayoutHeader padding={0}>
      <header className="training-overview-header"><div className="training-overview-intro"><VStack gap={4}>
        <Heading level={1}>새 학습 만들기</Heading>
        <Stepper activeStep={step} label="새 학습 단계" onStepClick={go}>
          {STEPS.map((s, i) => <Step key={s.label} step={i} label={s.label} description={s.description} isDisabled={skipped(i)} status={i < step && stepIssues(i).length > 0 ? 'warning' : undefined} />)}
        </Stepper>
      </VStack></div></header>
    </LayoutHeader>}
    content={<LayoutContent padding={0} label="단계 내용"><div className="training-overview-content">{body}</div></LayoutContent>}
    footer={<LayoutFooter padding={0} hasDivider>
      <div className="workspace-page-footer"><HStack gap={2} vAlign="center">
        <Button label={step === 0 ? '취소' : '이전'} variant="secondary" onClick={() => { if (step === 0) onCancel(); else setStep(named && step === 3 ? 0 : step - 1); }} />
        <StackItem size="fill" />
        <Button label={(named ? ['다음: 학습 방식', '', '', '다음: 최종 확인', '학습 시작'] : ['다음: 학습 데이터', '다음: 학습 코드', '다음: 학습 방식', '다음: 최종 확인', '업로드하고 학습 시작'])[step]} variant="primary" isDisabled={step === 4 && missing.length > 0} onClick={next} />
      </HStack></div>
    </LayoutFooter>}
    end={isWide ? <LayoutPanel hasDivider width={300} label="실행 전 요약">
      <VStack gap={3}>
        <Heading level={2}>실행 전 요약</Heading>
        <Text type="supporting">{strategyText.choice}</Text>
        <MetadataList>
          <MetadataListItem label="분산 방식">{strategy.toUpperCase()}</MetadataListItem>
          <MetadataListItem label="학습 방식">{finetuneLabel(finetune)}</MetadataListItem>
          <MetadataListItem label="전체 GPU">{gpus}개</MetadataListItem>
          <MetadataListItem label="모델">{named ? `S3 ${named.id}` : model?.pick.folder || '-'}</MetadataListItem>
          <MetadataListItem label="업로드">{named ? '없음' : formatBytes((model?.pick.bytes ?? 0) + (data?.pick.bytes ?? 0) + (train?.upload?.file.size ?? 0))}</MetadataListItem>
        </MetadataList>
      </VStack>
    </LayoutPanel> : undefined}
  />;
}
