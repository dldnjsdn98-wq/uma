# T01 데이터·리소스 파이프라인 (한국 서버 기준)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료(PR #1 병합) | 없음(T00과 병행. 패키지 위치만 T00 구조를 따름) | DOM-08, `docs/03-리소스-데이터.md`, 02 문서 4.3 | `feat/t01-data-pipeline` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T01-data-pipeline.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t01-data-pipeline로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

현행 데이터·이미지를 새 구조의 앱 데이터로 변환하는 재현 가능한 파이프라인을 만든다. 모든 일정 데이터는 한국 서버 기준으로 정규화한다.

## 범위

- 원본 압축본을 받아(링크는 사용자·총괄에게) `data/raw`, `dist/assets`, `dist/vendor`를 작업 폴더에 푼다. **`data/private`는 열지도 커밋하지도 않는다**
- `tools/build-data`: legacy/dist/data + raw → `packages/data/generated/*.json`(02-4.3 표: cards, supports, skills 인덱스/상세 분리, support-performance 슬림본, affinity, inherited-skills, factor-catalog, events(대회), guides 매니페스트, margins/{courseKey})
- zod 스키마(`packages/schema/data/*`)와 로더(`packages/data`: 지연 로딩·캐시·검증), 카탈로그 뷰모델(한국어 병합, id 문자열 통일)
- 서버 기준 날짜: 모든 항목에 `krDate` / `krEstimated` / `jpDate`, 한·일 격차 모델 데이터(`kr-jp-offset.json`)와 해석 함수(`resolveKrDate`), 출시 판정 유틸(KST)
- 이미지: 카드·서포트 PNG → WebP(+썸네일) `packages/assets`. ORB 템플릿은 원본 PNG에서 바이너리(`.bin`+메타)로 재생성
- 신규 데이터 조사·수집 스크립트 골격: 코스 데이터(GOAL-02), 서포트·육성마 이벤트(한국어 제목·선택지·힌트, TRN-04), 스킬 효과 수치(GOAL-03 휴리스틱용). 출처·라이선스·갱신 방법을 문서화
- `tools/golden`: legacy 엔진(node로 실행 가능한 모듈)으로 회귀 기준값 생성 — 상성 점수, 균형 덱, MCKP, 조건 판정, 인자 평가
- **서포트 돌파별 레벨 상한 교차 확인**: 현재 기획값(SSR 0~4돌 = 30/35/40/45/50)은 임의값이다. 한국 서버 공지, 게임 데이터, 공략 사이트로 SSR·SR·R의 돌파 단계별 상한을 확인해 `limit-break` 데이터로 만들고, 출처·확인일을 결정 기록에 남긴다. 값이 다르면 총괄에 알린다
- 폰트(ChocoCookie) 배포 라이선스 확인, 결과를 결정 기록에 남김

## 만들 위치

`tools/build-data`, `tools/golden`, `packages/{schema/data,data,assets}`

## 참고 자료

`docs/03-리소스-데이터.md`(파일·스크립트 목록, 유지/폐기 분류), `docs/analysis/*`(데이터 소비 방식), `legacy/scripts`, `legacy/dist/data`

## 계약

- 내놓음: 데이터 스키마·로더·뷰모델, `resolveKrDate`, 이미지 경로 헬퍼, ORB 템플릿 바이너리, 골든 파일
- 이후 데이터가 필요한 작업은 이 로더만 쓴다(직접 fetch 금지)

## 완료 기준

1. `pnpm build:data`가 깨끗한 환경에서 같은 산출물을 만든다(결정적 출력)
2. 모든 산출 JSON이 스키마 검증을 통과한다
3. 이미지 총용량과 변환 전후 비교표, 썸네일 생성
4. 골든 파일이 `fixtures/golden/`에 생성되고 생성 방법이 문서화됨
5. 신규 데이터(코스·이벤트·스킬 효과) 출처 조사 결과와 미확보 항목 목록을 지시서에 기록

## 범위 밖

- 미래시 데이터 수집(T14), 화면 프로필(T04), 기능 화면

## 진행 결과 (2026-12-10)

| 완료 기준 | 결과 |
|---|---|
| 1. 결정적 출력 | `pnpm build:data`가 `legacy/dist/data` + 커밋된 `tools/build-data/sources`만으로 돈다(압축본 불필요). 두 번 빌드 바이트 비교·커밋본 비교 테스트 통과, `manifest.json`에 파일별 SHA-256과 `contentHash` |
| 2. 스키마 검증 | 산출 JSON 159개 전부 zod 검증·해시 일치 테스트 통과(`packages/data/test/generated.test.ts`). 빌드도 쓰기 전에 검증 |
| 3. 이미지 | PNG 834장 219.7MB → WebP 38.2MB + 썸네일 2벌(sm 96px·md 224px). 비교표: `tools/build-data/README.md`. ORB 템플릿 587개 재생성(15.3MB, 현행 21.9MB) |
| 4. 골든 | `fixtures/golden/` 5종(상성·조건 판정·MCKP·균형 덱·인자 평가), 생성 방법 `tools/golden/README.md`, `--check`로 재현 확인 |
| 5. 신규 데이터 조사 | 아래 "신규 데이터 조사 결과" |

