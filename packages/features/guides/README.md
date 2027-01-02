# @uma/feature-guides — 공략 모음(GDE, T08)

대회별 공략을 데이터 파일로 보여 주고, 공략을 고르면 목표와 덱 설계로 보낸다.
메뉴에는 없다. 목표 화면의 **[공략에서 시작]**, 명령 팔레트(주자·스킬 이름 검색), 주소 `#/guides/{eventId}`로 연다.

| 밝게                                | 어둡게                             |
| ----------------------------------- | ---------------------------------- |
| ![](docs/t30-after-comp-light.png)  | ![](docs/t30-after-comp-dark.png)  |
| ![](docs/t30-after-still-light.png) | ![](docs/t30-after-still-dark.png) |

목표 값(v3) 표시 — 입력 예시 파일로 찍은 캡처. cm39 실제 값은 `tools/build-data/sources/guides/cm39/campaign.json`(디시 일섭 공략 기준):

| 밝게                        | 어둡게                     |
| --------------------------- | -------------------------- |
| ![](docs/targets-light.png) | ![](docs/targets-dark.png) |

## 동작

- **목록(GDE-01)**: 공략이 있는 대회만 고를 수 있고, 기본은 끝나지 않은 가장 가까운 대회(없으면 가장 최근). 검색(이름·각질·그룹 메모·필수/추천 스킬·편성 이름, 초성 가능)과 각질 필터. 각질 선택지는 데이터에 있는 각질로 만든다(현행 "대도주" 옵션 누락 버그 수정).
- 주자 공략은 이미지 카드(이름 + 의상명, 미보유면 `미보유` 배지)로, **주자 한정 없는 각질 공략**(예: "선행 공통", 그룹에 주자가 없을 때)은 그 아래 행으로 보인다. 이름 아래에 공략 이름(같은 이름이 둘일 때)과 편성 수, 오른쪽에 필수 스킬 수를 있는 것만 적는다. 참고 자료 링크는 맨 아래 한 줄에 접는다.
- 머리의 [‹ 목표]로 목표 화면에 돌아간다(공략은 메뉴에 없고 목표의 [공략에서 시작]으로 들어온다).
- **상세(GDE-02)**: 목표 값(스탯·온존 컷·종반 가속, 공략에 있을 때만) → 그룹 메모 → 주자 조건 → 스킬 우선순위·필수·추천 → 편성(서포트 6장, 보유 표시, 대여 칸) → 접은 줄(조건부 후보·계승기·메모) → 원문 링크.
- **[이 공략으로 정하기](GDE-03)**: `goal.setActive({ race: { kind: 'competition', competitionId: eventId }, pace, name, required })`. 같은 대회·각질 목표가 있으면 그것으로 전환하고 필수 스킬을 더한다(T06 계약).
- **[덱 짜기]**: 목표를 맞춘 뒤 `deck.designFor({ cardId, targetSkills })`. 노릴 스킬 = 필수 → 고른 편성의 목표 스킬 → 추천(id 있는 것만). 주자 한정 없는 공략은 현재 목표의 주자를 쓰고, 그것도 없으면 버튼을 끈다. `deck.designFor` 처리기(T07)가 없으면 버튼을 숨긴다.
- 다른 기능과는 intent와 `@uma/feature-collection/selectors`(보유)·`@uma/feature-goal/selectors`(현재 목표)로만 연결한다.

## 공개 selector (`@uma/feature-guides/selectors`)

다른 기능(목표·덱·인자 점수·스킬 구입)은 공략 값을 이것으로만 읽는다.

