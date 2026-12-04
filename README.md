# DevOops Frontend

Vite + React + TypeScript로 만든 학습 화면입니다. 백엔드 API를 호출해 실제 작업을 제출하고 진행 상태를 봅니다. 실패를 가짜 데이터로 덮지 않고 오류로 보여 줍니다.

## 화면

- **개요:** 전체 · 완료 · 진행 중 학습 수, 내 학습 표. 5초마다 갱신합니다.
- **새 학습:** 모델 → 데이터 → 방식·GPU → 최종 확인 4단계. 학습 모델, 데이터셋, FSDP · DDP, GPU 수(1 · 2 · 4개), 상세 설정을 고릅니다. **아무것도 입력하지 않고 넘어가면** `/api/models` · `/api/datasets`의 기본값으로 요청을 채워 제출합니다.
  - 모델 · 데이터 단계에서 S3 파일 목록을 보고 텍스트 파일을 미리 볼 수 있습니다.
- **실행 상세:** 실제 진행률, 단계, step · loss · 체크포인트 · 클러스터, 학습 설정, 작업 파일(config.json · jobset.json), 타임라인(분류기의 app/refuse 사용자 오류만 표시). 3초마다 갱신하고 끝난 작업은 멈춥니다.
- **관리자 (`/admin`):** 외부 EKS 클러스터를 선택하고 GPU 노드별 등록·할당 가능·컨테이너 요청·참고 미할당을 `/api/admin/gpus?cluster=...`로 15초마다 읽기 전용 조회합니다. 미수집·오래된 지표·수집기 실패를 GPU 0개로 대신하지 않습니다. DCGM 사용률·메모리·온도는 120초 이내 유효 값만 표시합니다. **GPU 요청 Pod·작업 버튼을 클릭하면 Admin 안에서 해당 Job의 전체 장애·복구·재시작 흐름 상세를 엽니다.** 동일 Pod UID의 Job ID·세대를 사용하고 작업 ID가 없으면 임의 연결하지 않습니다. 클러스터 전환 시 이전 작업 선택을 지웁니다. 전체 장애·복구 사건은 기존 `/api/admin/incidents`를 사용합니다. 별도 관리자 인증 추가는 포함하지 않습니다.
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
