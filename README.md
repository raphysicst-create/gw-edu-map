# 강원 교육지도

전북 교육지도 업스트림을 포크한 **강원 전용 개인 업무 참고용 도구**입니다. 교육청 공식 서비스가 아닙니다.

현재는 **2026년 통계와 2022~2026년 추이를 제공하는 제한 공개판**입니다. 사용자 요청(2026-09-26)에 따라 전북판과 같은 KESS 전국 학교별 통계·한국교육시설안전원 위치 CSV·학교 공식 위치 안내를 연결했습니다. 최신 통계 기준일은 2026-04-01이며 학교 640개(본교 632개)를 제공합니다. 일반학교 위치 기준일은 2026-03-20, 특수학교 위치 확인일은 2026-09-26입니다. 18개 지표와 10개 교육문제 주제를 제공하며, 폐교재산·교육청 도서관 22개관·Wee센터 17곳·다함께돌봄센터 등재 56건·인구감소지역 지정을 연결했습니다. 도서관 21곳과 Wee센터 17곳은 공식 좌표를 지도에 표시합니다. 개축·임시 이전 중인 속초교육문화관의 과거 좌표는 제외했습니다. 기초학력은 18개 시군의 공식 학습클리닉 안내·지원 내용·게시 연락처를 제공합니다. 도 단위 센터·학교 내 조직은 제외하며 좌표 미확인으로 시군 집계와 목록을 표시합니다. 진로체험지원센터 18곳과 2026 AI 중점학교 27개교를 연결했습니다. AI 학교점은 통계와 유일하게 대응한 25개교이며, 지역이 충돌하는 무릉초는 연결을 보류합니다. 기초학력 18지역 모두 연락처를 제공하고, 폐교재산은 2026-09-01 보유200건·미활용50건 전체 명단을 제공합니다. 운영 배포는 별도입니다.

- [전국 자료 보충 및 검증 기록](docs/GANGWON_NATIONAL_DATA.md)

- [전체 개정 계획](docs/GANGWON_REVISION_PLAN.md)
- [구현 현황](docs/GANGWON_IMPLEMENTATION_STATUS.md)
- [독립 검증 기록](docs/GANGWON_VERIFICATION.md)
- [계획 요구사항별 인수 감사](docs/GANGWON_ACCEPTANCE_AUDIT.md)
- [학교 원자료 조사](docs/GANGWON_SCHOOL_SOURCES.md)
- [정부 경계·좌표 조사](docs/GANGWON_SPATIAL_SOURCES.md)
- [정책 원문·이용조건 조사](docs/GANGWON_POLICY_SOURCES.md)
- [과거 통계 조사](docs/GANGWON_HISTORY_SOURCES.md)
- [지역 코드·갱신·복구 안내](docs/REGION_PROFILE.md)

## 실행

Node.js 22, npm 10 이상을 사용합니다.

```sh
npm ci
npm run dev
```