```ts
import { activeGuideTargets, guideTargetsFor } from '@uma/feature-guides/selectors';

const t = activeGuideTargets.value; // 현재 목표에 맞는 공략 값, 없으면 null
// t = {
//   guideKey, itemId,                 // 값을 꺼낸 공략 칸(근거 표시용)
//   stats: { speed, stamina, power, guts, wit },  // 각 number | null
//   staminaCut: number | null,       // 온존 컷(스태미나 기준)
//   accelMin: number | null,         // 종반 가속 최소 개수
//   prioritizedSkillIds: string[],   // 앞이 가장 높음
//   prioritySource: 'guide' | 'lists',
//   pendingCategories: ('early-accel' | 'heal')[], // 프로필이 없어 못 펼친 분류 참조
// }
guideTargetsFor(guides, goal, { profile }); // 같은 계산의 순수 함수(goal은 target·pace·runnerCardId, profile = 목표 프로필, 선택)
// 순수 계산은 @uma/domain/guides에 있다. 목표 기능(T06)은 순환 import를 피해 그쪽과 client.guides()를 직접 쓴다
```

- 대회 목표만 대상이고 공략의 대회·각질이 목표와 같아야 한다. 고르는 순서: 목표 주자의 공략 → 주자 한정 없는 각질 공략 → 같은 각질의 다른 주자 공략(그룹 값만). 그 안에서 목표 값을 정한 칸을 먼저 쓴다.
- 값이 null이면 공략이 정하지 않은 것이다. 이때는 각 기능의 기존 계산(목표 프로필의 회복량·균형 규칙 등)을 그대로 쓴다.
- `prioritySource: 'lists'`면 공략에 우선순위가 없어 필수 → 추천 → 조건부 순서로 만든 값이다.
- 목표를 바꾼 직후·목표 계산 중·공략을 처음 읽는 동안은 null이다.

시나리오 기믹(GDE-04): `scenarioGimmicks`(기본 데이터 + **사용자 편집을 합친** `MergedGimmick[]`, 처음 읽는 동안 null), 순수 함수 `gimmicksFor(items, scenarioId)`(시점 순), `activeGimmicks(items, { scenarioId, turn, screen })`(지금 해당 기믹, 시나리오를 모르면 빈 목록), `turnLabel`·`timingLabel`·`isGimmickStale`·`isCheckedBeforeKrRelease`, 합치기 `mergeGimmicks`. 육성 도우미(T15)는 `activeGimmicks(scenarioGimmicks.value ?? [], …)`로 쓴다 — 고친 추천 선택(보이는 것만, 순서대로)·이유·메모가 들어 있고, 사용자가 추가한 기믹은 `origin: 'user'`(source·checkedAt null)다.

## 직접 작성한 공략

