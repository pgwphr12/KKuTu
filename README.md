# 파얼끄투 (KKuTu fork) — 공개 검토 후보

KKuTu 계열 끝말잇기 게임 서버의 파얼끄투 수정본입니다. 원본 ZIP의 패치 문서에는 P1.1.2d가 표시되어 있습니다. 실제 운영 배포본과 동일한지 별도 확인이 필요합니다.

**이 사본은 공개 검토용이며, 아직 완전한 실행 배포본이나 공개 승인본이 아닙니다.**
운영 DB 데이터, 인증정보, 로그, 인증서는 제외했습니다. 제공된 원본 레포의 이미지·소리 및 공식 조건을 확인한 글꼴은 복원했습니다. 별도 권리 확인이 필요한 추가 리소스는 제외했습니다.
원저자 JJoriping 및 기존 기여자의 소스 고지와 GPL 라이선스 파일을 유지했습니다.

## 구성

- `Server/lib/Game/`: 게임 마스터/룸 워커 및 규칙
- `Server/lib/Web/`: 웹 서버, 인증, 뷰, 브라우저 JS/CSS
- `Server/lib/sub/`: 설정 예시 및 공통 모듈
- `db.sql`: 업로드된 덤프에서 추출한 빈 DB 구조
- `DB/optional-use-moremi.sql`: 코드에서 확인된 누락 컬럼에 대한 제안 SQL (운영 스키마 확인 후 사용)
- `Server/lib/federation/`: 선택적 Federation v2 모듈
- `SANITIZATION_REPORT.md`, `LICENSE_AUDIT.md`, `RELEASE_AUDIT.md`: 변경 사항과 잔여 위험

## 1. 준비

Node.js 및 npm, PostgreSQL을 설치합니다. Redis도 권장합니다. 원본의 의존성에는 오래된 Express, ws, Passport, Electron 등이 있으며 안전하게 사용할 수 있는 Node.js 버전 조합과 실제 실행 여부는 검증하지 못했습니다.
Node.js 22에서 JS 문법 검사는 했지만 런타임 호환성을 보장하지 않습니다.
Electron GUI는 선택 사항이며 서버 직접 실행을 우선합니다.

PowerShell에서 이 폴더로 이동한 후 다음을 실행합니다.

```powershell
Set-Location Server/lib
npm ci
Set-Location ../..
```

의존성 설치에 실패하면 오류와 lockfile을 확인하세요. 운영 서버의 node_modules를 그대로 가져오지 마세요.
Windows에서는 루트의 `server-setup.bat`로도 위 설치를 수행할 수 있습니다. 기존 브라우저 빌드 결과를 포함하고 있으므로 무조건 Grunt를 재빌드하지 마세요. `Web/lib/kkutu/*`와 현재 브라우저 파일이 동일한 빌드인지 확인한 후 필요한 경우만 `npx grunt default pack`을 실행하세요.

## 2. 로컬 설정

PowerShell에서 아래 예시를 복사합니다. 기존 파일이 있다면 덮어쓰지 말고 직접 비교합니다.

```powershell
Copy-Item Server/lib/sub/global.inc.json Server/lib/sub/global.json
Copy-Item Server/lib/sub/auth.inc.json Server/lib/sub/auth.json
Copy-Item Server/lib/sub/unified.example.json Server/lib/sub/unified.json
Copy-Item Server/lib/sub/kkutugame-oauth.example.json Server/lib/sub/kkutugame-oauth.json
Copy-Item settings.example.json settings.json
```

`global.json`에서 PostgreSQL 호스트/사용자/암호/DB명, 관리자 ID, 관리자 전용 암호를 자신의 환경에 맞춰 설정하세요. 관리자를 지정하지 않으면 운영 관리 기능을 사용하지 않는 것이 기본입니다. `PASS`에는 독립적인 강한 비밀번호를 사용하세요. 기본 포트 예시는 웹 8080, 게임 마스터 8496, 룸 워커 9296이며 운영 포트와 별개입니다.

`.env.example`은 변수 목록이며 자동 로더가 아닙니다. 같은 PowerShell에서 다음처럼 세션 키를 생성하고 저장하세요. 여러 웹 프로세스에서는 동일한 키를 사용해야 하며 출력하거나 커밋하지 마세요.

```powershell
$env:KKUTU_SESSION_SECRET = node -e "process.stdout.write(require('crypto').randomBytes(48).toString('hex'))"
$env:KKUTU_PUBLIC_ORIGIN = 'http://localhost:8080'
```

`KKUTU_ALLOWED_CHAT_HOSTS`는 허용할 도메인의 쉼표 구분 목록입니다. 비워 두면 기존 링크 필터에서 예외 도메인을 허용하지 않습니다.
`KKUTU_TRUST_PROXY=loopback`은 로컬의 신뢰 가능한 프록시를 사용하는 경우에만 설정하세요. 기본적으로 프록시 신뢰와 WAF/HTTPS 게이트웨이는 꺼져 있습니다. 운영 HTTPS, WebSocket 프록시 및 접속 IP 처리는 실제 토폴로지에 맞게 별도로 검증해야 합니다.
`pub.txt`는 `checkpub.js`가 파일의 존재 여부로 공개 모드를 판단하는 배포 표식입니다. 공개 모드의 영향과 세션/인증을 확인하기 전에는 만들지 마세요.