테스트: `packages/data` 178개, `tools/build-data` 10개, `packages/assets` 5개 통과. TypeScript strict(+noUncheckedIndexedAccess) 오류 없음.

### 내놓은 계약

- 스키마: `packages/schema/data/*` (`@uma/schema/data`)
- 로더·뷰모델: `@uma/data` — `createDataClient`, `fetchFromBaseUrl`, `catalog()`, `@uma/data/node`의 `readFromDirectory`
- 서버 기준 날짜: `resolveKrDate`, `estimateKrDate`, `todayKst`, `isReleasedKr`, `isVisible`, `releaseState`
- 이미지 경로: `@uma/assets` — `cardImage`, `supportImage`, `orbTemplatePaths`, `parseOrbTemplates`
- 골든: `fixtures/golden/*.json`

### 신규 데이터 조사 결과

| 항목 | 확보 | 출처 | 미확보 |
|---|---|---|---|
| 코스(GOAL-02) | **확보**: 경기장 17·코스 138 형상(코너·직선·경사·구간·스퍼트 시작·스탯 보정) → `courses/*.json`. 한국 CM 1~43 일정·코스 → `competitions.json` | GameTora racetracks, 한국 CM 일정 | 코스별 레이스 이름(G1 등) 목록, 경기장 10202·10203 한국어 이름(한국 미출시, 임시 표기), 한국 서버 코스 보정 이력 |
| 육성 이벤트(TRN-04) | 일본어만: 서포트 557장·이벤트 2,496·선택지 4,134·스킬 효과 1,710(legacy 수집본). `collect training-events`가 스키마 초안으로 변환 | ウマ娘.攻略.tools(legacy) / 후보: GameTora 이벤트 도우미 `training_events/{ssr,sr,friend,group,char,char_card,shared,scenario}`(한국어 페이지 있음) | **한국어 제목·선택지·결과 문구 전부**, 육성마(카드) 이벤트, 시나리오 공통 이벤트. GameTora 호스트가 이 환경에서 막혀 수집 못 함 |
| 스킬 효과 수치(GOAL-03) | 스킬 2,220개 효과 type·값·기본 지속시간·조건(`skills/details.json`), 마신차 1코스(한신 2200m, 1,998행) | GameTora skills, u-tools | 효과 type 코드 의미 사전, 한신 2200m 외 코스 마신차, 거리 보정 지속시간 공식 검증. `collect skill-effects`가 GameTora static 사전을 받는다 |

수집 스크립트 골격: `tools/build-data/src/collect/*`(요청 간격 1초·재시도·출처·수집일 기록, 결과는 `--out` 초안 → 검토 → `sources/`).

## 열린 질문

- ~~**[T00] 루트 설정**~~ → 해결(T00 통합): 루트 `build:data`·`check:data`·`golden:check` 스크립트와 CI 단계가 들어갔다. 원래 메모: `pnpm-workspace.yaml`에 `packages/*`, `tools/*` 포함 / 루트 스크립트 `"build:data": "pnpm --filter @uma/build-data build"` / CI에 `pnpm --filter @uma/build-data check`와 `node tools/golden/src/generate.mjs --check` / `pnpm.onlyBuiltDependencies`에 `esbuild`(sharp는 prebuilt라 없어도 동작) / dependency-cruiser에서 `tools/golden → legacy`만 예외 허용.
- ~~**[T00] `packages/schema/package.json`**~~ → 해결(T00이 합침). 원래 메모: 로컬 실행을 위해 최소본(`exports: {"./data": "./data/index.ts"}`, zod)을 커밋했다. T00의 schema package.json과 충돌하면 T00 쪽을 살리고 `./data` export와 zod 의존성만 합쳐 주면 된다.
- ~~**[T00/T17] 정적 자산 배포 방식**~~ → 해결: 웹은 `data/`·`assets/` 정적 경로(`DATA_BASE = 'data'`), 데스크톱은 `app://bundle/`에서 서빙한다(T17). 원래 메모: `packages/data/generated/`와 `packages/assets/{images,vision}/`를 앱이 어느 URL로 내보낼지(Vite `publicDir`/복사 플러그인, Electron은 `app://`). 로더는 기준 URL만 받으면 된다.
- ~~**[사용자] 데이터 출처 라이선스**~~ → 결정(사용자, 2026-12-10): 현행처럼 요약 데이터로 계속 쓰고, 앱 정보 화면에 출처(GameTora·攻略.tools·인벤 등)를 표기한다. 출처 측 요청이 있으면 해당 데이터를 뺀다.
- ~~**[사용자] 폰트**~~ → 해결: 새 UI는 SUIT(OFL)를 쓴다(T00). ChocoCookie는 쓰지 않는다.
- ~~**[사용자/T15] 육성 이벤트 한국어 데이터**~~ → 해결: 인벤 이벤트 선택지 검색기로 확정, 수집은 후속 작업 **T01b**(`docs/tasks/T01b-training-events-kr.md`)로 분리(아래 결정 기록).
- **[사용자]** 이미지(지금은 약 60MB, 썸네일 2벌 포함)를 일반 Git으로 커밋했다(파일당 최대 수백 KB). 저장소가 커지는 것이 문제면 LFS 전환을 검토(사용자 결정 대기).

