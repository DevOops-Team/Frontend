# 관리자 VPN 상태 재확인 (GPU-220 · GPU-365)

기존 `GET /api/admin/holds/{sourceEventId}`와 `POST .../requests`를 확장한다.
새 VPN 승인 API를 만들거나 네트워크 설정을 바꾸는 기능이 아니다.

- 복컨이 최신 snapshot.availableActions에 recheck_vpn을 제공하고 serviceInterruption.kind=vpn인 HOLD에만 버튼을 활성화한다.
- 기존 운영자 세션·stateVersion·원래 세대·HOLD 시각·HMAC 서명과 Kafka recovery.evidence.request를 사용한다.
- 브라우저는 서명키·운영자 토큰을 받지 않으며, note에는 ‘관리자 화면에서 VPN 현재 상태 재확인 요청’을 기록한다.
- Kafka 전송 후 복컨 스냅샷 반영을 기다리는 동안 새 요청을 만들지 않는다. 같은 POST의 통신 오류 재시도는 같은 UUID를 사용한다.
- 복컨의 vpnRecheck.pending/결과를 기존 PostgreSQL 상태 projection에서 표시한다.
  still_down·lookup_failed는 HOLD를 유지하며 다시 조회할 수 있다.
- 정상화 근거가 발행돼도 복구 완료로 표시하지 않는다. 기존 종료·준비·재개 조건은 복컨이 확인한다.
- 일반 사용자는 기존 운영자 접근 제어를 통과해야 하며, VPN 서비스 차단 중에도 운영자는 기존 관리자 경로에서 조치할 수 있다.

K8s #181 및 Backend VPN action 지원, Monitoring의 기존 recovery.evidence_recheck_requested(action=recheck_vpn) 수신·현재 상태 조회가 함께 필요하다.
이 변경은 모니터링 수신기가 이미 배포됐다는 뜻이 아니다. 자동 정상화 감지는 그대로 유지한다.

분류기 결과는 published(+new_event_id), still_down, lookup_failed, execution_inactive 네 가지다.
별도 중계 type은 사용하지 않으며, 분류기가 만료 요청을 버리면 복컨이 요청 만료를 반영한다.