## 3. PostgreSQL

기존 데이터베이스에는 적용하지 말고 테스트 DB를 새로 만드세요.

```powershell
createuser -U postgres -P kkutu
createdb -U postgres -O kkutu kkutu
psql -U kkutu -d kkutu -v ON_ERROR_STOP=1 -f db.sql
```

`global.json`의 PostgreSQL 접속 정보를 실제로 설정합니다. DB 스키마는 업로드된 덤프의 CREATE TABLE, 시퀀스, PK 제약만 추출했습니다. 덤프가 최신 코드와 일치하지 않는 것으로 보입니다. 현재 코드가 참조하는 `users."useMoremi"`는 덤프에 없으며, 제안 SQL을 별도로 제공하지만 실제 최신 스키마를 비교하는 것이 우선입니다. 기타 누락 테이블/컬럼/인덱스가 있을 수 있습니다.

**데이터 행은 제공하지 않습니다.** 권리 확인 후 한글·영어 사전, 매너 테이블, 십자말풀이 및 상점의 초기 데이터를 별도로 넣어야 게임이 정상 동작합니다. 사용자/세션/IP 차단 등의 운영 데이터를 복사하지 마세요.
속담 파일은 권리 확인 후 `Server/lib/data/proverbs.txt`에 배치해야 합니다. 미제공 상태에서는 타자 모드가 정상 작동하지 않을 수 있습니다.

## 4. OAuth와 연동

`auth.json`에서 사용할 제공자의 clientID/clientSecret 및 callbackURL을 직접 등록합니다.
콜백은 제공자에 등록한 자신의 공개 주소와 일치시켜야 합니다(예: `/login/google/callback`).
비어 있는 제공자는 활성화하지 않습니다. 끄투게임 전용 OAuth는 `kkutugame-oauth.json` 또는 `KKUTUGAME_CLIENT_ID`, `KKUTUGAME_CLIENT_SECRET`, `KKUTUGAME_CALLBACK_URL`로 설정합니다.
기본 연동 기능은 비활성 상태입니다. `unified.json`과 `Server/lib/federation/.env.example`를 참고하되 파트너의 동의와 새 공유 키, 서명 및 네트워크 검증이 선행되어야 합니다.

## 5. 리소스

제공된 원본 레포의 README에는 이미지·소리를 CC BY 4.0으로 배포한다는 고지가 있습니다. 원본 이미지 및 오디오 539개와 글꼴 2개를 원본 바이트 그대로 복원했습니다. 운영본에서 교체한 이미지 3개와 MP3 3개는 권리 확인 전까지 원본으로 대체했습니다. `README.upstream.md`, `LICENSES/`, `UPSTREAM_ASSETS.tsv`에 출처와 라이선스를 기록했습니다.

운영본에서 추가한 로그인/파트너 로고, 영상, 별도 사운드팩, FLA, 속담 및 단어 데이터는 권리 확인 전까지 제외합니다. 일부 화면, 소리와 게임 모드가 기존 운영본과 다를 수 있습니다. 원본 레포의 `db.sql`에는 사용자/세션 행이 없지만, 사전 및 상점 데이터의 전체 재배포 권리와 출처가 아직 확인되지 않아 이 후보의 `db.sql`에는 스키마만 제공합니다. 실제 서비스에 쓰는 사전·상점 초기 데이터를 따로 준비하세요.

## 6. 직접 실행 (검증용)

설정과 권리 확인된 초기 데이터를 준비한 뒤 동일한 작업 폴더에서 두 개의 터미널을 사용합니다.

```powershell
# 터미널 1
Set-Location Server/lib
node Game/cluster.js 0 1
```

```powershell
# 터미널 2
# 위의 KKUTU_SESSION_SECRET 등 환경변수를 이 터미널에도 설정한 뒤:
Set-Location Server/lib
node Web/cluster.js 1
```

예시 주소: http://localhost:8080 . 우선 로컬/격리 환경에서 실행하고 외부 포트는 열지 마세요.
WebSocket, DB 마이그레이션, OAuth, 세션, 관리자 인증, UI/사운드와 게임 규칙을 검증해야 합니다. Windows에서는 환경 변수를 설정한 동일 터미널에서 `Server\\run.bat`로 두 프로세스를 시작할 수도 있습니다. 원본 Dockerfile과 Compose 파일(구형 이미지 및 고정 DB 비밀번호), 서버 초기화/삭제 배치 파일은 안전한 실행 검증이 되지 않아 제외했습니다.

## 라이선스

루트 `LICENSE`와 소스별 원저작권 고지를 유지하세요. 원본 KKuTu 소스는 GPLv3 또는 이후 버전 고지를 포함하지만 제3자 에셋이나 단어 데이터에 동일 라이선스를 자동 적용할 수 없습니다.
원본 프로젝트 README는 `README.upstream.md`에 그대로 보존했습니다(예전 설치 지침이며 이 후보 실행 지침은 본 README 우선). 원본 에셋과 글꼴은 별도 라이선스를 따릅니다. 이 후보의 신규 문서와 수정 파일에 대한 최종 공개 결정은 권리자 확인 후 진행하세요.
