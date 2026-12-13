# T08 공략 모음

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰(GDE-04 기본 데이터) | T06 | GDE-01~04 | `feat/t08-guides` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T08-guides.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t08-guides로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

대회별 공략을 데이터 파일로 분리하고, 공략을 고르면 목표·주자·필수 스킬이 채워지게 한다.

## 범위

- 공략 데이터 스키마(`guides/{eventId}/*.json` + 매니페스트), 현행 cm39·leader-guide 변환
- `features/guides`: 대회별 공략 목록·상세, 주자 선택 → `goal.setActive` + 필수 스킬 지정, 덱으로 보내기(`deck.designFor`)

## 만들 위치

`packages/features/guides`, `packages/data`(공략 로더)

## 참고 자료

`docs/analysis/B-lineage-planner.md`(공략 부분), `legacy/dist/guides.js`, `leader-guide.js`, `campaign*.js`

## 계약

- 사용: `goal.setActive`, `deck.designFor`

## 완료 기준

1. 현행 두 공략이 데이터로 표시되고 각질 필터 정상(현행 대도주 필터 버그 수정)
2. 새 공략을 JSON 추가만으로 등록 가능(문서화)

## 범위 밖

- 공략 내용 작성

## 완료 확인

1. ✅ 현행 두 공략(cm39 주자별 공략, 선행 개정 공략 6191261)이 데이터(`guides/cm39/*.json`, GuideFile v2)로 표시된다. 각질 선택지를 데이터에 있는 각질로 만들어 "대도주"가 생긴다(`model.test.ts`: `['all','escape','2']`, 대도주 필터 = 스즈카·터보).
2. ✅ `tools/build-data/sources/guides/{eventId}/{slug}.json`을 넣고 `pnpm build:data`만 돌리면 등록된다. 작성법·검사 항목은 `packages/features/guides/README.md`.

## 열린 질문

- 없음

## 결정 기록

- **계약 변경: `GuideFile` schemaVersion 1 → 2.** 본문(`body: unknown`)을 일반화한 형식(groups·runners·presets·links·scenario)으로 바꿨다. 매니페스트(`GuidesManifest`)는 그대로. 다른 소비자는 없었다(T07은 공략 데이터를 쓰지 않음).
- legacy 공략 2종은 빌드 때 변환한다(`tools/build-data/src/steps/guides.ts`). 다른 데이터처럼 legacy 산출물이 입력이다. 같은 키의 직접 작성 파일이 있으면 그쪽이 이긴다. 매니페스트는 키 순서로 자동 생성.
- 각질은 GoalPace 값(`escape`·`1`~`4`)을 쓴다. legacy `pace: 'leader'` + `style: '2'` → `'2'`.
- 개정 공략의 성능표·획득 경로(`routes`·`obtained`·`outside`)·이전 판 비교·카드 성능 사본은 옮기지 않았다(데이터에서 다시 계산 가능, analysis C 3.4·5장). 편성 목표 스킬(`targets`)·대여 칸·메모는 옮겼다.
- 현행 화면이 코드에 박아 둔 출처 이름표('인자작 공략'·'대도주 공략'·'선행 공략')는 공략 데이터의 `links[].label`로 옮겼다.
- 계승기 이름(`parentSkills`)은 공략의 계승기 목록(`inherited`)에서 id를 찾아 붙였다. 스킬 id를 못 맞춘 이름은 `id: null`로 두고 표시만 한다(목표·덱에서 뺌).
- 주자 한정이 없는 공략(개정 공략)은 "{각질} 공통" 칸으로 보인다. [덱 설계]는 현재 목표의 주자(`activeGoalProfile.goal.runnerCardId`)를 쓰고, 없으면 끈다.
- [덱 설계]는 먼저 `goal.setActive`로 목표를 맞춘 뒤 `deck.designFor`를 보낸다(덱이 현재 목표 프로필을 읽으므로). `targetSkills` = 필수 → 고른 편성의 목표 스킬 → 추천 순서(중복 없음). `deck.designFor` 처리기가 없으면(T07 전) 버튼을 숨긴다(`intents.has`).
- 현행 GDE-03의 "덱이 비어 있으면 첫 본육성 프리셋 적용·미보유 카드 대여 칸 처리"는 덱 화면(T07) 쪽 일이라 여기서는 편성을 보여 주기만 한다(보유 표시·대여 칸 표시).
- 메뉴에는 넣지 않았다(docs/05 3장: 목표의 "공략에서 시작"으로 통합). 목표 화면 머리에 [공략에서 시작] 버튼(경로 이동만, import 없음)을 더했다. 명령 팔레트에서 주자·스킬 이름으로 공략을 열 수 있다(`#/guides/{eventId}?open=…`).
- 공략 로더는 `@uma/data`의 `client.guides(eventId?)`로 추가했다(호환 추가).