| 파일                                                 | 내용                                                                                                                                                                                                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/build-data/sources/guides/cm39/campaign.json` | cm39 주자별 공략(legacy 변환본을 덮음). 대도주·도주·선행·선입·추입 목표 스탯·온존 컷·스킬 우선순위 — 출처: 디시 우마무스메 갤러리 "26.11 클챔 일섭 공략" 시리즈(6084766~6084776, **일본 서버 기준**)                                                             |
| `tools/build-data/sources/guides/cm40/youtube.json`  | cm40 도주·선행·선입·추입 공략 — 출처: 유튜브 샤르 4편·나기 1편(T22가 AI로 읽어 정리, 사람이 대조하지 않음)                                                                                                                                                       |
| `tools/build-data/sources/scenario-gimmicks.json`    | 시나리오 기믹 기본값(GDE-04, 턴 기준 37개): 개선문 7·그랜드 라이브 5·그랜드 마스터즈 2(인벤 공략), 무인도 11·메카 4·대풍식제 4·트윙클 레전드 1·온천 3(GameTora 시나리오 문서, 무인도 7개는 나기 유튜브). 항목마다 원문 링크. JP 이벤트명은 한국명 확인 필요 표시 |

## 새 공략 등록하기 (JSON 추가만으로)

1. `tools/build-data/sources/guides/{eventId}/{slug}.json`을 만든다.
   - `eventId`는 `packages/data/generated/competitions.json`의 대회 id(예: `cm40`). 없으면 빌드가 멈춘다.
   - `slug`는 소문자·숫자·하이픈. 파일 경로가 공략 키(`{eventId}/{slug}`)가 된다.
2. `pnpm build:data`를 돌린다. 공략 파일 검사 → `packages/data/generated/guides/{eventId}/{slug}.json` 생성 → 매니페스트(`guides/manifest.json`)를 다시 만든다. 코드는 고치지 않는다.
3. `pnpm test`(빌드 결과가 커밋본과 같은지 확인)를 돌리고 생성 파일과 함께 커밋한다.

빌드가 검사하는 것: 형식(`@uma/schema/data`의 `GuideFile`, schemaVersion 3 — 2도 읽힘), 키 = 파일 경로, 대회·육성 카드·서포트·스킬 id(우선순위 포함)가 데이터에 있는지, 목표 값 범위(스탯·온존 컷 0~2000, 가속 0~10), 주자가 가리키는 그룹, 편성 6장·중복 없음·대여 카드가 편성 안에 있는지. 같은 키의 legacy 변환 공략(`cm39/campaign`, `cm39/revision-6191261`)보다 직접 작성한 파일이 이긴다.

### 형식

```jsonc
{
  "schemaVersion": 3,
  "key": "cm40/campaign", // = 파일 경로
  "eventId": "cm40",
  "kind": "campaign", // campaign = 주자별 공략, revision = 특정 글의 편성 선택안
  "title": "주자별 공략",
  "publishedAt": null, // 원문 게시 시각(ISO 8601) 또는 null
  "checkedAt": "2026-12-10", // 내용을 확인한 날(KST)
  "sourceServer": "jp", // 선택: 참고한 글의 기준 서버 "jp" | "kr". 모르면 뺀다(화면에 적지 않음)
  "links": [{ "label": "선행 공략", "url": "https://…" }], // 화면 아래 "참고 자료"
  "scenario": null, // 또는 { "id", "name", "status", "source" } — source가 있으면 "{name} 도움말" 링크
  "groups": [
    {
      "id": "leader", // 그룹 id(주자가 가리킴)
      "pace": "2", // 'escape'(대도주) | '1' 도주 | '2' 선행 | '3' 선입 | '4' 추입
      "note": "그룹 메모(한두 줄)",
      "source": "https://…", // 원문
      "required": [{ "id": "201591", "name": "우마무스메 애호가" }], // 목표의 필수가 된다
      "recommended": [{ "id": "200362", "name": "직선 달인" }],
      "conditional": [],
      "parentSkills": [{ "id": "910681", "name": "훌륭한 진수성찬!" }], // 계승기
      "presets": [], // 주자를 가리지 않는 편성(아래 형식)
      // ↓ 목표 값(v3, 모두 선택 — 모르면 빼거나 null)
      "stats": { "speed": 1200, "stamina": 800, "power": 1000, "guts": 600, "wit": 1000 },
      "staminaCut": 850, // 온존 컷: 지구력 온존을 피하는 스태미나 기준
      "accelMin": 2, // 종반 가속 스킬 최소 개수
      "priority": [
        // 스킬 우선순위(앞이 가장 높음). 비우면 required → recommended → conditional 순서
        { "id": "201591", "name": "우마무스메 애호가" },
        { "id": "200362", "name": "직선 달인" },
      ],
    },
  ],
  "runners": [
    {
      "cardId": "113301", // 육성 카드 id(6자리)
      "name": "크로노 제네시스", // 원문 표기(카드 데이터에 없을 때 대신 보임)
      "group": "leader",
      "condition": "주자 조건", // 또는 null
      "conditionSource": null,
      "presets": [
        {
          "id": "guide",
          "label": "공략 기반 기본 편성",
          "purpose": "main", // main = 본육성 덱, factor = 인자작 덱
          "cards": ["30242", "30209", "30256", "30234", "30233", "30257"], // 서포트 6장(슬롯 순서)
          "rental": null, // 대여 칸 카드 id(cards 안) 또는 null
          "targets": [], // 이 편성으로 노리는 스킬
          "note": null,
          "source": null,
        },
      ],
      // 주자 값이 그룹 값을 덮는다: 스탯은 항목별, priority는 비어 있지 않으면 통째로
      "stats": { "stamina": 900 },
      "accelMin": 3,
    },
  ],
  "inherited": [], // 선택: [{ id, name, cards }] 계승기와 그 스킬을 가진 카드
  "factorSupports": [], // 선택: 인자작 서포트 후보 id
  "notes": [], // 선택: 공략 전체 메모
}
```

- 스킬 `id`를 모르면 `null`로 둔다. 화면에는 ⓘ 표시와 함께 이름만 보이고 목표·덱에는 넣지 않는다.
- 주자가 없는 그룹은 "{각질} 공통" 행으로 보인다(편성은 `groups[].presets`).

### 목표 값 입력 요령(v3)

| 필드         | 형식                                                             | 공략글에서 옮길 값                                                           |
| ------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `stats`      | `{ speed, stamina, power, guts, wit }`, 각 0~2000 정수 또는 null | "필요 스탯", "목표 스탯". 모르는 항목은 빼면 null                            |
| `staminaCut` | 0~2000 정수 또는 null                                            | "온존 컷", "지구력 컷". 이보다 스태미나가 낮으면 회복 스킬이 필요하다는 기준 |
| `accelMin`   | 0~10 정수 또는 null                                              | "가속 n개 이상"                                                              |
| `priority`   | 스킬 참조 배열(순서 = 우선순위)                                  | "스킬 우선순위", "먼저 살 스킬". 계승기·고유도 넣을 수 있다                  |

- 온존 컷 근거(커뮤니티 정리, 미검증): 개선문 시나리오 이후 레이스 규칙에서 진행 45.8~62.5% 구간에 남은 체력이 풀 스퍼트 필요량의 약 1.03~1.04배 미만이면 목표 속도를 낮춘다(2초 지속, 4초 쿨). 참고: https://m.dcinside.com/board/umamusu/4014884
- 같은 각질 주자 모두에 해당하면 그룹에, 특정 주자만이면 그 주자에 적는다.
- 특정 스킬이 아닌 묶음("초반 가속", "힐 스킬")은 분류 참조로 쓴다: `{ "id": null, "name": "초반 가속", "category": "early-accel" }`, `{ "id": null, "name": "힐 스킬", "category": "heal" }`. 우선순위에서 목표 프로필의 스킬 분류로 펼쳐진다(분류마다 적합한 상위 3개, 프로필 순서). 초반 가속 = 가속 스킬 중 발동 구간이 초반(0~1/6)과 겹치는 것, 힐 = 회복 스킬. 필수에 넣어도 목표 필수에는 들어가지 않는다.
- 스킬 id는 `packages/data/generated/skills/index.json`이나 앱의 스킬 도감에서 찾는다. 이름만 알면 `"id": null`로 둔다(표시만 되고 우선순위 id 목록에서는 빠짐).
- schemaVersion 2 파일은 그대로 읽힌다(목표 값이 비어 있는 v3로 바뀜). 새 파일은 3으로 쓴다.

### 스킬 이유와 근거 (GDE-05)

- 공략 파일에 이유를 적지 않는다. 앱이 공략 순위와 목표 프로필 계산(분류, 발동 구간, 회복 시점, 주자의 고유·진화에 필요한지)으로 40자까지 만든다(`@uma/domain/guides`의 `skillReason`). 근거가 없으면 비운다.
- 계산은 지금 목표가 아니라 **보고 있는 공략**의 대회 코스·각질·주자로 한다(`guideProfile`). 못 읽으면 공략 순위만 말한다.
- 근거 줄의 글 수는 `links`, 그룹 `source`, 주자 `conditionSource`, 편성 `source`의 서로 다른 주소 수다.
- 앱의 판정과 어긋나는 스킬(대회 금지, 대회 조건과 안 맞음, 이 코스에 발동 구간 없음)은 배지로 알리기만 한다.

## 시나리오 기믹 공략 (GDE-04)

시나리오 고유 기믹(무인도의 시설, 대풍식제의 요리, 메카의 튜닝 등)의 추천 선택을 데이터로 둔다. 문단 설명은 쓰지 않는다.
공략 화면 "시나리오" 탭에서 시점 순으로 보이고, 육성 도우미(TRN-08, T15)는 기믹 시점에만 카드 하나로 띄운다.

주소: `#/guides/scenario`(기본: 기믹이 있는 가장 최근 시나리오) · `#/guides/scenario/{시나리오 id}`. 한국 서버에 나온 시나리오만 고를 수 있다(DOM-08, 설정 '미출시 포함'을 따름). 기믹이 없는 시나리오는 "(공략 없음)"으로 보인다.