## 결정 기록

### 후속(2026-12-22): 가까운 대회를 버리지 않기·수입원 회차 이름(화면 점검 D31)

- 일본 공지에서 14일 안의 대회를 모두 같은 대회로 보아 9월 29일 CLASSIC이 9월 18일 MILE에 밀려 빠졌다. 둘 다 일정표(`sources/race-events.json`)에 있으면 회차로 가른다. 일정표에 없는 대회와 반년 일정 공지는 지금처럼 14일로 본다.
- 수입원의 제16회 리그 오브 히어로스 이름도 일정표의 회차로 바로잡는다. 날짜(보상일)와 id는 그대로다.

### 후속(2026-12-22): 대회 날짜를 시작일 하나로(화면 점검 A2)

- **증상**: 1월 챔피언스 미팅이 목표에서는 1월 11일, 홈·미래시에서는 1월 16일이었다. 다른 챔피언스 미팅도 5~6일, 리그 오브 히어로스는 6일씩 달랐다.
- **원인**: 시트의 대회 날짜는 시작일이 아니라 보상을 받는 날(마지막 경기 날)이다. 일본 날짜를 GameTora 일본 일정과 맞춰 보면 모두 대회 마지막 날 근처이고, 공지로 확정된 11월 대회(11-13~11-19)도 시트는 11-18이다.
- **결정**: 일정(`future/events.json`)에는 시작일을 쓴다. 순서는 `competitions.json` → GameTora 한국 일정 → 일본 시작일 + 격차 모델이다(`steps/race-schedule.ts`). 종료일을 알 수 있게 `durationDays`도 채운다.
- **수입원은 그대로**: `future/income.json`의 대회 날짜는 보상을 받는 날이라 시트 값을 둔다. 시작일로 바꾸면 픽업 전에 받을 쥬얼을 일찍 세게 된다. 테스트는 이 날이 대회 기간 안인지 본다.
- **함께 고쳐진 것**: 일본 9월 챔피언스 미팅이 시작일과 보상일로 두 번 나오던 것, 대회가 끝난 뒤의 '특별 상품 신청' 공지가 리그 오브 히어로스 일정으로 잡히던 것, 시트가 제16회 리그 오브 히어로스를 제15회로 적은 것.
- **근거 자료**: `sources/race-events.json`(`collect race-events`, 확인일 2026-12-22). 한국 챔피언스 미팅 43개의 시작·종료일은 같은 날 GameTora와 다시 맞춰 봤고 바뀐 것이 없다.
- **검사**: `tools/build-data/test/competition-dates.test.ts`가 목표와 미래시의 모든 대회를 맞춰 본다. 일정표에 없는 시트 대회가 있으면 빌드가 경고한다.
- **확인 필요**: 제12회 리그 오브 히어로스(12-04)는 한국 공식 공지를 확인하지 못해 시작일이 지났어도 예상으로 둔다.

### 후속(2026-12-22): 리팩토링(동작 변화 없음)

- `build.ts` 본문을 산출물 묶음별 `src/emit/*`로, 쓰기·비교를 `src/output.ts`로 나눴다. `build.ts`에는 단계 순서만 남는다.
- `steps/{catalog,competitions,skills}`, `collect/inven/{reward-parser,fetch,report}`를 역할별 함수로 나눴다. 파일 안에서만 쓰던 `export`를 뗐다.
- `steps/catalog.ts`의 `makeDates`는 그대로 뒀다. 날짜 출처 우선순위(DOM-08)를 위에서 아래로 읽는 짧은 함수라 나누면 규칙이 흩어진다.