### v3 후속(총괄 승인 계약 변경, 2026-12-11)

- **계약 변경: `GuideFile` schemaVersion 2 → 3.** 그룹·주자에 목표 값 `stats`(speed·stamina·power·guts·wit, 각 0~2000 또는 null)·`staminaCut`(온존 컷, 0~2000)·`accelMin`(종반 가속 최소 개수, 0~10)·`priority`(스킬 우선순위)를 더했다. 모두 선택이고 빠지면 null·빈 배열이다.
- **v2 호환**: 스키마가 schemaVersion 2와 3을 모두 받고 읽은 결과를 3으로 올린다(v3에서 더한 필드만 빈 값으로 채움). 별도 변환 함수가 필요 없을 만큼 차이가 필드 추가뿐이다. 생성 파일(cm39 2종)은 v3로 다시 만들었고 목표 값은 비어 있다.
- **우선순위 형식: 순서 목록(`priority: GuideSkillRef[]`)을 골랐다.** `GuideSkillRef.priority?: number` 안은 같은 순위·빈 번호·목록 사이 비교 규칙이 필요하고, 우선순위에 넣을 스킬이 required/recommended에 없을 때 둘 곳이 없다. 순서 목록은 공략글의 "먼저 살 스킬" 표를 그대로 옮기기 쉽다. 비어 있으면 required → recommended → conditional 순서(id 있는 것만, 중복 제거).
- **주자 > 그룹**: 스탯은 항목별로 주자 값이 있으면 주자 값, `staminaCut`·`accelMin`은 주자 값이 null이 아니면 주자 값, `priority`는 주자 목록이 비어 있지 않으면 주자 목록 전체.
- **공개 selector** `@uma/feature-guides/selectors`: `activeGuideTargets`(현재 목표 프로필의 goal로 계산), 순수 함수 `guideTargetsFor(guides, goal)`. 대회 목표만 대상, 대회·각질이 같아야 한다. 고르는 순서: 목표 주자 공략 → 주자 한정 없는 각질 공략 → 다른 주자 공략의 그룹 값. 그 안에서 목표 값을 정한 칸을 먼저 쓴다. 공략이 정하지 않은 값은 null로 두어 각 기능이 기존 계산을 쓰게 한다. 순수 계산(`guideItems`·`itemTargets`·`guideTargetsFor`)은 `domain/guides`에 두고 selector는 다시 내보내기만 한다(총괄 검토: 목표가 다음 작업에서 공략 값을 쓰면 goal ↔ guides 순환이 되므로, 목표는 `domain/guides` + `client.guides()`만으로 구한다).
- 영향받는 작업: T06 목표(온존 컷·가속·스탯을 균형 규칙에 반영할지), T07 덱(우선순위·스탯), T12 인자 점수(목표 스탯·우선순위), T13 스킬 구입(우선순위). 이번 PR은 값을 내놓기만 하고 각 기능의 계산은 바꾸지 않는다.
- 공략 화면 상세에 목표 값(스탯·온존 컷·종반 가속 Stat 한 줄, 우선순위 번호 목록)을 값이 있을 때만 보인다.

### cm39 v3 값 입력(2026-12-11, 총괄 요청)