| 밝게                                 | 어둡게                              |
| ------------------------------------ | ----------------------------------- |
| ![](docs/scenario-empty-light.png)   | ![](docs/scenario-empty-dark.png)   |
| ![](docs/scenario-example-light.png) | ![](docs/scenario-example-dark.png) |

(아래 줄은 캡처용 입력 예시 — 실제 공략 아님. 확인 날짜가 오래된 항목에 "확인 필요"가 붙는다.)

### 사용자 편집

기믹마다 [고치기](⚙)로 공략의 방향을 직접 고친다: 추천 선택의 순서 바꾸기(▲▼)·교체(글자 고치기)·추가·숨김·빼기, 그 턴에 할 행동(추천과 대안), 이유 한 줄, 내 메모. [기믹 추가]로 견본 데이터가 없는 시나리오에도 직접 기믹(턴 범위)을 적을 수 있다.

- 저장: store `guides.gimmickEdits`(v1, 기기 저장, 백업 "공략 기믹 편집"에 포함). 기본 기믹은 키 `{시나리오}/{기믹}`로 편집을 두고, 사용자 기믹은 `added`에 둔다.
- [기본값으로]: 그 기믹의 편집을 지운다. 사용자 기믹은 [삭제].
- 데이터가 갱신돼도 고친 기믹은 덮어쓰지 않는다. 고칠 때의 기본값(`base`)과 지금 기본값이 다르면 "기본 공략이 바뀌었어요"를 붙이고, 편집 화면에 지금 기본 추천을 보여 준다.
- 표시: 고친 기믹 "내가 고침", 사용자 기믹 "내 기믹". 숨긴 추천 선택은 목록·육성 도우미에 나오지 않는다.