### 후속(2026-12-16): UI/UX 점검 #02·#27(데이터 쪽 확인)

- **#02 보유 육성마 하단 초상화 빈칸**: 에셋 누락이나 매핑 문제가 아니다.
  - 카탈로그의 카드 271장과 서포트 563장이 모두 이미지·썸네일(sm·md)과 manifest를 갖고 있다. 회귀 테스트는 `packages/assets/test/assets.test.ts` '데이터의 모든 카드·서포트에 이미지가 있다'이다.
  - 현재 main 웹 빌드(1440폭)에서 스크롤하면 221장 모두 그림이 뜬다(깨진 이미지 0).
  - 스크롤 없이 전체 페이지 캡처만 하면 하단 45장이 빈 네모로 나와 보고서 증상이 재현된다. `ImageCard`의 `loading="lazy"` 때문에 화면 밖 이미지를 아직 받지 않은 상태라서다.
  - 로딩 중 대체 표시는 T00 몫이다(보고서 분배대로).
- **#27 뒤랑달/듀랜달**: 한국 서버 게임 표기는 **뒤랑달**이다.
  - 근거: 인벤 이벤트 DB(게임 문구 그대로: 카드명 `[Chevalier fidèle] 뒤랑달`, 이벤트 '기사 뒤랑달 경의 시'), GameTora 한국어 이름, 현행 ko.json이 모두 '뒤랑달'이다.
  - 도감 데이터(cards·supports·characters·이벤트)는 이미 '뒤랑달'이고, 미래시 픽업 대상 매핑(112101·30268)도 맞다.
  - '듀랜달'은 미래시 시트에서 온 문구(픽업 이름 2건, 수입원 이름 1건)에만 남아 있다. 이 문구 정리는 미래시 변환기 담당인 T14에 알렸다.

### 후속(2026-12-15): 전체 코드 리뷰 사소 — emit 경로 중복 방지

- `buildAll`의 `emit`이 같은 경로를 두 번 내면 실패하게 했다. 덮어쓴 파일이 manifest에 두 번 들어가는 일을 막는다.
- 미래시 id 안정화(보통 5)와 미래시 정렬(`localeCompare`)은 미래시 변환기 담당인 T14가 맡는다(총괄 결정). T01이 먼저 만든 작업은 참고용으로 T14에 넘기고 브랜치에서 되돌렸다.

### 후속(2026-12-15): 레이스 목록 `races.json`(T06 요청, 계약 변경(추가) 총괄 승인)

- **출처**: GameTora 공개 데이터 `races`(331건, 한국어 이름 모두 있음)와 `race_instances`(육성 일정). 이름 사전처럼 난독화된 파일은 쓰지 않는다. `collect races`가 필요한 필드만 `sources/races.json`에 저장한다.
- **스키마**: `RacesFile`·`Race`·`RaceGrade`·`RaceSlot`, 로더 키 `races`. 코드 변환은 등급 100/200/300/400/700 → G1/G2/G3/OP/Pre-OP, 주로 1/2 → turf/dirt, 방향 1/2/4 → right/left/straight이다. 일정 year 1~3은 주니어·클래식·시니어다.
- **check:data 규칙**: 없는 코스(courseKey), 코스와 다른 경기장이나 거리, 중복 id, 알 수 없는 코드, 없는 레이스의 일정이 있으면 빌드가 실패한다. 331건 모두 기존 코스와 연결되고 거리도 맞는다.
- **확인 필요**: 출처에 한국 서버 출시 여부가 없다. GameTora의 'pre_nar'(26건), 기타 did_not_exist(6건), 영어판 미출시(13건), 순회 개최(JBC 3건, 대체 코스 없음) 표시는 `meta.notes`에 남겼다. 같은 이름의 변형(구판·시나리오용)은 `schedule`이 비어 있다.

### 후속(2026-12-15): 서포트 이벤트 스킬 보충(T07 보고)

- **문제**: `supports.json`의 `hintSkills`·`eventSkills`는 일본 DB `skills.json`의 hint/event 출처만 뒤집어 만들어, 새 카드(4.5주년 30264~30266, R 10132~10134)와 일부 기존 카드(30180·30221·30252·30258 등)에서 이벤트로 얻는 스킬이 빠졌다(30266은 0개).
- **처리**: 빌드가 한국 이벤트 데이터(인벤, 보정 반영 후 `events/support/*.json`)의 `skillHint`·`skill` 보상 id 중 hint/event 어디에도 없고 스킬 인덱스에 있는 것을 `eventSkills`에 합친다(`src/steps/event-skills.ts`). 스키마는 바꾸지 않았다.
- **출처 표시**: 합친 카드와 스킬을 `supports.json` `meta.notes`에 `eventSkills 보충(인벤 한국 이벤트 데이터 <확인일>…) 18장: 10084(201552), …` 형식으로 남긴다. 일본 DB 출처 목록은 그대로 둔다.
- **결과**: 18장 보충(출시 10장 + 미출시·추정 8장). 보고된 10장(30264·30265·30266·10132~10134·30180·30221·30252·30258)이 모두 들어갔다.
- **재발 방지**: 합친 뒤에도 이벤트 스킬이 빠진 서포트가 있으면 `build`·`check:data`가 실패한다. 단위·회귀 테스트 `test/event-skills.test.ts`.