- 출처: 디시 우마무스메 갤러리 "26.11 클챔 일섭 공략" 시리즈. 각질별 글 6084769(대도주·도주)·6084770(선행)·6084775(선입)·6084776(추입), 시리즈 6084766~6084768 참고. **일본 서버 기준**이라 공략 notes 첫 줄에 표시했다. 새로 쓴 글은 links에 더했다.
- `tools/build-data/sources/guides/cm39/campaign.json`(직접 작성)이 legacy 변환본(같은 키)을 덮는다. legacy의 주자·편성·추천·계승기는 그대로 두고 목표 값과 그룹을 더했다.
- 새 그룹: 도주(`front`, 대도주 글의 값과 같음), 선입(`stalker`), 추입(`closer`) — 주자 한정 없는 칸으로 보인다. 선입·추입 계승기(parentSkills)는 각 글의 중반·종반 속도 계승기 목록.
- `staminaCut`은 대도주·도주만 1700(원문 "대도주끼리 경쟁할 경우 최소 스태 1700 + 회복량 7 이상"). 나머지는 원문에 없어 null. `accelMin`은 시리즈 어느 글에도 개수가 없어 모두 null.
- 우선순위 펼치기: 필수 → 1순위 → 2순위 → 3순위. "사행 3종" = 위험 회피·포지션 센스·아오하루 점화・지(같은 글의 추천 스킬). "중반/종반 속도 계승기" = 같은 글의 추천 계승기 목록 중 중반·종반으로 적힌 것 순서. "초반 가속"·"힐 스킬"은 원문이 특정 스킬을 적지 않아 뺐다.
- 이름 맞추기: "금색 (흰색)" 표기는 앞(금색 스킬)으로 맞췄다. 기호 없는 적성·코스 스킬("중거리 직선", "시계", "여름")은 ○로 맞췄다. 원문 오타 "꼬리 솟구켜 오르기"는 금색 "꼬리 솟구쳐 오르기"로 고쳤다. 고유 스킬은 계승판(9xxxxx) id.
- 원문 필수는 그룹 required에도 넣었다. 단 특정 주자의 진화 스킬(창세기의 한 페이지·…물러나세요·나의 뜻이 곧 천리다·실피드・마기아)은 그 주자만 가지므로 우선순위에만 두고 필수에는 넣지 않았다. 앵글링×스키밍은 원문이 "대도주는 필수"라 도주 그룹 필수에서는 뺐다. 선입은 우선순위 절이 없어 priority를 비웠고, 원문이 "필수"라 적은 종반 가속기 "저편, 그 너머로…"만 required에 넣었다.
- 스킬 데이터와 못 맞춘 이름: "반짝이는 별의 보드빌"(legacy 공략에서도 미확인) — id null로 표시만 한다.

### cm39 사용자 피드백 반영(2026-12-11)

- **계약 변경: `GuideSkillRef.category?: 'early-accel' | 'heal'`(분류 참조, 이때 id는 null).** 원문의 "초반 가속"·"힐 스킬"을 빼지 않고 분류로 넣는다. 기존 id 참조는 그대로 동작한다. `@uma/domain/guides`에 `expandCategory`·`expandSkillRefs`·`CATEGORY_LIMIT`를 더했고 `itemTargets(item, { profile })`·`guideTargetsFor(guides, goal, { profile })`가 옵션 객체로 목표 프로필을 받는다(총괄 검토: 배열 `.map`에 넘길 때 index가 들어가는 함정을 없애려고 위치 인자 대신 옵션 객체). `GuideTargets.pendingCategories`(프로필이 없어 못 펼친 분류)를 더했다.
  - 분류 판정은 목표 프로필(T06)의 스킬 평가를 그대로 쓴다: heal = `category === 'recovery'`, early-accel = `category === 'acceleration'`이고 발동 구간(`zones`)이 초반(`phaseSpans` id 0)과 겹침. 적합(`suitable`)한 것만 프로필 순서(점수순)로 분류마다 3개(`CATEGORY_LIMIT`). 펼친 개수를 3으로 둔 이유: 회복 스킬이 20개 넘게 적합할 수 있어 전부 넣으면 뒤 우선순위가 밀린다.
  - 분류 참조를 required에 둬도 goal.setActive의 required(스킬 id)에는 들어가지 않는다(id가 없으므로).
  - 영향: T06(목표가 순환 없이 `guideTargetsFor(guides, goal, profile)`을 부르면 분류가 펼쳐짐), T07·T12·T13(`activeGuideTargets`가 현재 목표 프로필로 펼친 값을 줌).