| 밝게                               | 어둡게                            |
| ---------------------------------- | --------------------------------- |
| ![](docs/t30-after-edit-light.png) | ![](docs/t30-after-edit-dark.png) |
| ![](docs/t30-after-scen-light.png) | ![](docs/t30-after-scen-dark.png) |

원문과 확인한 날은 목록 맨 아래 `출처` 한 줄에 접는다.

### 등록하기

`tools/build-data/sources/scenario-gimmicks.json`에 항목을 넣고 `pnpm build:data`를 돌린다(생성: `guides/scenario-gimmicks.json`).

```jsonc
{
  "items": [
    {
      "id": "facility-first", // 시나리오 안에서 고유한 슬러그
      "scenarioId": "mujinto", // TRN-01 시나리오 목록(scenarios.json)의 id
      "name": "첫 시설 선택", // 기믹 이름(게임 표기, 40자 이내)
      "timing": { "kind": "turns", "from": 13, "to": 13 }, // 육성 턴 번호 범위(포함)
      // 또는 화면으로 나오는 기믹: { "kind": "screen", "screen": "mujinto-facility" }
      "choices": ["트레이닝 시설", "휴식 시설"], // 추천 선택 1~4개, 하나에 60자 이내(앞이 우선)
      // 무인도 건설 계획(plan-n)만: 앞에 "스피드 2·파워 2 덱: "이나 "스태미나 카드 없는 덱: "을 적으면 그 덱에는 이것만 보인다(장수까지 맞는 쪽이 먼저)
      // "33551(선바다): "으로 적은 편성은 스피드가 꼭 2장인 덱에 원래 추천과 함께 보인다
      // 선택: 그 턴에 할 행동 1~2개(앞이 추천, 뒤가 대안). 턴 기믹만. 원문이 분명히 말할 때만 적고 모호하면 뺀다
      // kind: "training"(stat: "speed"|"stamina"|"power"|"guts"|"wit" 선택) | "rest" | "outing" | "race"
      "actions": [{ "kind": "training", "stat": "speed" }],
      // 선택: 마감이 있는 조건이면 true. timing.to가 마감 턴이고, 육성 도우미가 from부터 이름과 마감만 한 줄로 알린다
      // "deadline": true,
      "reason": "초반 스피드 훈련 효율이 가장 높다", // 이유 한 줄(40자 이내, ⓘ 툴팁)
      "source": "https://…", // 요약한 원문 링크
      "checkedAt": "2026-12-12", // 확인한 날(KST)
    },
  ],
}
```

