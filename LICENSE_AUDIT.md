# 라이선스 및 제3자 자료 검토

판정은 업로드 ZIP 내부의 고지 및 파일 구조에 근거합니다. 외부 권리자의 계약, 허가서 및 최신 이용약관을 독립적으로 검증한 것이 아닙니다.

| 구분 | 발견한 근거 | 후보 처리 / 추가 확인 |
|---|---|---|
| KKuTu 원본 코드 | 루트 GPL v3 전문, 여러 소스에 JJoriping 2017 및 GPL v3-or-later 고지 | 고지 유지. [원 프로젝트](https://github.com/JJoriping/KKuTu) 및 모든 중간 fork의 출처/수정 이력 확인 필요 |
| fork 및 신규 수정 코드 | 기존 README와 법적 안내에서 GPLv3 계열 고지 | 소스 포함. 제3자에서 가져온 수정 코드/연동 모듈에 별도 조건이 없는지 확인 |
| jQuery | 두 jquery.js 내부에 jQuery 및 MIT 관련 고지 포함 | 파일 및 고지 유지. 합쳐진 플러그인 고지 및 해당 버전 확인 필요 |
| Font Awesome | `fa.css` 및 WOFF 파일 | CSS 고지 유지, WOFF 제외. 실제 버전의 CSS/폰트 라이선스 전문 및 재배포 조건 확인 |
| NanumBarunGothicLight | WOFF 파일 | 제외. 해당 배포본의 OFL 등 실제 라이선스 파일과 저작권 표시 확인 필요 |
| 이미지/로고/로그인 서비스 SVG | 파일 다수, 서비스 브랜드 포함 | 전부 제외. 원본 아트워크와 제3자 상표/브랜드 사용 조건 확인 |
| MP3 사운드팩/로비 BGM/효과음 | 원본 음원 다수 | 전부 제외. 작곡, 녹음, 편곡, 샘플 및 재배포 권한을 파일별 확인 |
| FLA 및 리소스팩/영상 | Flash 소스, CrownRun 리소스팩 ZIP, OAuth 검토 영상 | 제외. 권리자와 영상 내 개인정보 확인 |
| 속담/타자 자료 | proverbs.txt | 제외. 문구 수집 출처 및 편집 데이터의 이용 조건 확인 |
| 단어 데이터 및 기타 DB 자료 | 법적 안내에 표준국어대사전, 우리말샘, 한국어기초사전, WordNet, 끄코유틸, 끄투3, Roblox 한국 끝말잇기 등 표시 | 운영 덤프의 모든 데이터 행 제외. 출처별 분리 및 개별 라이선스 확인 필요 |
| 끄코유틸 | 원본 법적 안내에 CC BY-NC-SA 4.0 및 별도 허가 조건으로 표시 | 실제 허가 범위와 데이터 버전 확인 전 배포하지 않음 |
| 사전 뜻풀이 | 원본 법적 안내에 CC BY-SA 2.0 KR 표시 | 실제 데이터셋별 라이선스/저작자 표시/변경 표시 확인 필요. GPL로 일괄 재라이선스하지 않음 |
| WordNet | 원본 법적 안내에 WordNet 3.0 Copyright 2006 Princeton University 표시 | 해당 버전 라이선스 전문 확보 후 별도 배포 검토 |
| npm / Electron | package.json 및 lockfile 유지, 설치된 node_modules 제외 | 의존성별 라이선스/취약점/무결성 및 자체 수정 여부 미확인 |
| 끄투3 스타일 변경 및 federation kit | 파일/README에 관련 명칭이 표시됨 | 원작 재현 코드가 독자 구현인지, 외부 코드 또는 kit 재배포 허가가 있는지 확인 전 공개 보류 |

법적 안내 Pug는 출처 표시를 유지하기 위해 보존했습니다. 해당 페이지의 이용 허가 문구 자체가 실제 재배포 권한을 증명하지는 않습니다.
상표권과 코드 저작권은 별개이며 로고 사용 권한을 GPL로 추정하지 않습니다.

참고 링크(원본 고지에 포함):
- https://stdict.korean.go.kr/
- https://opendict.korean.go.kr/
- https://krdict.korean.go.kr/
- https://wordnet.princeton.edu/
- https://creativecommons.org/licenses/by-sa/2.0/kr/
- https://creativecommons.org/licenses/by-nc-sa/4.0/

## 원본 레포 확보 후 재검토 (2차)
위 1차 판정 중 이미지·음원 및 글꼴 제외 결정은 아래 결과로 변경합니다.

- 원본: `KKuTu-master(3).zip`, README의 이미지/소리 CC BY 4.0 및 원저자 고지 확인.
- 이미지·아이콘·GIF 490개 및 MP3 49개를 원본 그대로 포함. 6개는 운영본 교체 파일 대신 원본으로 복귀. 원저자 고지 및 파일별 해시 목록 포함. 개별 제3자 권리/상표권은 독립 검증하지 못했습니다.
- 나눔바른고딕 Light 1.002(2013) 및 Font Awesome 4.4.1 WOFF는 원본 그대로 포함. 폰트 내부 버전/저작권 정보와 공식 재배포 조건(OFL 1.1)을 확인하고 라이선스 전문과 고지 포함. 해당 배포본의 전체 출처 이력은 미확인.
- 원본 FLA 4개, 속담 텍스트, 원본 DB 데이터는 라이선스 적용 범위가 명확하지 않아 보류. 원본 SQL의 users/session COPY는 0행이나 사전·상점 등 582,522행의 전체 출처별 허가 및 권리 고지는 아직 불충분.
- 운영본 신규 로고·음원·영상·기타 에셋과 외부 구현의 권리 미확인 사항은 그대로 유지.
- 공식 확인 자료: https://fontawesome.com/v4/license/ ; https://help.naver.com/service/30016/contents/18088?lang=ko&osType=PC
