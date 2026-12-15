# 민감 정보 제거·변경 보고서

원본 ZIP은 읽기 전용으로 처리했습니다. 실제 비밀값은 본 보고서에 기록하지 않습니다.

| 대상 | 처리 |
|---|---|
| `Server/lib/sub/auth.json` | OAuth 제공자별 구조를 유지한 빈 예시로 대체 |
| `Server/lib/sub/kkutugame-oauth.json` | 실제 파일 제외, 빈 예시 제공 |
| `Server/lib/sub/global.json` | 관리자 식별자, 관리자 암호, DB 설정, CAPTCHA, TLS 경로, 운영용 포트/경로를 중립 설정으로 대체 |
| `Server/lib/sub/unified.json` 및 복사본 | 운영 키/주소 제외, 예시에서 비활성화 |
| `Server/lib/federation/.env.example` | 파트너 연결 예시를 빈 설정으로 대체 |
| `Server/lib/Web/main.js` | 고정 세션 비밀값을 필수 환경변수로 변경, OG 주소 설정화, 기본 trust proxy 제한 |
| `Server/lib/Web/routes/admin.js` | 빈 관리자 암호 거부 및 엄격 비교 |
| `Server/lib/Game/master.js`, `slave.js` | 채팅 허용 도메인을 환경변수로 분리 |
| `Server/lib/Web/auth/kkutugame_oauth.js`, 도구 | 운영 서버 콜백 기본값 제거 |
| `Server/lib/Web/views/module.pug`, `m_kkutu.pug` | HOME 및 공유 주소를 로컬/설정값으로 변경 |
| `Web/lib/global.js`, `public/js/global.min.js` | 검색을 외부 운영 주소가 아닌 내부 `/dict/`로 변경 |
| `db.sql` | 원본 전체 제외. 빈 스키마만 별도 추출 |
| `ssl/`, 로그, 백업 | 원본 제외 |
| `settings.json`, `pub.txt` | 설정 예시 제공, 공개 모드 표식 제외 |
| 공지 및 약관 | 운영 문구 제거, 필요한 경로에 빈/중립 예시 제공 |
| `.gitignore` | 비밀값, 인증서, DB, 로그 및 미검증 리소스 보호 규칙 추가; 사용자 정의 브라우저 JS 추적 허용 |
| package manifest/lock | 기존 lock에 있는 redis 및 passport-oauth2를 직접 의존성으로 명시(설치 미검증) |
| 속담 로더 | 자료 누락 시 초기화 예외를 피하도록 수정. 타자 모드 실행은 미검증 |
| 외부 주소 | 공개 출처/원저자/서비스 안내/브랜드 링크는 유지. 운영 연동/인증/검색 주소는 분리 |

## 원본 파일 처리 건수

- production database dump: 1개
- old deployment or generated launcher; not validated: 8개
- operational log: 1개
- asset/data rights not verified: 577개
- replaced documentation or deployment marker: 2개
- configuration replaced by examples: 7개
- dependencies (not audited): 12,139개
- backup/operational archive: 14개
- operator-specific text; replaced with local placeholders where required: 5개
- TLS operational material: 2개
- old patch manifest (not applicable): 1개

상세 제외 경로는 `EXCLUDED_FILES.tsv` 참조. node_modules는 개별 파일 목록 대신 그룹으로 기록합니다.
원본의 공개 도메인/브랜드 이름은 일부 UI 안내 및 출처/파트너 링크에 남아 있습니다. 이를 전부 제거하는 것은 요구되지 않았으며 실제 운영 연결은 별도로 설정합니다.
실제 OAuth 비밀키, 세션 키, DB 관리자 암호, 연동 키 및 SSL 개인키는 노출 가능성을 검토하고 필요하면 폐기·재발급하세요. 이 ZIP에서 제거하는 것만으로 기존 키가 폐기되지는 않습니다.

## 2차: 원본 레포 기준 재구성
1차의 실제 운영 비밀값 제거 조치는 유지했습니다. 원본의 이미지/오디오 539개 및 글꼴 2개를 복원했고, 그중 운영본과 다른 6개는 원본 바이트를 사용했습니다.
원본 구조에 맞춰 global.inc.json, auth.inc.json, 루트 db.sql(스키마 전용), server-setup.bat, Server/run.bat를 제공하며, 구형 Docker/Compose와 삭제 배치 파일은 보류했습니다.
1차 통계는 당시 후보에 대한 기록입니다. 현재 제외 파일 목록은 EXCLUDED_FILES.tsv, 에셋 복원 목록은 UPSTREAM_ASSETS.tsv를 참조하세요.
