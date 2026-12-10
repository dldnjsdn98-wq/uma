# 모듈 API 목록 (공개 인터페이스 대장)

> 패키지마다 **밖으로 내놓는 함수·타입·시그널·intent**를 한곳에 모은 대장이다. 다른 패키지를 쓸 때는 코드를 열어 보지 말고 이 문서와 그 패키지 README를 본다.
> - 상태: `계획`(문서상 설계) → `구현`(main에 병합됨) → `변경 예정`(계약 변경 PR 진행 중)
> - **갱신 규칙**: 공개 API를 추가·변경하는 PR은 이 문서의 해당 줄도 함께 고친다. 총괄은 PR 리뷰 때 실제 코드와 이 문서가 일치하는지 확인한다.
> - 공개 API는 각 패키지 `src/index.ts`(또는 하위 경로 export)에서만 내보낸다. 여기 없는 것은 내부 구현이며 다른 패키지가 쓰면 안 된다.
> - 시그니처는 TypeScript 표기. 스키마 타입(`zod`)은 `@uma/schema`가 단일 출처다.

---

## 1. 기반 패키지

### `@uma/core` (T00)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `normalizeText(s)` | `(s: string) => string` | NFKC, 공백·기호 제거, 소문자 | 계획 |
| `matchText(query, target, opts?)` | `=> boolean` | 정규화·초성·별칭 검색 일치 | 계획 |
| `toChoseong(s)` | `=> string` | 한글 초성 변환 | 계획 |
| `kstNow()`, `kstDate(d)`, `isReleased(krDate, now?)` | 날짜 유틸 | 한국 시간 기준 | 계획 |
| `Result<T,E>`, `ok`, `err` | 타입·생성자 | 예외 대신 결과 값 | 계획 |
| `createIntentBus()` | `=> IntentBus` | 타입 있는 요청 버스(셸이 사용) | 계획 |
| `logger` | 객체 | 수준별 로그(기기 안 보관) | 계획 |

### `@uma/schema` (T00 골격, 각 작업이 추가)

| 공개 이름 | 설명 | 소유 | 상태 |
|---|---|---|---|
| `FeatureModule`, `FeatureNav`(`{ group, hidden?, parent? }`), `Capability` | 기능 등록 계약(02 문서 3.2, 05 문서 3장) | T00 | 계획 |
| `IntentMap` | 모든 intent의 이름 → 입력·출력 타입 표(4장) | 총괄 | 계획 |
| `StoreDefinition`, `Migration`, `BackupSlice` | 저장·백업 계약 | T00 | 계획 |
| `@uma/schema/data`: `CardsFile`·`Card`, `SupportsFile`·`Support`·`SupportType`, `CharactersFile`, `SkillIndexFile`·`SkillDetailsFile`·`SkillConditionsFile`·`InheritedSkillsFile`, `SupportPerformanceFile`·`SupportPerformanceDetailFile`, `LimitBreakFile`, `AffinityFile`, `FactorCatalogFile`·`FactorDetailsFile`, `CompetitionsFile`·`Competition`·`BanPolicy`, `CourseFile`·`CoursesIndex`, `MarginsFile`·`MarginsIndex`, `GuidesManifest`·`GuideFile`, `TrainingEventsFile`·`TrainingEventsCommonFile`·`TrainingEvent`·`EventChoice`·`EventOutcome`·`EventReward`·`StatKey`·`EventsAttribution`(T01b), `KrJpOffsetModel`, `ServerDates`, `KrOverridesFile`, `OrbTemplateIndex`, `AssetsManifest`, `DataManifest` | 데이터 파일 스키마(파일 공통 래퍼 `{schemaVersion, meta, items}`, id는 숫자 문자열) | T01 | 구현 |
| `@uma/schema/data`: 미래시 `future/*` (FutureItem …) | 미래시 데이터 스키마 | T14 | 계획 |
| `GoalProfile`, `SkillGrade`, `BalanceRule` | 목표 프로필 | T06 | 계획 |
| `FactorIndividual`, `FactorEntry` | 인자 개체 | T12 | 계획 |
| `Frame`, `ScreenKind`, `RecognitionEvent` | 화면 인식 | T04 | 계획 |