- **턴 번호**: 1~72 = 주니어·클래식·시니어 × 12개월 × 전반·후반((년−1)·24 + (월−1)·2 + 반 + 1, 전반 0·후반 1), 73~ = 파이널즈. 예: 클래식 7월 전반 = 37. HUD의 "남은 턴"은 다음 목표까지라 쓰지 않는다.
- **화면 기믹**: `screen` 이름은 화면 인식(T15)과 맞춘다. 인식이 없는 동안은 공략 화면에서만 보인다.
- **원문 문장을 옮기지 않는다.** 항목으로 요약하고 `source`를 단다. 시점이 확실하지 않은 기믹은 넣지 않는다.
- **확인 필요**: `checkedAt`이 120일보다 오래됐거나(`GIMMICK_STALE_DAYS`) 그 뒤 한국 서버 패치가 있으면 화면에 "확인 필요"가 붙는다. 다시 확인하면 날짜를 고친다.
- 출시되지 않은 시나리오(DOM-08)의 기믹은 화면에 보이지 않는다. 설정 '미출시 포함'을 켜면 고를 수 있지만 기본 선택은 나온 시나리오다.
- **일본 서버 기준**: `checkedAt`이 한국 출시일(없으면 예상일)보다 앞서면 확인 날짜 옆에 "일본 서버 기준"이 붙는다(`isCheckedBeforeKrRelease`). 출시 뒤 한국 서버에서 다시 확인하고 `checkedAt`을 고치면 사라진다.

## 파일

| 파일                 | 내용                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| `model.ts`           | 순수 함수(공략 → 칸·목표 값은 `@uma/domain/guides`): 각질 선택지, 검색·필터, intent payload, 대회 선택 |
| `actions.ts`         | intent 보내기(`goal.setActive`, `deck.designFor`)                                                      |
| `selectors.ts`       | 공개: `activeGuideTargets`, `guideTargetsFor`                                                          |
| `data.ts`            | `client.guides()`·대회·카탈로그 로딩                                                                   |
| `GuidesPage.tsx`     | 목록 화면                                                                                              |
| `SkillList.tsx`      | 스킬 목록(이유 한 줄, 어긋남 배지, 앞 5개만 펼침)                                                      |
| `CheckedAt.tsx`      | 확인한 날(줄이 바뀌어도 날짜는 갈라지지 않는다)                                                        |
| `GuideDrawer.tsx`    | 상세 패널                                                                                              |
| `ScenarioTab.tsx`    | 시나리오 기믹 화면(GDE-04)                                                                             |
| `GimmickEditor.tsx`  | 기믹 편집 패널                                                                                         |
| `gimmick-draft.ts`   | 순수 함수: 기믹 편집의 시작값, 순서 바꾸기, 저장할 값                                                  |
| `gimmick-actions.ts` | 기믹 편집 저장소 쓰기                                                                                  |
