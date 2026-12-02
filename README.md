# DevOops Frontend

Vite + React + TypeScript로 만든 학습 화면입니다. 백엔드 API를 호출해 실제 작업을 제출하고 진행 상태를 봅니다. 실패를 가짜 데이터로 덮지 않고 오류로 보여 줍니다.

## 화면

- **개요:** 전체 · 완료 · 진행 중 학습 수, 내 학습 표. 5초마다 갱신합니다.
- **새 학습:** 모델 → 데이터 → 방식·GPU → 최종 확인 4단계. 학습 모델, 데이터셋, FSDP · DDP, GPU 수(1 · 2 · 4개), 상세 설정을 고릅니다. **아무것도 입력하지 않고 넘어가면** `/api/models` · `/api/datasets`의 기본값으로 요청을 채워 제출합니다.
  - 모델 · 데이터 단계에서 S3 파일 목록을 보고 텍스트 파일을 미리 볼 수 있습니다.
- **실행 상세:** 실제 진행률, 단계, step · loss · 체크포인트 · 클러스터, 학습 설정, 작업 파일(config.json · jobset.json), 실행 기록. 3초마다 갱신하고 끝난 작업은 멈춥니다.
- **관리자 목업 (`/admin`):** 일반 사용자 메뉴와 분리된 독립 페이지이며 `/admin` 주소로 직접 접근합니다. 클러스터 GPU 전체·할당·사용 가능·사용 불가 수량, 클러스터당 g4dn.xlarge Node 5대·Node당 GPU 1개를 색상 블록으로 보여주는 배치, 전체 Job 상태와 이력을 가상 데이터로 표시합니다. 6초 간격으로 실행 → HOLD → 외부 조치 대기 → 복구 → 자동 재개 → 완료를 재생합니다. HOLD 또는 이력의 원인 분석을 클릭하면 재생을 멈추고 컨트롤러 분석을 흉내 냅니다. 자동 재생·다음 단계·처음부터 버튼으로 제어하며, 모션 감소 설정 시 수동 재생으로 시작합니다. 실제 API 호출이나 복구 조작은 수행하지 않습니다.
- **API 문서:** 백엔드 Swagger(`/swagger/`).
- **화면 모드:** 처음에는 OS 설정(라이트 · 다크)을 따릅니다. 사이드 메뉴의 **화이트 / 다크**로 OS와 다른 쪽을 고르면 그 선택만 localStorage에 저장되고, OS와 같은 쪽으로 되돌리면 저장값을 지워 다시 OS를 따릅니다. 다른 탭의 변경도 바로 반영됩니다.

## 구조

기능(feature) 단위로 나눕니다. 다른 기능이나 공용 코드는 `@/`(= `src/`) 경로로 가져오고, 기능 바깥에서는 그 기능의 `index.ts`가 내보내는 것만 씁니다.

```
src/
├── App.tsx                       사이드 내비·상단 바, 목록 폴링, 개요/새 학습/상세 전환
├── test-api.ts                   테스트용 가짜 백엔드
├── features/
│   ├── training/
│   │   ├── api.ts                백엔드 클라이언트, 요청 조립(buildJobRequest)
│   │   ├── types.ts              API 응답 모양 (정본: Backend api/openapi.yaml)
│   │   ├── components/           CreatePipeline(4단계), RunOverview(상세·폴링), FileList(파일·미리보기)
│   │   └── lib/                  progress(진행률·단계), format
│   └── theme/
├── shared/ui/                    Icon, StateBadge
├── tokens.css · base.css         디자인 토큰(Cobalt, 화이트/다크)과 기본 규칙. 색 · 글꼴은 여기 토큰으로만 쓴다
└── index.css                     화면 스타일 (hallmark redesign, GPU-155)
```

## 실행과 테스트

```sh
npm install
# 백엔드가 127.0.0.1:8080일 때. 다르면 BACKEND_URL=http://host:port. Tailscale Serve가 tailnet의 5173을 여기로 넘긴다
npm run dev -- --host 127.0.0.1 --port 5173
npm run lint      # eslint
npm run typecheck # tsc --noEmit
npm test          # vitest run (Vitest + Testing Library)
npm run build
```