### `@uma/platform` (T00, 캡처 T04, 안드로이드 T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `Platform` | 인터페이스 | `kind: 'desktop'\|'web'\|'android'`, `capabilities: Set<Capability>` | 계획 |
| `platform.files` | `{ save(blob, name), open(accept): Promise<File[]> }` | 파일 저장·열기 | 계획 |
| `platform.notify(msg)` | | 시스템 알림 | 계획 |
| `platform.windows` | `{ openOverlay(route, opts), closeOverlay() }` | 오버레이 창(데스크톱·안드로이드) | 계획 |
| `platform.capture` | `{ listSources(), start(sourceId): FrameSource }` | 화면 캡처(T04·T19) | 계획 |
| `getPlatform()` | `=> Platform` | 현재 플랫폼 구현 | 계획 |

### `@uma/storage` (T00 골격, 백업 T02, media T10)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `registerStores(defs: StoreDefinition[])` | | 기능이 자기 store 등록(셸이 호출) | 계획 |
| `repo<T>(storeName)` | `=> { get, put, delete, list, subscribe }` | store별 접근(소유 기능만 쓰기) | 계획 |
| `media` | `{ put(blob) => id, get(id), thumb(id), retain(id), release(id) }` | 이미지·참조 카운트 | 계획 |
| `exportBackup(opts)` / `importBackup(file)` | ZIP | 기능별 BackupSlice 수집·분배 | 계획 |

### `@uma/data` (T01)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `createDataClient({ fetchJson, validate? })` | `=> DataClient` | 지연 로딩·캐시·zod 검증 로더. 실패는 캐시하지 않음. 기능은 직접 fetch하지 않고 이것만 쓴다 | 구현 |
| `client.load(key)` | `(key: DataFileKey) => Promise<…File>` | 고정 파일: `cards` `supports` `characters` `skillIndex` `skillDetails` `skillConditions` `inheritedSkills` `supportPerformance` `supportPerformanceDetail` `limitBreak` `affinity` `factorCatalog` `factorDetails` `competitions` `guidesManifest` `marginsIndex` `coursesIndex` `krJpOffset` `trainingEventsCommon`(T01b) `manifest` | 구현 |
| `client.catalog()` | `=> Promise<CatalogView>` | 카드·서포트·캐릭터 뷰모델: `display{name,title,label,localized}`(한국어 우선, 없으면 일본어), `release`(resolveKrDate 결과), `card(id)`·`support(id)`·`character(id)`, `visibleCards/visibleSupports({ includeUpcoming, today? })` | 구현 |
| `client.course(key)`, `client.margins(key)`, `client.guide(key)` | | 코스 형상 / 코스별 마신차(없으면 null) / 공략 본문 | 구현 |
| `client.trainingEvents(kind, id)` | `('support' \| 'chara', id) => Promise<TrainingEventsFile \| null>` | 육성 이벤트(TRN-04, 한국어·인벤, T01b): 이벤트명(`nameKo`)·단계(`step`)·발생 조건·선택지(`kind: choice\|none\|condition`)·결과 분기(`outcomes[{when, rewards, raw}]`)·보상(스탯·체력·컨디션·스킬 Pt·힌트 `{skillId, hintLv}`·우정도·상태), `jpRef`, `idCheck`, `attribution`(앱 안 출처 표기). 육성마 파일의 공통 이벤트는 `commonEventIds` → `load('trainingEventsCommon')`. 자료 없는 카드는 null | 구현 |
| `fetchFromBaseUrl(base)` / `readFromDirectory(dir?)`(`@uma/data/node`) | `=> JsonFetcher` | 웹·렌더러용 / Node·테스트용 fetcher | 구현 |
| `resolveKrDate(dates, model?, { userAnchors? })` | `=> { date, estimated, source: 'kr'\|'model'\|'build-estimate'\|'none' }` | 한국 서버 기준 날짜(DOM-08). 사용자 보정 기준점 반영 | 구현 |
| `estimateKrDate`, `todayKst`, `isoToKstDate`, `isReleasedKr`, `isVisible`, `releaseState`, `mergeAnchors` | 순수 함수 | KST 날짜·격차 모델·출시 판정(`@uma/core` 날짜 유틸과 겹치면 T00이 이쪽을 재사용) | 구현 |
| `DATA_FILES`, `schemaForPath(path)`, `DataLoadError` | | 경로 ↔ 스키마 대응, 오류 타입 | 구현 |
| `loadFuture()` | | 미래시 수입원·픽업·이벤트·가챠 규칙(T14가 `future/*` 추가 시 `client.load` 키로) | 계획 |