- **"반짝이는 별의 보드빌" 매칭 실패 원인**: 정규화 문제가 아니라 스킬 데이터(legacy ko.json)의 한국어명이 "빛나는 별의 보드빌"이었다. 게임 인자 이름(factor-details)과 공략·사용자 확인은 "반짝이는". `tools/build-data/overrides/kr.json`에 스킬 100051·900051 이름 오버라이드를 넣어 고쳤고, 공략의 참조는 id 900051(카드 100501 계승)로 맞췄다. 계승 스킬 목록(inherited-skills.json)의 이름은 오버라이드 대상이 아니라 그대로다.
- **선입 우선순위**: 선입 글(6084775)에 우선순위 절이 없어 합성했다. 필수(저편, 그 너머로…) → 선입 글의 종반 가속기 목록 → 추입 글(6084776) 우선순위에서 추입 전용 스킬(발동 조건 `running_style==4`)과 주자 진화 스킬을 빼고, 추입 직선○·코너○는 선입 직선○·코너○로, 추입 계승기 자리는 선입 글의 계승기(중반 5·종반 5)로 바꾼 순서. 근거는 공략 notes에 적었다. 선입 계승기(parentSkills)도 원문 전체(만색찬란·치켜들어라·어둠을 비추어라 등)로 채웠다(지난 PR에서 빠짐).
- **가속 최소 개수**: 시리즈 6084766~6084776 전체와 디시 우마갤 제목 검색("클챔 선입", "클챔 공략", "클챔 가속기", "한신 2200 공략", "선입 우선순위" 등)에서 숫자를 적은 CM39 공략을 찾지 못했다(검색 결과는 잡담 글뿐). 인벤 게시판 검색은 이 환경에서 404. 그래서 계속 null.
- **스태미나 컷(사용자 확정)**: 대도주·도주·선행 1700, 선입·추입 1650. 도주 원문 1700을 기준으로 도주·선행 = 선입·추입 + 50(사용자 지정). 공략 notes에 적었다.

### GDE-03 후속: 덱이 비면 첫 본육성 편성 적용(2026-12-11, T18 재점검)

- **계약 변경(추가): `deck.designFor` payload에 `mainDeck?: (string | null)[]`**(6칸, 5 = 대여). 기존 보내는 쪽(planner)과 받는 쪽은 그대로 동작한다.
- 보내는 쪽(공략): 고른 편성이 본육성이면 그것, 아니면 첫 본육성 편성으로 덱 6칸을 만든다(`domain/guides`의 `presetMainDeck`). 현행 규칙 그대로 — 6장 모두 보유면 편성 그대로, 아니면 [보유 카드…, 빈 칸…, 첫 미보유(대여 칸)], 대여 카드가 정해져 있으면 그 카드를 대여 칸에. 보유는 `@uma/feature-collection/selectors`의 `ownership.hasSupport`(R·SR은 보유).
- 받는 쪽(덱, T07 패키지): 자기 본육성 덱이 **비어 있을 때만** 적용한다(`mainDeckFromIntent`: 6칸·숫자 id·전부 빈 칸 아님 검사). 이미 채운 덱은 바꾸지 않는다. 적용하면 토스트 "본육성 덱에 공략 편성을 넣었어요". 덱 상태를 아는 쪽이 판단해야 해서 덱에 두었고, 공략은 intent로만 보낸다.
- 인자작 편성만 있는 공략(개정 공략)은 제안하지 않는다.

### GDE-04 시나리오 기믹 공략(2026-12-12, 1부)