### 후속(2026-12-14): 시나리오 이벤트·친구/그룹 카드 보충 출처 조사 — 출처 없음

- **요청**: 무인도 등 시나리오 메인 이벤트 수집, 인벤에서 일본 원문보다 이벤트가 적은 친구·그룹 서포트 9장(10074·10128·30067·30080·30081·30137·30180·30241·30257) 보충.
- **uma.inven.co.kr**: 검색 API 유형이 common·chara·scard뿐이라 시나리오 이벤트가 없다('무인도 프로젝트' 0건). 공략 게시판의 시나리오 글은 개선문(2024-12)까지만 있다.
- **namu.wiki**: 자동 접속을 사이트가 403으로 막는다(총괄 확인). **www.inven.co.kr**: 환경 허용 목록에 없어 쓰지 않았다.
- **GameTora**(gametora.com, 사용자 허용 2026-12-13): 공개 데이터 13건을 1.5초 간격으로 받았다.
  - 받은 것: manifest, `training_events/{scenario,friend,group}`, `scenarios`, `scenario-names`, `dict/te_names_by_id_{ko,ja}`, `dict/te_pairs_ko`, `dict/choice_texts_ja`, `dict/evrew`, `dict/te_names_{ko,ja}`, 이벤트 도우미 한국어 페이지.
  - 시나리오: `training_events/scenario`는 숫자 id와 보상 코드만 있고, 무인도는 1건(400011023)뿐이다.
  - 이름·선택지 사전(`te_names_*`, `choice_texts_ja`)은 GameTora가 일부러 난독화했다. 이를 풀면 사이트 보호를 우회하는 것이라 **풀지 않았다.**
  - 평문 사전 `te_names_by_id`(184건)는 캐릭터 이벤트 일부뿐이고 시나리오 id가 없다.
  - 친구·그룹: 평문 한국어 사전 `te_pairs_ko`(1254건, 497장)에 9장이 아예 없다.
- **결론**: 쓸 수 있는 공개 출처가 없어 수집하지 않았다(스키마·데이터 변경 없음). 남은 길은 두 가지다. (a) 게임 화면에서 직접 모으기(T15 녹화·인식), (b) 다른 공개 한국어 출처 정하기. 사용자 결정을 기다린다.


### 후속(2026-12-13): 인벤 목록 보충을 확정 → 추정으로(총괄 결정)

- **제보(T14)**: 4.5주년 카드 5장의 `krDate`가 2026-12-11이었다. 육성 109701, 서포트 30264·30265·30266·10134. 카카오게임즈 보도자료(인벤 2026-12-11 게시, news=324509)에는 "4.5주년 캠페인 제2탄을 13일부터"라고 나온다.
- **원인**: 12-11 후속의 "인벤 목록에 있으면 출시됨, 추정일이 확인일보다 늦으면 확인일로 당김" 규칙. 인벤 목록은 발표만 되고 출시 전인 카드도 미리 싣는다. 5장의 격차 모델 추정일은 정확히 12-13이었다.
- **결정**: 인벤 목록에만 있고 공식 날짜가 없는 항목은 `krDate`를 비우고 `krEstimated`에 격차 모델 추정일을 넣는다(DOM-08 확정/추정 구분 유지). 출시 판정은 추정+7일 규칙이 맡는다. 공식 근거가 있는 7장만 `overrides/kr.json`에 `krDate` 2026-12-13과 출처를 적었다. R 3장(10132·10133·10134)은 보도자료에 직접 나오지 않아, 같은 캐릭터 SSR(30264·30265·30266)과 일본 출시일(2025-08-24)이 같은 점으로 12-13 일정에서 추론했다(총괄 승인).
- **추정일 경과 경고**: 인벤 목록에 있는 항목에는 "인벤 목록 있음"을 붙여, 실제로 확인이 필요한 것(30240, loh12)과 구분한다.

### 후속(2026-12-12): 사용자 한·일 격차 보정 화면(DOM-08, T18 후속)