### `@uma/assets` (T01)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `assetUrl(kind, id, size?, base?)` | `('cards'\|'supports', id, 32\|48\|72\|112?, string?) => string` | 이미지 경로(WebP). size 생략 = 원본, 32·48 → 96px, 72·112 → 224px 썸네일 | 구현 |
| `cardImage(id, size?)`, `supportImage(id, size?)`, `THUMB_SIZES`, `joinUrl` | | 같은 경로의 단축형 | 구현 |
| `orbTemplatePaths(kind)`, `parseOrbTemplates(meta, bin)` | | ORB 템플릿 파일 경로 / 복사 없는 Float32Array·Uint8Array 뷰 | 구현 |

### `@uma/ui` (T00)

05 문서 7장의 컴포넌트 전부 + `tokens`(색·간격·타이포·모서리), `ThemeProvider`, `useDensity()`. 각 컴포넌트 props는 `packages/ui/README.md`와 `/ui-gallery`가 기준이다. 상태: 계획

## 2. 엔진 패키지

### `@uma/workers` (T03)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `createWorkerClient<Api>(factory)` | `=> { call(method, args, { onProgress, signal }) }` | 요청 id·진행률·취소 | 계획 |
| `pool(name, size)` | | Worker 재사용 풀 | 계획 |

### `@uma/vision` (T03, 인식기 추가 T04·T15·T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `FeatureMatcher` | `match(image, templates, opts) => Candidate[]` | ORB 매칭(kNN 0.72, RANSAC) | 계획 |
| `OcrEngine` | `recognize(image, { lang, rect? }) => OcrLine[]` | tesseract.js / ML Kit(T19) | 계획 |
| `stitch(images, opts)` | `=> { order, offsets, canvas }` | 영수증 이어붙이기 | 계획 |
| `classifyScreen(frame, profiles)` | `=> ScreenKind` | 화면 종류 판별(T04) | 계획 |
| `readLimitBreak(tile)` | `=> 0..4 \| null` | 서포트 돌파 아이콘(T04) | 계획 |
| `createTracker()`, `majorityVote(reads)` | | 프레임 간 추적·다수결(T04) | 계획 |

### `@uma/capture` (T04, 안드로이드 T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `FrameSource` | `{ frames(): AsyncIterable<Frame>, stop() }` | 창 캡처·화면 공유·영상·이미지·안드로이드 | 계획 |
| `createSampler(source, { fps, skipSimilar })` | | 샘플링 | 계획 |
| `ScreenRecognizer` | `{ kind, recognize(frame, ctx) => RecognitionEvent[] }` | 화면별 인식기 계약 | 계획 |
| `registerRecognizer(r)` | | 인식기 등록 | 계획 |
| `loadScreenProfiles()` | | 해상도·비율별 레이아웃(데이터) | 계획 |

## 3. 계산 패키지 `@uma/domain` (하위 경로 export, 전부 순수 함수)