- **계약 변경(추가)**: `@uma/schema/data`에 `ScenarioGimmicksFile`·`ScenarioGimmick`·`GimmickTiming`, 로더 키 `scenarioGimmicks`(`guides/scenario-gimmicks.json`). 영향: T15(TRN-08이 이 데이터와 판정을 씀).
- 형식은 대회 공략(GuideFile)과 별도 파일로 뒀다. 대회 공략은 대회(eventId)별, 기믹은 시나리오별이고 육성 도우미가 매 턴 읽으므로 한 파일(dataFile 래퍼)이 단순하다. 원본은 `tools/build-data/sources/scenario-gimmicks.json`(없으면 빈 목록).
- 시나리오 id는 T15 시나리오 목록과 맞췄다(T15 확인): 영문 소문자 슬러그, 무인도 = `mujinto`(cm39 공략의 scenario.id `island`와 다름).
- 시점: 턴 기믹은 **현재 턴 번호**(1~72, 파이널즈 73~, `parseTrainingDate`의 turn). HUD의 "남은 턴"은 다음 목표까지라 쓰지 않는다(T15 권고). 화면 기믹은 화면 종류 슬러그(T15 화면 인식과 맞춤).
- 판정(`domain/guides`): `gimmicksFor`(턴 시작 순 → 화면 기믹), `activeGimmicks`(턴 범위 포함·같은 화면, 시나리오 모르면 빈 목록), `turnLabel`·`timingLabel`, `isGimmickStale`(확인 120일 초과 또는 그 뒤 한국 패치 → "확인 필요"; 패치 날짜 데이터가 생기면 `lastPatch`로 넘긴다).
- **견본(무인도) 데이터는 비워 두었다(총괄 결정 c).** 이 환경에서 출처에 닿지 못했다: 공식 도움말(kakaogames.oqupie.com)·GameTora는 네트워크 정책에 막힘, 나무위키는 Cloudflare 확인에 막힘, 인벤 공략 가이드에 무인도 글 없음, 인벤·디시 검색은 잡담뿐. 출처 없이 기억으로 시점을 쓰지 않는다(GDE-04 규칙). 원문 링크·요약을 받으면 후속으로 넣는다.
- 공략 "시나리오" 탭은 T15 시나리오 목록(`scenarios.json`, 이름·출시 날짜)이 main에 들어온 뒤 붙인다(2부).

### GDE-04 2부: 공략 "시나리오" 탭(2026-12-12)

- 공략 화면에 탭(대회 / 시나리오)을 두고 주소로 나눴다: `#/guides/scenario[/{시나리오 id}]`. 대회 공략 주소(`#/guides/{eventId}`)는 그대로다.
- 시나리오 목록은 T15의 `scenarios.json`(`load('scenarios')`). 한국 서버에 나온 시나리오만 고른다: `isListed(krDates(dates), { includeUpcoming: 설정 '미출시 포함', today })`(DOM-08, 사용자 보정 포함). 최근 출시 순.
- 기본 선택: 주소의 시나리오 → 기믹이 있는 가장 최근 시나리오 → 가장 최근 시나리오(`scenarioChoice`, 단위 테스트). 기믹이 없는 시나리오는 선택지에 "(공략 없음)".
- 줄 하나 = 시점(턴 범위 라벨 또는 "화면") · 기믹 이름 · ⓘ 이유 · "확인 필요"(120일 초과) / 추천 선택 번호 목록 / 확인 날짜 · 원문 링크. 문단 설명 없음.
- 견본 데이터는 여전히 비어 있다(총괄 결정). README 캡처 중 목록이 보이는 것은 캡처 때만 넣은 입력 예시다.

### GDE-04 사용자 편집(2026-12-13, 사용자 결정 2026-12-12)