지역 기본값은 `gangwon`입니다. 다른 profile을 지정하면 실패합니다. 기본 배경지도는 API 키가 필요 없는 OpenStreetMap입니다. 지도 설정에서 일반 지도와 경계만 보기를 전환할 수 있으며, 타일 연결이 실패해도 로컬 시군 경계와 학교 위치가 남습니다. 출처는 지도 하단에 항상 표시합니다. 지도 오른쪽 위의 `입체 지도` 버튼은 학생 한 명을 빛 하나로 나타낸 어두운 지형 지도(`?scene=light`)를 엽니다. 관련 코드와 지형 파일은 이 지도를 열 때만 내려받으며, 그래픽 가속이 없는 기기에서는 평면 지도로 돌아갑니다. 지도 위의 연도 막대로 2022~2026년 가운데 한 해를 고르거나(`?year=2023`) 재생하면 지도·숫자·목록이 함께 그 해로 바뀝니다. 지도 위의 `저장` 버튼은 보고 있는 지도를 PNG 그림이나 연도별 변화를 담은 약 11초짜리 영상(MP4, 지원하지 않는 브라우저는 WebM)으로 저장합니다. 제목·기준일·범례·출처가 함께 들어가고 OpenStreetMap 배경지도는 빠집니다. 만들기는 모두 브라우저 안에서 이루어지며 서버로 보내지 않습니다. [OSM 타일 이용정책](https://operations.osmfoundation.org/policies/tiles/)에 따라 현재 화면에 필요한 타일만 브라우저에서 요청하고 HTTP 캐시를 사용하며, 일괄 수집·오프라인 저장 기능은 제공하지 않습니다. 공개 주소와 VWorld 키 설정은 `.env.example`을 참고하세요. VWorld 배경지도·3D 건물은 서비스별 조건 검토 전까지 비활성 상태입니다.

## 데이터 작업

| 명령 | 용도 |
|---|---|
| `npm run data:gangwon:fetch` | 통합 등록부의 취득 원본을 체크섬과 등록된 GET/POST 방식으로 복원 |
| `npm run data:gangwon:audit` | 초기 두 CSV의 스키마·행·결측을 조사하고 내부 보고서 생성 |
| `npm run data:build` | 강원 공개 상태를 임시 폴더에서 구성하고 검증 후 교체 |
| `npm run data:validate` | 공개 manifest·출처·파일 목록·지역 및 데이터 버전·체크섬 검사 |
| `npm run data:gangwon:preflight` | 공개 자료 계약 검사. 준비 상태는 실패, 제한 공개 여부와 운영 조건은 별도로 확인 |
| `npm run data:gangwon:rollback -- --list` | 로컬 백업 ID 목록. `--preview`로 검증하고 `--apply`와 현재 버전을 지정해 이전 강원 공개본 복구 |
| `npm run data:world` | 공개 중인 시군 경계와 지형 고도로 입체 지도의 지형 파일(`public/world`) 생성. 시군 경계가 바뀌면 다시 실행 |
| `npm run data:history` | 등록된 KESS 5개 연도 원문으로 연도 재생에 쓰는 학교별 이력(`public/history`) 생성. 통계를 새로 공개하면 다시 실행 |
| `npm run social:build` | 개인 도구의 아이콘과 공유 이미지 생성 |

`data:regions`, `data:emd`, `data:kess`, `data:schools`, `data:indicators`, `data:issues`, `data:charset`는 전체 강원 빌드 진입점의 호환 별칭입니다. 부분 파일을 따로 공개하지 않습니다. 전국 출처 등록부가 있으면 KESS 5개 연도와 학교 위치를 포함한 빌드를 수행하며, 필요한 원천의 심사·해시가 맞지 않으면 중단합니다. 정부 경계·코드와 기존 교육부 2022 원본도 공유 빌드 단계에 필요합니다. 실패 시 기존 공개본을 유지합니다.

추가로 취득한 교육통계연보와 정부 경계의 경로·요청 방식·해시는 `data/sources/gangwon/*-sources.json`과 각 조사 문서에 있습니다. 원본과 중간 산출물은 Git에서 제외합니다. 가공 자료에는 `publishable`로 검토된 출처만 사용할 수 있습니다.

## 검사

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
```

현재 통과 범위와 미실시 범위는 [최신 검증 기록](docs/GANGWON_NATIONAL_DATA.md)을 따릅니다. 과거 독립 검증 기록과 최신 실행 결과를 구분합니다. 로컬 검사는 운영 배포·실제 기기·실제 VWorld API 검증을 대신하지 않습니다.

일반 `npm test`는 Git에 포함되지 않는 원본 파일 없이 실행합니다. 실제 원본 대조는 등록부의 원본을 확보한 환경에서 `GANGWON_MOE_INTEGRATION=1`(교육부 XLSX), `GANGWON_SPATIAL_INTEGRATION=1`(정부 경계 ZIP), `GANGWON_RELEASE_INTEGRATION=1`(전체 공개 파이프라인)을 각각 설정해 실행합니다. 환경변수가 없는 기본 실행에서는 이 원본 검사만 건너뜁니다.

## 유지할 기능

지도·학교 탐색·상세 HUD·18개 지표·10개 교육문제·시군 비교·실제 제공 연도별 추이·모바일 패널·URL 복원·WebGL 대체 화면을 강원 자료로 연결하는 개정 작업입니다. 자료 부족 항목은 상태와 사유를 노출합니다. 기존 전북 공개 파일은 강원 서비스에서 제공하지 않으며, 기존 파서는 참고용으로 남아 있습니다.

Next.js·React·deck.gl 구조는 유지합니다. 프레임워크 전환이나 자동 갱신 예약은 이번 작업에 포함하지 않습니다.