- **화면**: 설정 > 한국 서버 일정 보정. 사용자가 두 서버 날짜를 모두 아는 쌍(최근 픽업·이벤트) 1~3개와 메모를 넣는다. 쌍마다 기본 모델 대비 차이(일)를 배지로 보이고, 초기화 버튼을 둔다. 설명은 도움말 아이콘에 둔다.
- **계산**(`@uma/domain/kr-release`, 순수 함수·단위 테스트): 사용자 쌍을 격차 모델 기준점으로 더한다. 같은 일본 날짜면 사용자 값이 이긴다. 기준점 사이는 보간하고, 마지막 이후는 기울기로 외삽한다. 원래 data에 있던 추정기(`makeKrEstimator`·`mergeAnchors`)를 domain으로 옮기고, data는 같은 이름으로 다시 내보낸다.
- **항목 반영 규칙**(`calibrateDates`):
  - 확정일(`krDate`)은 그대로 둔다.
  - 빌드 예상일(`krEstimated`)이 있으면 "보정 추정 − 기본 추정" 차이만큼 옮긴다. 시트·수집 단계의 종류별 격차(예: LOH 474일)를 살리기 위해서다.
  - 일본 날짜만 있으면 보정 모델로 새로 추정한다.
  - 일본 날짜가 없으면 보정할 수 없어 그대로 둔다.
- **검사**: 날짜 형식, 한국이 일본보다 빠름, 격차 0~1000일 범위, 같은 일본 날짜 중복을 쌍마다 알린다. 검사를 통과한 완성 쌍만 저장한다.
- **저장·연결**:
  - store `shell.krCalibration`(설정 백업 묶음에 포함)
  - selector `krCalibration`·`krDates`·`krBasis`(`@uma/feature-shell/selectors`)
  - 연결한 곳: 보유 `listedCards`·`listedSupports`(출시·출시(추정) 판정), 출시(추정) 배지, 덱 후보, 미래시 `dateResolver`
  - 보정을 바꾸면 시그널로 바로 다시 계산된다. 기본 모델은 보정이 있을 때만 불러온다.
- **근거 표시**: 보유 "출시(추정)" 배지와 미래시 "예상" 배지의 툴팁에 "기본 모델"/"사용자 보정"을 항목별로 보인다. 일본 날짜가 없는 항목은 보정되지 않으므로 기본 모델로 표시한다.
- **버그 수정(2026-12-12, APK 106 실기기)**: '+ 추가' 뒤 날짜를 한 칸만 고르면 행이 사라지고 "기본 모델 사용 중"으로 돌아갔다.
  - 원인: 저장 뒤 IndexedDB 변경 알림으로 저장소 값이 같은 내용의 새 객체로 다시 읽히는데, 화면이 이를 객체 동일성으로 "외부 변경"이라 판단해 반쪽 행을 뺀 저장값으로 입력을 덮어썼다.
  - 수정: 마지막으로 저장한 내용(JSON)과 비교해 내용이 다를 때만 다시 맞춘다. 미완성 행은 편집 중 유지하고, 완성되어 검사를 통과한 쌍만 저장·계산에 쓴다.
  - 재현 테스트: 단위(jsdom, 저장소 다시 읽기)와 웹 E2E(실제 IndexedDB). 둘 다 수정 전 코드에서 실패하는 것을 확인했다.

### 후속(2026-12-11): 출시됐는데 한국 날짜가 빠진 항목

- **발견**: 사용자가 보유한 라인 크라프트 [Eternal Fairytale](110902)의 `krDate`가 null이었다. `krEstimated`는 2026-11-10이었다. 그래서 '미출시 포함'이 꺼져 있으면 보유 화면에 나오지 않았다. 원인은 한국 출시일 원본(GameTora 스냅숏 2026-10-26, legacy ko.json)이 스냅숏 이후 출시분을 모르는 것이다.
- **출처 조사**: 카카오 공식 공지, 공식 사이트, GameTora, 인벤 웹진(www.inven.co.kr)은 이 환경의 네트워크 정책으로 막혀 있다. 나무위키는 403이다. 접근할 수 있는 인벤 우마무스메(uma.inven.co.kr)의 DB·덱빌더 페이지에는 **출시일이 없다.** 대신 덱빌더 목록이 한국 서버 출시분만 싣는다. code가 게임 id와 같고, 카탈로그에 없는 code는 0건이다.
- **결정**: 한국 출시일 원본이 빈 항목 가운데 인벤 목록에 있는 것은 출시된 것으로 본다. `krDate`에는 격차 모델 추정일을 넣는다(476일 격차가 2021년 말 이후 일정). 추정일이 확인일보다 늦으면 확인일로 당긴다.
  - 대상 22건: 육성 103103·108802·108902·109102·110902·111301·109701 / 서포트 10084·10129·10131·10132·10133·10134·20089·30258·30259·30261·30262·30263·30264·30265·30266.
  - 109701·10132~10134·30264~30266은 추정일이 오늘 이후였는데 이미 목록에 있었다. 그래서 확인일 2026-12-11로 당겼다(실제 출시일은 이보다 이르다).
  - **이 날짜들은 추정값이다.** 공식 공지 등으로 정확한 날짜를 확인하면 `overrides/kr.json`에 적어 고친다. 30258은 사용자 확인 날짜(2026-10-30)가 이미 오버라이드에 있다.
