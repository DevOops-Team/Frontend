# 간단 회원가입

로그인 화면 하단의 회원가입은 /register로 연결한다. 입력은 아이디·8자 이상 비밀번호·비밀번호 확인이며 문의하기는 아직 이동 없는 보조 텍스트다.

POST /api/auth/register에 username, password, password_confirmation만 보낸다. Backend는 일반 사용자만 생성하며 201 + {username,role:"user"} 응답 뒤 /login?registered=1로 이동해 완료 안내를 표시한다. 자동 로그인이나 클라이언트의 비밀번호 저장은 하지 않는다.

중복 아이디(409), 입력 오류(400), 요청 혼잡(429), 서버/네트워크 오류는 폼에서 처리한다. 사용자 이름은 기존 Backend 형식인 영문·숫자·._@- 1~64자다. 비밀번호는 8자 이상 및 bcrypt의 UTF-8 72바이트 제한을 확인한다.

배포는 Backend docs/operator-login.md의 관리자 스키마 갱신·런타임 INSERT 열 권한 적용 후 Backend → Frontend 순서다. Backend PR #73의 API가 필요하다. 일반 가입은 운영자 권한을 만들지 않는다.
