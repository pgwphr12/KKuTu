# 파얼끄투 Federation v2 추가 모듈

이 디렉터리는 `partner-federation-kit-2.0.0`을 P1.1.2d에 추가한 것이다. 기존 `unified-*` 연동은 교체하지 않는다.

## 현재 상태

- `KKUTU_FEDERATION_ENABLED=true`가 아니면 아무 라우트도 설치하지 않는다.
- 운영 키와 피어 설정이 모두 있어야 활성화된다.
- 새 `/federation/v1/*` 프로토콜만 추가한다.
- 기존 `/unified/*`, 구버전 `kkutugame-oauth`는 변경하지 않는다.
- 방 목록과 XP 저장소는 현재 어댑터에서 의도적으로 미연결이다. 기존 게임 프로세스의 방 상태와 XP 필드를 확인한 뒤 별도 연결해야 한다.

## 설정

`.env.example`을 참고해 서버 실행 환경에 다음 값을 등록한다.

- `KKUTU_FEDERATION_SERVER_ID`
- `KKUTU_FEDERATION_PRIVATE_KEY`
- `KKUTU_FEDERATION_PUBLIC_KEY`
- `KKUTU_FEDERATION_IDENTITY_KEY`
- `KKUTU_FEDERATION_PEERS_JSON`

개인키·연합 식별 키는 브라우저, Git, 로그, ZIP에 포함하지 않는다. 상대 서버의 공개키와 origin은 협업 상대에게 받은 공식 값으로 교체해야 한다.

## DB

XP 동기화를 사용할 때만 `federated-progression.sql`을 각 참여 서버의 `main` DB에 적용한다. 현재 패치의 기본 어댑터는 XP 지급을 연결하지 않으므로, SQL만 적용해도 기존 게임 XP가 자동으로 동기화되지는 않는다.

## 활성화 전 필수 작업

1. 파트너가 제공한 실제 공개키·origin·server ID를 등록한다.
2. 두 서버가 같은 `KKUTU_FEDERATION_IDENTITY_KEY`를 비밀 채널로 공유한다.
3. 파얼끄투의 로그인 프로필에서 안정적인 provider subject 매핑을 확정한다.
4. 게임 서버의 공개 대기방 목록을 `getLocalRooms()`에 연결한다.
5. 기존 XP 지급 로직과 `applyProgressionAward()`를 하나의 DB 트랜잭션으로 연결한다.
6. 스테이징에서 서명, 재전송, 계정 전환, 중복 XP 이벤트를 검증한다.