- 총괄이 준 15건 가운데 **서포트 30240(정글 포켓 SSR)** 만 남겼다. 기존 오버라이드에 "한국 미출시, 카탈로그의 한국 날짜가 잘못"으로 기록돼 있고, 인벤 한국 목록에도 없다. 경고 목록에 계속 나온다.
- **재발 방지**: `build:data`·`check:data`가 "예상일이 7일 이상 지났는데 krDate 없음"을 경고로 나열한다(`staleEstimates`, 실패 아님). 현재 걸리는 항목은 2건이다: 서포트 30240, 대회 loh12(예상 2026-12-04, 공지 미확인).
- **[제안 — 총괄 승인 대기] 추정일이 지난 항목의 표시 규칙(DOM-08)**
  - 지금 규칙(`isVisible`)은 `krDate`가 오늘 이전일 때만 '출시'다. 예상일만 있는 항목은 날짜가 지나도 '미출시'로 숨는다. 그래서 출시일 수집이 늦으면 사용자가 가진 카드가 사라진다.
  - 제안: `releaseState`에 `'released-estimated'`(출시 추정)를 추가한다. 기준은 `krDate`가 없고 예상일이 오늘(KST)보다 N일(제안 7일) 이상 지난 경우다. '미출시 포함'이 꺼져 있어도 이 상태는 보인다. 화면에는 "출시(추정)" 배지와 예상일을 툴팁으로 표시한다.
  - 7일 여유를 두는 이유: 격차 모델 오차와 한국 일정 변동(픽업 연기 등)으로 아직 안 나온 카드가 미리 보이는 것을 줄이기 위해서다.
  - 보유 표시 예외: 사용자가 보유로 등록한 항목은 출시 상태와 관계없이 항상 보인다. 보유 사실이 곧 출시 증거이기 때문이다. 이 예외가 이번 문제를 가장 직접 막는다.
  - 영향: `@uma/data`의 `isVisible`·`releaseState`·`CatalogView.visible*`. 이를 쓰는 T02(보유)·T07(덱)·T14(미래시) 화면. 공개 API 변경이라 docs/06도 함께 고친다.


- **육성 이벤트 한국어 출처 = 인벤**(총괄 결정, 2026-12-10): 인벤 "이벤트 선택지 검색기"(uma.inven.co.kr/dataninfo/deckbuilder)가 한국 서버 기준 이벤트명·선택지·보상을 주고, 코드가 게임 내부 ID와 같다(표본 대조 일치). GameTora는 이 환경에서 막혀 있고 한국어 문구도 인벤이 한국 서버 원문에 더 가깝다. 빌드 시점 수집 + 출처·확인일 보존, 앱 안 출처 표기. 수집은 T01b.

