# VPN 장애 화면 차단 (GPU-412)

일반 화면에서 `/api/service-status`를 5초마다, 창 포커스 복귀 시, 토스트 재확인 시 읽는다.
VPN 장애/복구 중에는 전체 화면을 어둡게 덮고 배경에 inert를 설정한다. native modal이
키보드 포커스를 토스트에 가두며 Escape/바깥 클릭으로 닫을 수 없다. 토스트의 메인 이동·
상태 재확인·관리자 로그인만 이용할 수 있다.

- `/`은 그대로 이용한다. `/admin`과 `/login`은 운영자 복구 진입을 위해 유지한다.
- 다른 화면에서도 서버 session의 role=operator가 확인된 관리자는 차단하지 않는다.
  admin이라는 아이디 문자열은 예외 조건이 아니다.
- 신규 상태 조회 전과 상태 API 실패/잘못된 응답에는 차단을 유지한다. 유효한
  available/blocked=false 응답이 돌아오면 자동으로 해제한다.
- 이미 VPN 장애가 확인된 경우 오래된 상태나 조회 실패를 시간 만료로 해제하지 않는다.
- UI 조작 차단이며 기존 API 권한이나 진행 중 학습·업로드를 변경하지 않는다.

배포 전 Backend의 `/api/service-status`와 복컨 serviceInterruption 스냅샷 연결이 필요하다.
자세한 데이터·배포 계약은 Backend `docs/service-status.md` 참조. Backend 준비 없이
Frontend만 먼저 배포하면 상태 조회 불가 안내로 일반 화면이 차단된다.