| 하위 경로 | 주요 공개 이름 | 소유 | 상태 |
|---|---|---|---|
| `domain/grades` | `requiredStars(step)`, `boostFromStars(n)`, `startGrade(card, factors)` | T09 | 계획 |
| `domain/race` | `distanceType(m)`, `raceContext(race, overrides)` | T05 | 계획 |
| `domain/conditions` | `parseCondition(expr)`, `judgeSkill(skill, raceCtx, style) => 'ok'\|'ng'\|'dynamic'` | T05 | 계획 |
| `domain/event-rules` | `isBanned(skill, rules)` | T05 | 계획 |
| `domain/skills` | `buildSkillIndex(data)`, `families`, `describeSkill(skill)` | T05 | 계획 |
| `domain/goal` | `buildGoalProfile(goal, data, adjustments) => GoalProfile`, `SkillValuator`, `evaluateBalance(items, profile)` | T06 | 계획 |
| `domain/support-perf` | `levelOf(rarity, limitBreak)`, `effectAt(card, level)`, `relativePerformance(...)` | T07 | 계획 |
| `domain/deck` | `designFactorDeck(input, profile) => DeckResult`, `balancedDeck(...)` | T07 | 계획 |
| `domain/affinity` | `buildAffinityIndex(data)`, `baseAffinity(tree)` | T09 | 계획 |
| `domain/lineage` | 트리 유틸, `evaluateTree(tree, profile)`, `validateOwnership(tree)` | T09 | 계획 |
| `domain/lineage-search` | `searchLineage(input, { budgetMs, onProgress })` | T09 | 계획 |
| `domain/factors` | `parseFactorText(s)`, `judgeIndividual(ind, criteria)`, `goalScore(ind, profile)` | T12 | 계획 |
| `domain/budget` | `parsePurchaseScreen(lines)`, `cost(skill, hintLv, discount)`, `optimizeBudget(cands, pt, profile)` | T13 | 계획 |
| `domain/income` | `incomeTimeline(items, state, range)` | T14 | 계획 |
| `domain/gacha` | `pullsDistribution(rules, target)`, `successProbability(rules, budget, target)` | T14 | 계획 |
| `domain/future-plan` | `projectBalances(plan, timeline)` | T14 | 계획 |
| `domain/training` | `reduce(state, event) => state`, `remainingEvents(state, data)` | T15 | 계획 |

## 4. intent (기능 간 요청)

| intent | 입력 | 출력 | 받는 기능 | 상태 |
|---|---|---|---|---|
| `goal.setActive` | `{ goalId } \| { race }` | `void` | goal | 계획 |
| `collection.applyOwnership` | `{ cards: string[], supports: { id, limitBreak }[] }` | `{ added, changed }` | collection | 계획 |
| `imports.openWithImages` | `{ images: MediaId[] }` | `void` | import | 계획 |
| `factors.addIndividual` | `{ images?: MediaId[], factors?: FactorEntry[], source }` | `{ individualId }` | factors | 계획 |
| `receipts.openWithImages` | `{ images: MediaId[], returnTo? }` | `{ composite?: MediaId }` | receipts | 계획 |
| `skillBudget.importCandidates` | `{ hints: { skillId, hintLv }[] }` | `void` | skill-budget | 계획 |
| `deck.designFor` | `{ cardId, targetSkills?: string[] }` | `void` | deck | 계획 |

## 5. 공개 시그널·selector (읽기 전용)

| 이름 | 타입 | 소유 | 상태 |
|---|---|---|---|
| `ownership.selectors` | `{ hasCard(id), supportLB(id), level(id), all() }` | collection(T02) | 계획 |
| `activeGoalProfile` | `ReadonlySignal<GoalProfile \| null>` | goal(T06) | 계획 |
| `factorIndividuals.selectors` | `{ list(), byId(id), scored(profile) }` | factors(T12) | 계획 |
| `futureEvents.upcoming` | `ReadonlySignal<FutureItem[]>` | future(T14) | 계획 |