- **입력 경계**: `build`의 입력은 저장소 안 파일만(`legacy/dist/data`는 읽기 전용 입력, `data/raw`는 `snapshot`으로 필요한 부분(약 190KB)만 `sources/`에 커밋). 그래서 깨끗한 환경에서 압축본 없이 재현된다. 이미지·템플릿은 압축본이 필요해 결과물을 커밋한다.
- **파일 형식**: 모든 산출 파일은 `{schemaVersion: 1, meta: {sources, notes}, items}` 래퍼. 모든 id는 숫자 문자열(캐릭터 id 포함).
- **대회 파일 이름**: 02-4.3의 "events(대회)"는 육성 이벤트(`events/support|chara`)와 헷갈려 `competitions.json`으로 했다. 대회 id는 `cm{번호}`(GameTora 한국 CM 번호, 현행 cm39와 일치), 현행 events.json 항목이 우선.
- **일본 날짜**: 격차 모델과 같은 출처인 GameTora `release`를 우선하고 없으면 catalog 공개 시각(JST 날짜). 서포트 57장에서 catalog와 2~10일 차이가 있다(경고로 집계).
- **격차 모델**: 기준점 + 구간 선형 보간 + 마지막 이후 기울기 외삽(사용자 기준점이 같은 일본 날짜면 우선). 현재 데이터는 2021년 말 이후 격차 476일 고정, 기울기 1.0.
- **스킬 인덱스 보정**: 계승 스킬 등 `conditionGroups`가 빈 항목은 `conditions`로 채운다(현행은 빈 배열이라 조건 판정이 "미확인"이 됨). 원본 `localized=true`여도 이름이 일본어면 `false`.
- **서포트 돌파별 레벨 상한(`limit-break.json`, 확인일 2026-12-10)**: SSR 30/35/40/45/50, SR 25/30/35/40/45, R 20/25/30/35/40(돌파마다 +5). **기획값과 같다.**
  - 근거 1 — 게임 데이터: 압축본 원본(ウマ娘.攻略.tools 효과표) 563장 전부 최대 레벨이 SSR 50 / SR 45 / R 40이고 효과표가 Lv1~50으로 채워져 있다. 빌드가 카드마다 `maxLevel = 풀돌 레벨`을 검사한다(어긋나면 빌드 실패).
  - 근거 2 — [GameWith 돌파 표](https://gamewith.net/uma-musume/69682): SSR 30→35→40→45→50, SR 25→30→35→40→45.
  - Game8 영문 가이드([541847](https://game8.co/games/Umamusume-Pretty-Derby/archives/541847))의 4단계(SSR 30/35/40/45, SR 25/30/35/40, R 20/25/30/35)는 0~3돌까지만 적고 풀돌 열이 빠진 표로 판단했다. 최대 레벨이 게임 데이터와 5 차이 나고, 앞 4단계는 위 표와 정확히 일치한다.
  - 한국 서버 공식 공지에서 단계별 수치를 찾지 못했다(미확인). R 단계별 값을 직접 적은 공략 출처는 찾지 못했고, 게임 데이터 최대 레벨 40과 +5 규칙으로 정했다.
  - 원본은 사람이 적는 `tools/build-data/sources/limit-break.json`(출처 포함)이다. 서포트 성능 슬림본도 이 표를 쓴다.
- **서포트 성능 슬림본**: 돌파 0~4에 해당하는 레벨 값만(`limit-break.json` 기준). `status=missing` 지표는 null.
- **고유효과 수치 없음**: 일부 서포트 고유효과는 수치가 없어 `value: null`.
- **ORB 템플릿 엔진**: Python OpenCV 대신 런타임과 같은 OpenCV.js(`@techstark/opencv-js 5.0.0-release.1`, 현행 vendor와 동일 파일)로 생성. 회색 변환은 `COLOR_RGBA2GRAY`(런타임 canvas 입력과 같음). 현행 템플릿 대비 특징점 98~99% 일치.
- **이미지 설정**: WebP q82 / 썸네일 q78. 05 문서 5.3의 썸네일 크기 단계 32/48/72/112를 2배 해상도로 덮는 두 벌을 만든다: `sm`(가로 96px → 32·48), `md`(가로 224px → 72·112). 비율은 원본 고정. 경로 `images/{kind}/{id}.webp`, `images/{kind}/{sm|md}/{id}.webp`, 헬퍼 `assetUrl(kind, id, size?)`.
- **폰트(ChocoCookie) 라이선스**: 폰트 파일 이름 테이블 확인 결과 `CreChoco M`, "Copyright ⓒ 2006 Cresumer All Rights Reserved"이고, 현재는 윤디자인이 산돌구름에서 판매하는 상용 폰트(Yoon Cre초코쿠키)다. 웹폰트·앱 동봉 재배포 허락을 확인할 수 없어 **저장소에 넣지 않는다.** T00은 오픈 라이선스 폰트를 계속 쓴다.
- **SUIT Variable 라이선스(05 문서 글꼴)**: npm `@sun-typeface/suit@2.0.5`의 LICENSE 확인 결과 "Copyright (c) 2022, SUNN, with Reserved Font Name SUIT", **SIL OFL 1.1**. 웹폰트·데스크톱·안드로이드 앱에 넣어 배포·상업 이용 가능(단독 판매 금지). 조건: 배포물에 LICENSE(OFL 전문·저작권 표시)를 함께 넣는다. 서브셋·변환 등 수정본은 예약 이름 "SUIT"를 쓰면 안 되므로, 수정하면 다른 글꼴 이름으로 등록하거나 원본 `SUIT-Variable.woff2`(624KB)를 그대로 쓴다. 출처: [github.com/sun-typeface/SUIT](https://github.com/sun-typeface/SUIT), 확인일 2026-12-10.
- **vendor**: `dist/vendor`(OpenCV.js·tesseract)는 npm·공개 저장소의 같은 파일이라 저장소에 넣지 않았다(T03에서 의존성으로). `racecourse.svg`는 현행 UI 배경이라 옮기지 않았다(UI 재현 안 함).