- **계약 변경(공개 API)**: `@uma/feature-guides/selectors`의 `scenarioGimmicks`가 기본 데이터 대신 **합친 값** `MergedGimmick[]`을 돌려준다(choices = 보이는 추천 선택만 순서대로, `reason`·`memo`·`origin`·`defaultChanged`·`hiddenChoices`, 사용자 기믹은 source·checkedAt null). `gimmicksFor`·`activeGimmicks`는 제네릭이 되어 기본·합친 기믹 모두 받는다. 영향: T15(TRN-08이 이 selector를 쓰면 고친 값이 나옴 — 아직 쓰는 곳 없음).
- 저장: store `guides.gimmickEdits` v1(`edits`: 기본 기믹 키 → { choices[{text, hidden}], reason|null, memo, base{choices, reason} }, `added`: 사용자 기믹). FeatureModule `storage`·`backup`(storeBackupSlice "공략 기믹 편집")에 넣었다.
- 합치기 규칙(`domain/guides` `mergeGimmicks`, 단위 테스트): 편집이 있으면 편집의 추천 선택(빈 글자 제외, 숨김은 hiddenChoices로)·이유(비우면 기본 이유)·메모를 쓴다. 데이터가 갱신돼도 편집은 그대로고, 고칠 때 남긴 `base`와 지금 기본값(추천 선택 순서·이유)이 다르면 `defaultChanged`. [기본값으로] = 편집 삭제.
- 사용자 기믹: 견본 데이터가 없는 시나리오에도 [기믹 추가]로 적는다. 시점은 턴 범위만(화면 기믹은 화면 인식 이름이 사용자에게 보이지 않아 뺐다). id는 `u-` + 무작위.
- 추천 선택 상한: 기본 데이터는 1~3개지만 사용자는 6개까지(`MAX_EDIT_CHOICES`) 적어 두고 숨김으로 고를 수 있게 했다.
- 편집 화면(Drawer): 추천 선택 줄마다 글자·▲▼·숨김·빼기, [선택 추가], 이유 한 줄(80자), 내 메모(200자), 기본 기믹은 지금 기본 추천을 한 줄로 보여 준다. 저장은 [저장]을 눌렀을 때만.

### GDE-04 기본 기믹 데이터(2026-12-14, 총괄 요청)

- 이 환경에서 닿는 출처: 인벤 공략 가이드(uma.inven.co.kr). 나무위키는 허용 목록에 있지만 Cloudflare 확인(challenges.cloudflare.com, 허용 안 됨)에 막혀 읽을 수 없었고 우회하지 않았다. GameTora는 허용 반영 전.
- **무인도(mujinto)는 비워 두었다.** 인벤 공략 가이드 목록(최신 개선문까지)에 무인도 글이 없고, 디시·인벤 검색은 잡담뿐이다. 사용자가 [기믹 추가]로 직접 적을 수 있다.
- 대신 출처가 있는 한국 출시 시나리오를 채웠다(턴 기준, 원문 문장을 옮기지 않고 항목으로 요약, 항목마다 원문 링크, 확인 2026-12-14):
  - 개선문(larc, 인벤 301688) 7개: 클래식 1월 전반 With 파트너, 클래식 6월 합숙 전 체력, 클래식 7월 전반 스킬 Pt 보너스 적성 Lv.3, 클래식 9~10월 페널티 해제·정신력 Lv.3, 시니어 5월 후반~6월 전반 체력, 시니어 7~8월 원정 적성·350pt 보존, 시니어 9월 L'Arc의 희망 Lv.2.
  - 그랜드 라이브(grand-live, 인벤 291480·291390) 5개: 주니어·클래식 전반·클래식 후반·시니어 곡 우선순위, 시니어 11월 전반 링크 멤버 레어 스킬 선택.
  - 그랜드 마스터즈(grand-masters, 인벤 296470) 2개: 여신의 예지 색(초반 파랑, 후반 노랑, 빨강은 언제나).
- 뺀 것(근거가 약하거나 서로 다름): 그랜라 18곡 마감(한 글은 11월 전반, 다른 글은 12월 전반), 개선문 "클래식 7월 전까지 4개 적성 Lv.2"(시작 시점 불명), 그랜드 마스터즈의 턴별 예지 사용(글이 "너무 의식할 필요 없다"고 함).
- 시즌 경계: "클래식 전반" = 클래식 1~6월(턴 25~36), "후반" = 7~12월(37~48). "초반/후반" 예지 색 경계는 글의 "클래식 중반"을 클래식 7월(턴 37)로 잡았다(보수적, 사용자가 고칠 수 있음).

