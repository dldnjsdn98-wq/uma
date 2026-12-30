# tools/build-data — 데이터·리소스 파이프라인 (T01)

현행 데이터·이미지를 새 앱 데이터로 변환한다. 모든 일정은 한국 서버 기준(DOM-08)이다.

## 명령

| 명령                                                                     | 입력                                           | 출력                                                       | 비고                                                                                                                                                 |
| ------------------------------------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm build:data` (= `pnpm --filter @uma/build-data build`)              | `legacy/dist/data`, `sources/`, `overrides/`   | `packages/data/generated/**`                               | 오프라인·결정적. 깨끗한 환경에서 같은 바이트                                                                                                         |
| `pnpm --filter @uma/build-data check`                                    | 같음                                           | (비교만)                                                   | 커밋된 generated가 빌드 결과와 다르면 실패. CI용                                                                                                     |
| `… snapshot -- --raw <압축본>/data/raw`                                  | 원본 압축본 `data/raw`                         | `sources/{racetracks,tracks,kr-champions-meetings}.json`   | raw 갱신 때만. 출시일(`releases.json`)은 건드리지 않는다(`collect releases`로 받는다). 결과를 커밋                                                   |
| `… assets -- --src <압축본>/dist/assets`                                 | 카드·서포트 PNG                                | `packages/assets/images/**`, `manifest.json`               | 약 4분. 결과를 커밋                                                                                                                                  |
| `… vision -- --src <압축본>/dist/assets`                                 | 같음                                           | `packages/assets/vision/orb-*.{bin,json}`                  | 결과를 커밋                                                                                                                                          |
| `… collect -- <courses\|training-events\|skill-effects> --out <폴더>`    | 웹·legacy                                      | `--out` 초안                                               | 검토 후 `sources/`로 옮긴다                                                                                                                          |
| `… collect -- training-events --source inven [--refresh-all\|--offline]` | 인벤 이벤트 선택지 검색기(캐시 `cache/inven/`) | `sources/training-events-kr/*.json` + `REPORT.md`          | 저장소에 없는 새 주인만 받아 더한다(목록 1건 + 새 주인 수, 1.1초 간격·동시 1개, 캐시 없어도 됨). 아래 "인벤 이벤트를 다시 받을 때" 참고. 결과를 커밋 |
| `… collect -- utools-margins [--refresh]`                                | u-tools 코스별 스킬 효과 페이지(각질 4종)      | `sources/utools-margins/{courseKey}.json` + `_status.json` | 2초 간격·동시 1개, 코스마다 바로 저장해 중단 후 이어받기. 원본 HTML은 저장하지 않음. 결과를 커밋                                                     |
| `… fit-heuristic [--out <보고서.md>]`                                    | `generated/margins/*`                          | 휴리스틱 계수 재적합 표(stdout)                            | 실측 전 코스로 최소제곱·거리 구분별·코스 하나 빼고 맞추기                                                                                            |
| `… collect -- releases`                                                  | GameTora 카드·서포트 목록                      | `sources/releases.json`                                    | 일본·한국 출시일. 새 카드가 한국에 나왔을 때 다시 받는다. 결과를 커밋                                                                                |
| `… collect -- skill-evolutions`                                          | GameTora 스킬 목록의 `pre_evo`                 | `sources/skill-evolutions.json`                            | 진화 스킬 → 원래 스킬. 새 진화 스킬이 나오면 다시 받는다. 결과를 커밋                                                                                |
| `… collect -- race-events`                                               | GameTora 챔피언스 미팅·리그 오브 히어로스 일정 | `sources/race-events.json`                                 | 시작·종료일만. 새 대회 일정이 나오면 다시 받는다. 결과를 커밋                                                                                        |
| `… collect -- future-sheet --src <시트.xlsx>`                            | 사용자 시트 '말딸 미래시 계산기' xlsx          | `sources/future/{income,banners}.json`, 대조 fixture       | 시트 갱신 때만. 개인 메모는 넣지 않음(T14)                                                                                                           |
| `… collect -- future-news`                                               | umamusume.jp 공지 API(1초 간격, 캐시)          | `sources/future/news-notices.json`                         | 빌드 시점에만. 공지 본문 텍스트 앞부분만 저장                                                                                                        |

- **인벤 이벤트를 다시 받을 때**: 인벤은 이벤트를 뺄 때가 있다(2026-12-24부터 검색기에 선택지 없는 이벤트가 없다). 그래서 기준은 저장소의 `sources/training-events-kr`이다.
  - 기본 실행은 저장소에 없는 주인(카드·육성마)만 받아 더한다. 아직 이벤트가 없는 새 주인은 넣지 않고 다음에 다시 받는다. 확인일(`checkedAt`)은 더한 주인에만 적고 파일 전체의 것은 그대로 둔다.
  - `--refresh-all`은 전부(약 720건) 다시 받아 있던 주인이 바뀐 것을 `cache/inven-latest/CHANGES.md`에 적기만 한다. 받아들이려면 그 주인의 줄을 `chara.json`·`support.json`에서 지우고 기본 실행으로 다시 받는다. 이때는 인벤에서 빠진 이벤트도 함께 없어지니 먼저 보고를 확인한다.
  - `--offline`은 파서나 보정을 고친 뒤 캐시로 전부 다시 만든다(모든 주인의 캐시가 있어야 한다).
  - 어느 쪽이든 주인·이벤트·선택지·보상이 줄어들면 쓰지 않고 멈추고 무엇이 없어지는지 적는다. 이벤트명 보정은 `sources/training-events-kr/overrides.json`의 `titles`(id는 유지), 게임 화면과 다른 줄(값·갈래·선택지 문구)은 `lines`.
- **새 서포트를 더했으면** `collect -- choiceless-events --owners <id,…>`로 선택지 없는 이벤트를 GameTora 카드 페이지에서 채운다(`training-events-extra.json`에 더함). 인벤과 제목만 다를 수 있거나 뜻을 모르는 보상은 넣지 않고 "확인 필요"로 출력한다. 육성마는 채우지 않는다(총괄 결정).
- `sources/training-events-extra.json`: 인벤에 없는 '선택지 없는' 이벤트를 다른 출처에서 확인해 더하는 표. 인벤에 같은 이벤트가 생기면 빌드가 멈추니 표에서 지운다.
- 원본 압축본은 저장소에 넣지 않는다(링크는 총괄·사용자에게). 저장소 밖 임시 폴더에 풀고 `data/private`는 열지 않는다.
- `build`는 압축본 없이 돈다. 압축본이 필요한 단계(`snapshot`·`assets`·`vision`)는 결과물을 커밋한다.
- 환경변수 `UMA_RAW_DIR`, `UMA_SRC_DIR`, `UMA_OUT_DIR`로 경로 인자를 대신할 수 있다.

## 코드 구조 (`build`)

- `src/build.ts`: 단계 순서, 매니페스트, 추정일 경과 경고. 새 산출물은 여기에 단계를 하나 더한다.
- `src/emit/*`: 산출물 묶음마다 하나. 원본을 읽고 출처(`meta`)를 붙여 스키마 검증 후 내보낸다. 공용 도구는 `emit/context.ts`.
- `src/steps/*`: 원본 값을 앱 데이터로 바꾸는 함수. `applyOverrides`와 `mergeEventSkills`는 받은 목록을 직접 고친다.
- `src/output.ts`: `generated`에 쓰기(`build`)와 비교(`check`).

## 산출물 (`packages/data/generated`)

| 파일                                                                                  | 원본                                                                                                                                           | 내용                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `limit-break.json`                                                                    | `sources/limit-break.json`(사람이 확인해 적는 표)                                                                                              | 서포트 돌파 0~4 레벨 상한. 빌드가 서포트 563장 최대 레벨과 대조                                                                                                                                                                       |
| `cards.json`, `supports.json`, `characters.json`                                      | catalog + ko + skills + `sources/releases.json` + `sources/fan-goals.json`(`collect fan-goals`: 육성마의 팬 수 목표)                           | 한국어 병합, id 문자열 통일, `dates{krDate,krEstimated,jpDate}`. 서포트 이벤트(인벤)에 나오는 스킬이 `hintSkills`·`eventSkills`에 없으면 `eventSkills`에 합치고 `meta.notes`에 출처를 적는다. 합친 뒤에도 빠지면 `build`·`check` 실패 |
| `skills/index.json` · `details.json` · `conditions.json`                              | skills + skill-details + `sources/skill-evolutions.json` + `sources/skill-groups.json`(`collect skill-groups`: 원본보다 새로운 조건·시간·효과) | 목록·조건 판정용 슬림 인덱스 / 효과·지속시간(지연 로딩) / 조건 키 정의                                                                                                                                                                |
| `inherited-skills.json`                                                               | inherited-skills                                                                                                                               | 계승 스킬과 카드                                                                                                                                                                                                                      |
| `support-performance.json` · `-detail.json`                                           | support-performance                                                                                                                            | 돌파 0~4 레벨 값만 담은 추천용 슬림본(185KB) / 레벨별 전체·고유효과·이벤트 Pt 상세본                                                                                                                                                  |
| `support-skill-bonus.json`                                                            | support-performance의 고유 효과 글 + `sources/support-skill-bonus.json`(`collect support-skill-bonus`: GameTora)                               | 가진 스킬의 수만큼 강해지는 고유 효과. 스킬을 세는 글을 읽지 못하거나 두 출처가 다르면 실패                                                                                                                                           |
| `support-skill-options.json`                                                          | `supports.json` + `events/support/*`                                                                                                           | 함께 얻을 수 있는 이벤트 스킬 묶음이 둘 이상인 서포트(T07 추천 덱 탐색용). `@uma/domain/deck`의 `cardOptions`로 계산. 인벤 이벤트에서 나온 값이라 이벤트를 번들에서 빼면 함께 뺀다                                                    |
| `affinity.json`                                                                       | affinity                                                                                                                                       | 상성 그룹 3,037개                                                                                                                                                                                                                     |
| `factor-catalog.json` · `factor-details.json`                                         | factor-catalog · factor-details                                                                                                                | 인자 분류 사전 / 인자 도감                                                                                                                                                                                                            |
| `competitions.json`                                                                   | `sources/kr-champions-meetings.json` + legacy events                                                                                           | 대회 44개(한국 CM 1~43 + LOH 예상). 금지 스킬·금지 정책                                                                                                                                                                               |
| `courses/index.json`, `courses/{courseKey}.json`                                      | `sources/racetracks.json` + `tracks.json`                                                                                                      | 경기장 17개·코스 138개 형상(GOAL-02)                                                                                                                                                                                                  |
| `races.json`                                                                          | `sources/races.json`(`collect races`: GameTora `races`·`race_instances`·`ko/race-fans`) + `sources/race-aliases.json`(손으로 적는 다른 표기)   | 레이스 331개(한/일 이름·등급·경기장·코스·주로·거리·방향·육성 일정·필요한 팬 수·1착의 팬 수). 없는 코스·경기장/거리 불일치·중복 id·알 수 없는 코드는 실패. pre_nar·영어판 미출시 표시는 `meta.notes`                                   |
| `margins/index.json`, `margins/{courseKey}.json`                                      | `sources/utools-margins/{courseKey}.json`(`collect utools-margins`)                                                                            | 코스·각질별 스킬 마신차(u-tools 효과 페이지가 있는 코스 전부). 건너뛴 코스는 `sources/utools-margins/_status.json`                                                                                                                    |
| `guides/manifest.json`, `guides/{eventId}/*.json`                                     | cm39-guide · leader-guide-6191261                                                                                                              | 공략 본문은 원형 보존(T08에서 일반화)                                                                                                                                                                                                 |
| `scenario-skills.json`                                                                | `sources/scenario-skills.json`(손으로 정리)                                                                                                    | 시나리오가 주는 흰 스킬 → 시나리오 id. 항목마다 근거                                                                                                                                                                                  |
| `kr-jp-offset.json`                                                                   | `sources/releases.json`                                                                                                                        | 한·일 격차 모델                                                                                                                                                                                                                       |
| `events/scenario.json`                                                                | `sources/scenario-events.json`(손으로 정리)                                                                                                    | 시나리오 이벤트(`scenarioId`). 인벤에 없는 것만, 결과를 모르는 선택지는 비움. 인벤 공통에 생기면 빌드가 멈춘다                                                                                                                        |
| `events/chara/{cardId}.json`, `events/support/{supportId}.json`, `events/common.json` | `sources/training-events-kr/` (인벤)                                                                                                           | 육성 이벤트 한국어(T01b). 카탈로그 id 대조 결과 `idCheck`, 출처 표기 `attribution`                                                                                                                                                    |
| `future/income.json`                                                                  | `sources/future/income.json`(시트 변환)                                                                                                        | 미래시 수입원: 랭크 보상표 7개, 반복 규칙(매일·매주·매월), 날짜별 항목, 과금 패키지 5개(`packages`)                                                                                                                                   |
| `future/banners.json`                                                                 | 시트 가챠 정보 + 일본 픽업 공지                                                                                                                | 픽업 일정(시트 이후는 일본 공지 + 격차 모델 예상)                                                                                                                                                                                     |
| `future/events.json`                                                                  | 일본 공지 + 시트 수입원 + 한국 공지(`kr-notices.json`) + 대회 시작일(`competitions.json`, `sources/race-events.json`)                          | 이벤트 미래시(대회 코스, 출처 URL·확인일)                                                                                                                                                                                             |
| `future/opinions.json`                                                                | `sources/future/youtube.json`(손으로 정리)                                                                                                     | 픽업·대회에 붙는 유튜버 의견과 추천 주자(표시 전용)                                                                                                                                                                                   |
| `future/gacha-rules.json`                                                             | `sources/future/gacha-rules.json`                                                                                                              | 가챠 확률·천장·조각 교환·단순 모드 기대값                                                                                                                                                                                             |
| `manifest.json`                                                                       | —                                                                                                                                              | 파일별 크기·SHA-256·항목 수, 전체 `contentHash`                                                                                                                                                                                       |

"events(대회)"는 육성 이벤트(`events/support|chara`)와 이름이 겹쳐 `competitions.json`으로 했다.

## 휴리스틱 계수 다시 맞추기 (GOAL-03)

실측 마신차가 없는 코스는 휴리스틱 평가기가 `packages/domain/src/goal/valuators.ts`의 `HEURISTIC_BY_DISTANCE`(거리 구분별 효과 계수)로 값을 낸다. 수집 자료가 늘면 다음 순서로 다시 맞춘다.

1. `pnpm --filter @uma/build-data collect utools-margins --refresh`(또는 이어받기) → `pnpm build:data`
2. `pnpm --filter @uma/build-data fit-heuristic --out docs/tasks/T06-heuristic-fit.md`
3. 보고서 "계수" 표의 `단거리`·`마일`·`중거리`·`장거리` 줄 값(speed·current·accel·stat·minorStat, 소수 4자리)을 `HEURISTIC_BY_DISTANCE`의 `short`·`mile`·`middle`·`long`에 그대로 옮긴다. "코스 하나 빼고 맞추기" 표에서 구분별 MAE·ρ가 전체 계수보다 나쁘지 않은지 확인한다.
4. `pnpm test`(검토표 샘플·한신 순위 상관 테스트 포함) → 결정 기록(`docs/tasks/T06-goal.md`)에 날짜·코스 수·표본 수를 적는다.

문제가 생기면 `HEURISTIC_PROFILE`을 `'legacy'`로 바꿔 처음 한신 단일 계수(`HEURISTIC_LEGACY`)로 되돌린다(한 줄).

## 한국 서버 날짜 (DOM-08)

- `krDate`: 한국 출시일(`ko.json`, 없으면 GameTora `release_ko`). `jpDate`: GameTora 일본 출시일(없으면 catalog 공개 시각의 JST 날짜).
- 한국 출시 여부 보충: `collect kr-presence`는 인벤 "이벤트 선택지 검색기" 목록(한국 서버)에 실린 code(= 게임 id)를 `sources/kr-presence.json`에 저장한다. 이 목록은 발표만 되고 아직 출시 전인 카드도 미리 싣고, 날짜를 주지 않는다. 그래서 한국 출시일 원본이 빈 항목이 목록에 있어도 `krDate`(확정)는 비워 두고, `krEstimated`에 격차 모델 추정일을 넣는다(확인일로 당기지 않음). 출시 판정은 추정+7일 규칙(`domain/kr-release`)이 맡는다. 해당 id는 `meta.notes`와 빌드 경고에 나열한다. 공식 날짜가 확인되면 `overrides/`에 `krDate`와 출처를 적는다.
- 재발 방지 경고: `build`·`check`는 한국 예상일이 오늘(KST)보다 7일 이상 지났는데 `krDate`가 없는 항목(카드·서포트·대회)을 경고로 나열한다. 실패로 막지는 않는다. 새 카드가 나오면 `collect kr-presence` → `build:data`.
- `krEstimated`: 한국 날짜가 없는 항목만, 빌드 때 격차 모델로 계산. 런타임에서는 `resolveKrDate(dates, model, {userAnchors})`가 사용자 보정을 반영해 다시 계산한다.
- 격차 모델: 카드·서포트 681쌍 → 같은 일본 날짜끼리 중앙값 → 한국 날짜 단조 증가 유지 → 격차가 같은 구간은 끝점만 남김(기준점 15개). 2021년 말 이후 격차는 476일로 일정하며, 마지막 기준점 이후는 최근 1년 기울기(현재 1.0)로 외삽한다.
- 대회: GameTora 한국 일정 중 스냅숏 수집일(2026-10-26) 이후 시작은 `estimated`, legacy events.json의 공식 확인분(cm39)이 우선.
- 한국판 수치 조정은 `overrides/*.json`(`KrOverridesFile`)에 `{target,id,set:{"점.경로":값},reason}`으로 넣는다. 없는 경로·대상은 빌드 오류.

## 출처·라이선스·갱신

| 데이터                                                  | 출처                                                                | 비고                                                                                                                                                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 카드·서포트·스킬 원본, 서포트 효과표, 마신차            | ウマ娘.攻略.tools (`xn--gck1f423k.xn--1bvt37a.tools`)               | 일본 DB. 비공식 팬 사이트 — 재배포 허락 없음, 앱 내부 계산용 요약 데이터만 사용                                                                                                                                                   |
| 한국어 명칭·출시일, 스킬·인자, 상성, 코스, 한국 CM 일정 | GameTora (`gametora.com/ko/umamusume`)                              | 비공식 팬 사이트. 동일                                                                                                                                                                                                            |
| 금지 스킬                                               | 카카오게임즈 공식 안내                                              |                                                                                                                                                                                                                                   |
| 공략                                                    | 디시 우마무스메 갤러리 글                                           | 글 번호·URL을 출처로 보존                                                                                                                                                                                                         |
| 육성 이벤트(한국어 이벤트명·선택지·보상)                | 인벤 이벤트 선택지 검색기 (`uma.inven.co.kr/dataninfo/deckbuilder`) | 인벤이 정리한 자료. 공개 설치 파일에 포함(총괄 결정 2026-12-10), 확인일·출처 보존, 앱 안 출처 표기(`attribution.text`) 필수. 인벤이 삭제를 요청하면 번들에서 빼고 실행 시 받는 방식으로 바꾼다(읽는 곳은 `trainingEvents()` 하나) |

- 원본 게임 데이터·이미지의 권리는 Cygames에 있다. 팬 도구 용도로만 쓰고 이미지·데이터를 따로 배포하지 않는다.
- 갱신 순서: 압축본 갱신(또는 `collect`로 초안) → `snapshot`, `collect releases` → `build:data` → `assets`·`vision`(카드 추가 시) → 테스트 → 커밋.
- 기본 개발 환경에서는 GameTora·攻略.tools 호스트가 네트워크 정책으로 막혀 있을 수 있다. `collect`는 허용된 환경에서 실행한다(uma 환경은 攻略.tools 허용).

## 이미지 (`packages/assets`)

| 종류              | 장수 | 원본 PNG    | WebP(원본 크기) | 비율  | 썸네일 sm(가로 96) | 썸네일 md(가로 224) |
| ----------------- | ---- | ----------- | --------------- | ----- | ------------------ | ------------------- |
| 육성 카드 512×512 | 271  | 46.2MB      | 10.4MB          | 22.5% | 1.25MB             | 3.86MB              |
| 서포트 384×512    | 563  | 173.5MB     | 27.8MB          | 16.0% | 3.16MB             | 11.80MB             |
| **합계**          | 834  | **219.7MB** | **38.2MB**      | 17.4% | **4.41MB**         | **15.66MB**         |

썸네일은 05 문서 5.3의 크기 단계 32/48/72/112를 2배 해상도로 덮는다: `sm` → 32·48, `md` → 72·112(`assetUrl(kind, id, size)`가 고른다).

설정: WebP q82(알파 q90, effort 6), 썸네일 q78 lanczos3(비율 고정), `sharp 0.34.4 / libvips 8.17.2 / libwebp 1.6.0`(같은 버전이면 같은 바이트). 원본 PNG는 압축본에 보관한다.

## ORB 템플릿 (`packages/assets/vision`)

- 원본 PNG → RGBA2GRAY → 긴 변 400px INTER_LINEAR → ORB(650점, edgeThreshold 15, fastThreshold 10). 카드 271 + SSR 316.
- SR·R(`orb-low-supports`, 247장, 카드마다 400점, 3.95MB)은 육성 시작 화면에서만 쓴다. 저장소의 WebP로 만들어 원본이 필요 없다: `pnpm --filter @uma/build-data vision:low`. 카드를 더하면 함께 돌린다(D353).
- 엔진은 `@techstark/opencv-js 5.0.0-release.1` — 현행 `vendor/opencv.js`와 **같은 파일**이라 런타임(T03)과 특징점이 일치한다. 현행 템플릿(Python OpenCV)과 비교하면 특징점 98~99%가 같은 위치.
- 형식: `.bin`(템플릿마다 Float32 x,y × count, 그다음 32바이트 기술자 × count) + `.json` 메타(`OrbTemplateIndex`). 크기 15.3MB(현행 JSON+base64 21.9MB). 파서: `@uma/assets`의 `parseOrbTemplates`.

## vendor (참고)

`dist/vendor`(26MB)는 저장소에 넣지 않았다. 모두 npm·공개 저장소에서 같은 파일을 받을 수 있다(T03에서 패키지 의존성으로 처리 권장).

- `opencv.js` = `@techstark/opencv-js@5.0.0-release.1` `dist/opencv.js`(바이트 동일 확인)
- tesseract: `tesseract.js@6.0.1`, `tesseract.js-core@6.0.0`, 언어 모델 `tessdata_fast`(kor, eng) — 출처·SHA-256은 압축본 `vendor/factor-ocr/manifest.json`

## 미래시 (T14)

- 시트 변환(`src/future/sheet.ts`): 수입원 시트마다 계산기에 더하는 열이 달라(예: GⅠ 미션은 쥬얼만) 그 표(`DATED_SHEETS`)를 그대로 옮긴다. 팀레(매주)·서클(매월)·월초 상점(매월)은 행 간격을 검사해 반복 규칙으로, 데일리 쥬얼팩은 30일 주기 규칙으로 바꾼다. 챔미·말오스 보상은 수식의 vlookup 범위로 표(구·신)를 고른다.
- 일본 공지(`src/future/news.ts`): 공식 사이트가 쓰는 공지 API(`/api/ajax/pr_info_index`·`pr_info_detail`)의 JSON을 쓴다. 공지의 `from/to`는 게시 기간이라 이벤트 기간은 본문에서 읽는다. 반년 대전 레이스 일정 공지(「12月～5月対戦レースイベント」)는 대회 여러 개로 나눈다. 카드 이름은 `[칭호]이름`이 도감과 맞을 때만 한국어로 바꾸고, 못 바꾸면 원문을 남긴다.
- 픽업 대상(`src/future/banner-map.ts`): 시트 픽업 약칭("스틸인러브+쓰굴비")을 출시일 창(시작일 ±2일)·능력 접두어·자모 이름 비교로 도감 id에 맞춘다. 틀리거나 못 찾은 것은 `sources/future/banner-targets.json`(근거 칸, id null = 대상 아님)에 적는다. 매핑률·미매핑 목록은 빌드 경고와 `future/banners.json` meta.notes.
- 공식 사이트는 게임 공지를 약 4개월(2026-08 중순 이후)만 남겨 둔다. 그보다 오래된 일정은 시트 수입원이 채운다.
- 한국 공지(`src/future/kr-notices.ts`): 손으로 적는 `sources/future/kr-notices.json`(공지 URL·게시일·근거 요지)으로 수입원·픽업의 한국 날짜를 확정하고 주년 캠페인 같은 한국 일정을 더한다. 공지에 없는 값은 시트 그대로. 없는 id를 가리키면 빌드 실패.
- 유튜브 영상(`src/future/youtube.ts`): 손으로 적는 `sources/future/youtube.json`에서 대회 코스와 유튜버 의견(`future/opinions.json`)을 만든다. 대회는 회차(`cm44`, `loh13`)로 가리킨다. 코스는 비어 있는 대회만 채우고 목표의 대회 목록(`competitions.json`)이 우선이다. 날짜는 바꾸지 않는다. 없는 대회·픽업·코스·카드를 가리키면 빌드 실패.
- 대조 테스트: `test/future-parity.test.ts`(시트 계산기 탭 32개 픽업·기간 합계), `test/future-kr-notices.test.ts`(한국 공지 반영), `test/future-news.test.ts`(실제 공지 표본), `test/future-banner-map.test.ts`(약칭 매핑).

## 육성 이벤트 한국어 수집 (인벤, T01b)

```bash
# 프록시 환경이면 NODE_USE_ENV_PROXY=1 (Node 22 fetch가 HTTPS_PROXY를 쓰게)
NODE_USE_ENV_PROXY=1 pnpm --filter @uma/build-data collect -- training-events --source inven                # 새 주인만 받아 더함
NODE_USE_ENV_PROXY=1 pnpm --filter @uma/build-data collect -- choiceless-events --owners 30270,20090         # 새 서포트의 선택지 없는 이벤트(GameTora)
NODE_USE_ENV_PROXY=1 pnpm --filter @uma/build-data collect -- training-events --source inven --refresh-all  # 있던 주인이 바뀐 것까지 보고(고치지 않음)
pnpm --filter @uma/build-data collect -- training-events --source inven --offline   # 네트워크 없이 캐시로 재생성
pnpm build:data                                                                       # sources → generated/events/**
```

- 받는 것: 목록 페이지 `li[data-code]`(육성마·서포트) → `detail.ajax.php`(카드별 이벤트) → `search.ajax.php`(공통 이벤트, `type=common`만). 검색어는 자주 쓰는 음절 묶음 + 여러 캐릭터 상세에 같은 이름으로 나오는 이벤트명.
- 수집 매너: 요청 간 1.1초 이상, 동시 1개, 캐시 우선, 일반 User-Agent, 쿠키·개인정보 없음. 원본 캐시 `tools/build-data/cache/inven/`는 커밋하지 않는다(gitignore).
- 정규화(`src/collect/inven/`): 보상 줄 파서(`reward-parser.ts`, 순수 함수) → 스탯·체력·최대 체력·컨디션·스킬 Pt·힌트(`data-uma-skill-code`)·스킬 획득·컨디션 상태·우정도. "성공 시 :", "G1 :", "또는", "정열 존 상태일 때" 같은 줄은 결과 분기(`outcomes[].when`; 읽는 규칙은 T01 결정 기록), 해석 못 한 줄은 `raw`. 서포트 이벤트명 ①②… → `step`. 육성마 상세에 섞인 공통 이벤트는 `events/common.json`으로 빼고 `commonEventIds`로 가리킨다.
- 일본어 연결·보정: legacy 서포트 이벤트(일본어)와 보상 토큰 유사도 → 연속 이벤트 단계 → 소거 순으로 1:1 연결해 `jpRef`. 인벤에 빠진 힌트는 연결된 일본어 이벤트에서 채운다(`fix: "jp"`). build는 스킬 보상 이름을 카탈로그 이름으로 통일한다.
- 리포트: `sources/training-events-kr/REPORT.md`(수집 건수·누락, 파싱 성공률·미해석 문구, 카드·서포트·스킬 id 대조, jpRef 연결률).
