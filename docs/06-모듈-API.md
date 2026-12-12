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
| `normalizeText(s)` | `(s: string) => string` | NFKC, 공백·기호 제거, 소문자 | 구현 |
| `matchText(query, targets)` | `(q: string, t: string \| readonly string[]) => boolean` | 정규화·초성·별칭(배열) 검색 일치 | 구현 |
| `toChoseong(s)`, `isChoseongQuery(q)` | `=> string` / `=> boolean` | 한글 초성 변환·판정 | 구현 |
| `kstDate(at?)`, `kstStamp(at?)`, `msUntilKstMidnight(at?)`, `isReleased(krDate, today?)` | 날짜 유틸 | 한국 시간 기준. 오늘 날짜 시그널은 `@uma/runtime`의 `todayKst` | 구현 |
| `Result<T,E>`, `ok`, `err`, `unwrap` | 타입·생성자 | 예외 대신 결과 값 | 구현 |
| `createIntentBus<M>()` | `=> IntentBus<M>` | 타입 있는 요청 버스(제네릭). 앱 인스턴스는 `@uma/runtime`의 `intents` | 구현 |
| `bytesToBase64(bytes)`, `base64ToBytes(b64)` | `Uint8Array ↔ string` | 네이티브 다리(안드로이드)로 그림·파일을 주고받을 때. 큰 버퍼는 조각으로 변환 | 구현(T19) |
| `createLogger(scope)`, `setLogLevel(level)` | `=> Logger` | 수준별 로그(콘솔, 화면·사진 내용 금지) | 구현 |
| `createId(prefix?)` | `=> string` | 저장용 고유 id | 구현 |

### `@uma/schema` (T00 골격, 각 작업이 추가)

| 공개 이름 | 설명 | 소유 | 상태 |
|---|---|---|---|
| `FeatureModule`, `defineFeature`, `FeaturePageProps`, `FeatureNav`(`{ group?, hidden?, parent? }`), `NavGroup`·`NAV_GROUPS`·`NAV_GROUP_LABELS`, `Command`·`CommandSource`, `Capability`·`CAPABILITIES`, `IconName`·`ICON_NAMES` | 기능 등록 계약(02 문서 3.2, 05 문서 3장). 필드: id·title·icon·order·route·nav·requires·preview·Page·HeaderWidget·commands·storage·backup·intents·setup | T00 | 구현 |
| `IntentMap`, `IntentName`, `IntentPayload<K>`, `IntentResult<K>`, `LimitBreak`, `MediaId`, `RoutePath` | 모든 intent의 이름 → 입력·출력 타입 표(4장) | 총괄 | 구현 |
| `StoreDefinition`(`SingleStoreDefinition`·`KeyedStoreDefinition`), `Migration`, `BackupSlice`(`export`·`import`·선택 `validate`), `BackupPayload`, `BackupMedia` | 저장·백업 계약(구현은 `@uma/storage`) | T00 | 구현 |
| `@uma/schema/data`: (T05) `SkillEffect.target: number \| null` — 효과 대상 원본 코드, null·1 = 자신, 그 밖 = 다른 주자(감소·흥분은 상대, 증가는 아군) | 스킬 효과 대상 | T05 | 구현 |
| `@uma/schema/data`: (T05 SKL-04) `SkillDetail.groups[].cooldown: number \| null` — 재발동 간격(1/10000초, 거리 보정 전, null = 원본에 없음) | 스킬 재발동 간격 | T05 | 구현 |
| `@uma/schema/data`: `CardsFile`·`Card`, `SupportsFile`·`Support`·`SupportType`, `CharactersFile`, `SkillIndexFile`·`SkillDetailsFile`·`SkillConditionsFile`·`InheritedSkillsFile`, `SupportPerformanceFile`·`SupportPerformanceDetailFile`, `LimitBreakFile`, `AffinityFile`, `FactorCatalogFile`·`FactorDetailsFile`, `CompetitionsFile`·`Competition`·`BanPolicy`, `CourseFile`·`CoursesIndex`, `MarginsFile`·`MarginsIndex`, `GuidesManifest`·`GuideFile`(T08: schemaVersion 3, v2 파일도 읽어 v3로 올림 — `GuideGroup`·`GuideRunner`·`GuideDeckPreset`·`GuideSkillRef`·`GuideLink`·`GuideScenario`·`GuidePace`·`GuideKind`·`GuideStats`·`GUIDE_SCHEMA_VERSION`·`GuideSkillCategory`(`'early-accel' \| 'heal'`). `GuideSkillRef.category?`(분류 참조, 이때 id는 null). v3 목표 값: 그룹·주자의 `stats`·`staminaCut`·`accelMin`·`priority`(선택, 주자가 그룹을 덮음). 작성법은 `packages/features/guides/README.md`), `TrainingEventsFile`·`TrainingEventsCommonFile`·`TrainingEvent`·`EventChoice`·`EventOutcome`·`EventReward`·`StatKey`·`EventsAttribution`(T01b), `KrJpOffsetModel`, `ServerDates`, `KrOverridesFile`, `OrbTemplateIndex`, `AssetsManifest`, `DataManifest` | 데이터 파일 스키마(파일 공통 래퍼 `{schemaVersion, meta, items}`, id는 숫자 문자열) | T01 | 구현 |
| `@uma/schema/data`: 미래시 `Resources`, `IncomeCategory`·`INCOME_CATEGORIES`, 분류 `IncomeGroup`·`INCOME_GROUPS`·`INCOME_CATEGORY_GROUP`(PVP 등), `RewardTable`(필수 `group`)·`RewardTableId`, `RewardSpec`, `PurchaseCondition`, `IncomeItem`, `IncomeRule`, `FutureIncomeFile`(`packages` 포함), `FuturePackage`·`PackageEffect`(dailyJewels·offers·tableRank·monthlyShopShard), `BannerKind`, `FutureBanner`·`FutureBannersFile`, `FutureEvent`·`FutureEventKind`·`FUTURE_EVENT_KINDS`·`FutureEventsFile`, `GachaPoolRule`·`GachaRulesFile` | 미래시 데이터 스키마(`future/{income,banners,events,gacha-rules}.json`). 날짜 해석: krDate → krEstimated → 격차 모델 | T14 | 구현 |
| `@uma/schema/goal`(루트에서도 내보냄): 저장 `Goal`(`conserveMode?: 'normal'\|'extreme'`, 온존 판정 여유, 없으면 평소)·`GoalTarget`(competition·race·custom)·`GoalPace`·`GoalAdjustments`(필수·제외·가중치)·`BalanceRule`(recovery·acceleration·diminishing·aptitude)·`SkillCategory`·`AptitudeTarget`(zod) / 결과 `GoalProfile`(`schemaVersion: 1`: goal·race·course·statProfile·recovery·valuator·skills·index·balance·adjustments·guide?)·`SkillValuation`(judgement·suitable·obtainable·category·lateAccel·recoveryPct·guideRank?·recoveryTiming?·value·source·confidence·weight·score·grade·rank·zones·reasons)·`SkillGrade`·`SKILL_GRADES`·`GradeReason`·`CourseAnalysis`·`RecoveryEstimate`·`RecoveryTiming`·`StatProfile`·`Span` | 목표 프로필 | T06 | 구현 |
| `@uma/schema/factors`(루트에서도 내보냄): `FactorIndividual`(id·name·complete·factors·images·composite·imageSettings·source·cardId·memo·시각), `FactorEntry`(name·stars·reviewed·category·colorCategory·conflict·variants·origin·sources·raw·confidence·position·nameMethod·starMethod), `FactorEntryInput`(intent 입력), `FactorCriteria`, `FactorCategory`·`FACTOR_CATEGORIES`(stat·aptitude·unique = 청·적·녹, race·skill·scenario·awakening·gene·hidden·other·unclassified), `FactorTone`·`FACTOR_TONE`(분류 → 디자인 토큰 `factor-*` 색, 흰 인자 세부 분류는 skill), `FactorColor`, `FactorCrop`, `FactorComposite`, `FACTOR_LIMITS` (zod) | 인자 개체 | T12 | 변경 예정(PR) |
| `@uma/schema/capture` (T15 추가, **계약 변경**): `SCREEN_KINDS`에 `training-hud`·`training-event`·`training-hint`·`training-skills`·`training-start`, `ScreenLayout.regions?: Record<string, NormRect>`(글자·그림 영역), `RecognitionEvent`에 `TrainingRecognitionEvent`(`training-hud` 시기 원문·남은 턴·스탯 5·Pt·의욕 원문·체력 % / `training-event` 제목 다수결·선택지 원문 / `training-hint` 문구 / `training-skill` 이름·힌트 Lv·Pt / `training-start` 육성마·서포트 6·부모 2 후보). 인식기는 원문·숫자만 내고 DB 대조는 `domain/training` | 육성 화면 인식 | T15 | 변경 예정 |
| `@uma/schema/capture`: `Frame`(`index, at, width, height, pixels: FrameBitmap \| RgbaPixels`), `FrameSource`(`kind, label, frames(): AsyncIterable<Frame>, stop(), onEnded?`, 당겨 오는 방식), `FrameSourceKind`, `CaptureSourceInfo`, `ScreenKind`·`SCREEN_KINDS`(`owned-cards`·`support-list`·`support-detail`·`factor-detail`·`skill-purchase`·`other`), `RecognitionEvent`(`screen`·`candidate`·`factor`·`list-end`·`individual-change`), `CandidateAlternative`, `FactorColor`, `ScreenProfile`·`ScreenProfilesFile`·`ScreenLayout`·`ScreenProbe`·`LimitBreakSpec`·`NormRect`(zod), `isRgbaPixels`. 화면비 전체 커버(선택 필드): `Anchor`·`ANCHORS`(`top`·`bottom`·`center`·`fill`·`scale`), `ScreenProbe.anchor`, `ScreenLayout.anchors`(`default`·`list`·`art`·`regions`), `ScreenLayout.landmarks`(`ScreenLandmark`), `ScreenProfile.adapt`(`{ min, max }`), 넓은 화면 가로 기준점 `AnchorX`·`ANCHORS_X`(`left`·`center`·`right`), `ScreenProbe.anchorX`·`ScreenLandmark.anchorX`, `ScreenLayout.anchorsX`, 목록 끝 띠 `ScreenLayout.listStop`(`{ color, tolerance, minFraction }`, 미해방 구분 띠 아래 카드는 세지 않음) | 화면 인식 계약(DOM 타입 없음) | T04 | 구현 |

### `@uma/platform` (T00, 캡처 T04, 안드로이드 T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `Platform` | 인터페이스 | `kind: 'desktop'\|'web'\|'android'`, `capabilities: ReadonlySet<Capability>`, `has(cap)`, `info: { appVersion, os }` | 구현 |
| `platform.files` | `{ save({ suggestedName, data: Blob, filters? }) => { saved, path? }, open({ filters?, multiple? }) => File[] }` | 파일 저장·열기(취소 시 `saved:false`/`[]`) | 구현 |
| `platform.notify({ title, body? })` | `=> Promise<boolean>` | 시스템 알림 | 구현 |
| `platform.window` | `{ setTitle(t), setAlwaysOnTop(on), minimize() }` | 창 기본 동작 | 구현 |
| `platform.overlay?` | `{ open(page: 'training', { clickThrough? }) => boolean, close(), setClickThrough(on), onState(cb: ({ open, clickThrough }) => void) => off, publish(page, data) }`, 오버레이 쪽 `subscribeOverlay(page, cb) => off`, `createOverlayPublisher`, `OverlayPage`·`OverlayState`·`OverlayOpenOptions` | 항상 위 오버레이 창(capability `overlayWindow`). 데스크톱: main이 테두리 없는 창 하나(위치·크기 `desktop-config.json` 기억, 클릭 통과 `setIgnoreMouseEvents(…, { forward })`, 오버레이 창은 overlay.* IPC만 허용), 내용은 같은 출처 BroadcastChannel(`uma-overlay:<page>`, 새로 열리면 hello로 마지막 값). Bridge `overlay?.{open, close, setClickThrough, state, onState}`, `IPC.overlay*`. 안드로이드(T19): 버블 + 접이식 패널, `open` = 버블 띄우고 패널 펼침, `onState.open` = 버블 표시, 패널이 'ready'를 보내면 마지막 값 다시 보냄. `OverlayPage = 'training' \| 'imports'`('imports' = 안드로이드 패널의 가져오기 카드, T19 추가) | 변경 예정(T15), 안드로이드 구현(T19) |
| `platform.capture?` | `{ picker: 'app'\|'browser', listSources() => CaptureSourceInfo[], start(sourceId?, { label? }) => FrameSource \| null, remembered() => string \| null, forget() }` | 게임 화면 캡처(읽기 전용, `has('screenCapture')`). 데스크톱: main `desktopCapturer` 목록 → `bridge.capture.select(id)`가 한 번(15초) 허락 → `getDisplayMedia`를 `setDisplayMediaRequestHandler`가 그 창으로, 창 이름 기억(`desktop-config.json`). 웹: `getDisplayMedia`가 있으면(PC 브라우저) 능력 켬. `streamFrameSource(stream, opts)`, `DISPLAY_MEDIA_CONSTRAINTS`, `isCaptureCancel`. 안드로이드는 T19 | 구현(T04) |
| `platform.folders?` | `{ get() => AppFolders, choose('data'\|'backup'\|'screenshots') => AppFolders \| null, open('data'\|'backup'\|'logs'\|'screenshots') }`, `AppFolders = { data, pendingData?, backup \| null, logs, screenshots \| null }` | 데스크톱 폴더 위치 설정·열기. 대화상자로 고른 폴더만 허용, 취소는 `null`. 데이터 폴더는 다시 시작할 때 옮긴다(원본 유지). main의 `getFolder(kind)`로 T02가 백업 경로를, T10b가 스크린샷 경로를 읽는다 | 구현(T17, screenshots T10b) |
| `platform.folderWatch?` | `{ start(onFiles: (files: File[]) => void) => stop }` | `folders.screenshots` 폴더 **바로 아래**(하위 폴더·링크 제외) 새 `.png`·`.jpg`·`.jpeg`·`.webp`, 30MB 이하, 크기 안정 뒤 알림. 경로 없이 이름·바이트·수정 시각만. 기준 시각(처음 켠 때·폴더 바꾼 때·끈 때, 알릴 때마다 올림) 이전 파일은 알리지 않는다. capability `folderWatch`(데스크톱만) | 구현(T10b) |
| `platform.backupFolder?` | `{ write(name, data: Blob), list() => { name, modifiedAt }[], remove(name) }` | `folders.backup`으로 설정된 폴더 **바로 아래 `.zip`만** 쓰기·목록·지우기(경로 인자 없음). capability `backupFolder`. 폴더 미설정이면 오류 메시지에 `BACKUP_FOLDER_UNSET`(`isBackupFolderUnset(e)`). main은 `registerBackupFolderIpc(handle, resolveBackupDir)`(`getFolder('backup')`에 연결, T17의 보낸 쪽 검사 `handle`로 등록) | 구현 |
| `platform.updater?` | `{ status() => UpdateStatus, onStatus(cb) => off, check(), getChannel(), setChannel('stable'\|'beta'), installAndRestart() }`, `UpdateStatus.state = idle\|unsupported\|checking\|latest\|downloading\|ready\|error` | 자동 업데이트. 설치본에서만 있다(capability `autoUpdate`). 확인은 시작 10초 뒤·6시간마다, 받은 업데이트는 종료 때 설치 | 구현(T17) |
| `createWebPlatform(opts?)`, `createElectronPlatform(bridge)`, `detectPlatform(opts?)` | `=> Platform` | 구현 고르기. 기능 코드는 `@uma/runtime`의 `usePlatform()` | 구현 |
| `pickFiles(opts)`, `downloadBlob(blob, name)`, `acceptAttr(filters)` | 웹 헬퍼 | 같은 파일 재선택 가능 | 구현 |
| `createAndroidPlatform(bridge, { capture? })` | `=> Platform` (`overlay` 포함) | 안드로이드(Capacitor). 능력 `notifications`·`screenCapture`·`overlayWindow`·`nativeOcr`. 파일 열기 = WebView input, 저장 = 시스템 문서 창(SAF), 알림 = 네이티브 | 구현(T19) |
| `createAndroidOcr(bridge)` | `=> OcrEngine` | ML Kit 한국어(기기 안) → `@uma/vision` `createNativeOcr` | 구현(T19) |
| `ANDROID_CAPTURE_DEFAULTS` | `{ maxWidth: 720, fps: 2, format: 'jpeg', quality: 90, diffThreshold: 1.5, keepAliveMs: 2000 }` | 폰 캡처 기본값(짧은 변 720px, 초당 2장, 16×16 서명 차 1.5 미만 건너뜀, 2초마다 한 장) | 구현(T19) |
| `ANDROID_SETUP_HASH` | `'#/android-setup'` | 안드로이드 '폰 준비'(권한·캡처 점검·버블 띄우기) 화면 주소. 앱 진입점이 공용 라우터보다 먼저 가로챈다. 설정 > 폰 > 폰 준비가 이 해시로 연다 | 구현(T19) |
| `AndroidBridge` (`@uma/platform`, `@uma/platform/android-bridge`) | `{ appVersion, os, capture, overlay, ocr, device }` | 앱(Capacitor 플러그인) ↔ 플랫폼 계약. `capture.{start, nextFrame, stop, isRunning, stats, onEnded}`, `overlay.{state, requestPermission, show, hide, setBadge, setExpanded, setClickThrough, setOpacity, post, onMessage, onState}`, `ocr.recognize`, `device.{permissions, requestNotifications, requestBatteryUnrestricted, openAppSettings, saveFile, notify}`. 그림·파일은 base64 | 구현(T19) |
| `@uma/platform/bridge`: `DesktopBridge`, `IPC`, `BRIDGE_ARG` | 계약 | Electron preload ↔ main. T17: `packaged`, `update.*`, `folders.*`, appVersion은 main `app.getVersion()`. T10b: `folderWatch.start(cb)`(`IPC.folderWatchStart`·`Stop`·`Files`). T04: `capture.{listSources, select, remembered, forget}`, `IPC.capture*` | 구현 |

### `@uma/storage` (T00 골격, 백업 ZIP T02, media T10)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `defineStore(def)` | `=> StoreDefinition<T>` | single(기본값)·keyed store 정의, 마이그레이션 체인 검사 | 구현 |
| `createStorage(backend)` | `=> Storage` | `register(defs)`(마이그레이션 실행), `single(def)`, `keyed(def)`, `dump`, `prepareRestore`·`commitRestore`·`restore`, `subscribe` | 구현 |
| `SingleStore<T>` / `KeyedStore<T>` | `{ get, set, update, reset, subscribe }` / `{ get, put, delete, list, clear, subscribe }` | store별 접근(소유 기능만 쓰기) | 구현 |
| `createIdbBackend(name?)`, `createMemoryBackend()` | `=> StorageBackend` | IndexedDB(고정 구조) / 테스트용 | 구현 |
| `migrateValue(def, value, from)`, `StoreVersionError` | | 버전 올리기(순수), 더 새 버전 거부 | 구현 |
| `storeBackupSlice(storage, { id, title, stores })` | `=> BackupSlice` | media 없는 기능의 기본 백업 | 구현 |
| `collectBackup(slices, { only? })` / `restoreBackup(slices, backup, { only? })` | `=> { manifest, payloads }` / `=> { restored, unknown }` | 기능별 BackupSlice 수집·분배(검증 후 교체) | 구현 |
| `exportBackup(slices, { only?, app?, now?, fileNamePrefix? })` / `importBackup(slices, file, { only? })` | `=> { blob, fileName, manifest }` / `=> RestoreReport` | 위 수집기 + ZIP 묶기·풀기 | 구현 |
| `packBackup(collected)` / `unpackBackup(file)`, `backupFileName(manifest, opts)`, `isSafeMediaPath(p)`, `BACKUP_LIMITS` | | ZIP 단계별(화면에서 확인을 받을 때 unpack → restoreBackup) | 구현 |
| `mediaOf(storage)` → `MediaStore` | `{ put(blob, { owner?, id?, createdAt? }) => MediaInfo, get(id), thumb(id), info(id), list(), retain(id, owner), release(id, owner) => removed, releaseOwners(prefix), gc(), subscribe }` | 사진 원본·썸네일(WebP)·정보, 소유자 참조(`'<기능>:<항목>'`, 멱등). 모두 놓으면 삭제. `createMediaStore(storage, { codec })`(테스트 주입), `MediaInfo`, `MediaError`, `thumbDimensions`, `MEDIA_STORES` | 구현(T10) |

> 기능 코드는 보통 `@uma/runtime`의 `persisted(def)`(single → 시그널)·`keyedStore(def)`로 쓴다. store 등록은 `startFeatures`가 `FeatureModule.storage`로 한다(직접 `registerStores` 호출 없음).

### `@uma/runtime` (T00)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `intents` | `IntentBus<IntentMap>` | `send(name, payload)`, `has(name)`. 받기는 `FeatureModule.intents` | 구현 |
| `navigate(path, { query?, replace? })`, `currentLocation`, `parseHash`, `formatHash`, `matchRoute`, `installRouter()` | 해시 라우터 | 새로고침·뒤로가기·딥링크 | 구현 |
| `persisted(def)` | `=> { value, loaded, set, update, reload }` | single store 시그널(같은 정의면 같은 객체). selectors.ts에서 공개 | 구현 |
| `keyedStore(def)` | `=> KeyedStore<T>` | keyed store 핸들 | 구현 |
| `lazyPage(loader)` | `=> ComponentType` | 화면 지연 로딩 | 구현 |
| `todayKst`, `startTodayClock()` | `ReadonlySignal<string>` | KST 오늘, 자정 갱신 | 구현 |
| `usePlatform()`, `getPlatform()`, `getStorage()`, `initRuntime()`, `onRuntimeReady()` | | 실행 환경 | 구현 |
| `ASSET_BASE`(`'assets'`), `DATA_BASE`(`'data'`) | 상수 | T01 산출물을 앱이 내보내는 상대 경로(`tools/vite-static`). `assetUrl(kind, id, size, ASSET_BASE)`, `fetchFromBaseUrl(DATA_BASE)` | 구현 |
| `features`, `startFeatures(modules)`, `validateFeatures(modules)`, `isAvailable(m, platform)`, `backupSlices()` | | 기능 시작·검사·백업 slice 목록 | 구현 |

### `@uma/data` (T01)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `createDataClient({ fetchJson, validate? })` | `=> DataClient` | 지연 로딩·캐시·zod 검증 로더. 실패는 캐시하지 않음. 기능은 직접 fetch하지 않고 이것만 쓴다 | 구현 |
| `client.load(key)` | `(key: DataFileKey) => Promise<…File>` | 고정 파일: `cards` `supports` `characters` `skillIndex` `skillDetails` `skillConditions` `inheritedSkills` `supportPerformance` `supportPerformanceDetail` `limitBreak` `affinity` `factorCatalog` `factorDetails` `competitions` `guidesManifest` `marginsIndex` `coursesIndex` `krJpOffset` `manifest`, 미래시(T14) `futureIncome` `futureBanners` `futureEvents` `gachaRules` | 구현 |
| `client.catalog()` | `=> Promise<CatalogView>` | 카드·서포트·캐릭터 뷰모델: `display{name,title,label,localized}`(한국어 우선, 없으면 일본어), `release`(resolveKrDate 결과), `card(id)`·`support(id)`·`character(id)`, `visibleCards/visibleSupports({ includeUpcoming, today? })`(출시·출시(추정)만. 보유 항목까지 보이려면 collection의 `listedCards`·`listedSupports`) | 구현 |
| `client.course(key)`, `client.margins(key)`, `client.guide(key)` | | 코스 형상 / 코스별 마신차(없으면 null, T06b: u-tools 효과 페이지가 있는 37코스) / 공략 본문 | 구현 |
| `client.guides(eventId?)` | `=> Promise<GuideFile[]>` | 공략 로더(T08): 매니페스트 순서로 본문을 읽음(eventId로 거름). 하나라도 실패하거나 매니페스트와 키가 다르면 실패 | 구현 |
| `client.trainingEvents(kind, id?)` | `('support' \| 'chara', id) => Promise<TrainingEventsFile \| null>`, `('common') => Promise<TrainingEventsCommonFile>` | **이벤트 데이터를 읽는 유일한 입구**(인벤 삭제 요청 시 실행 시 받기로 이 안에서만 바꾼다). 육성 이벤트(TRN-04, 한국어·인벤, T01b): 이벤트명(`nameKo`)·단계(`step`)·발생 조건·선택지(`kind: choice\|none\|condition`)·결과 분기(`outcomes[{when, rewards, raw}]`)·보상(스탯·체력·컨디션·스킬 Pt·힌트 `{skillId, hintLv, hintLvMax?, fix?}`·우정도·상태·연속 이벤트 종료), `jpRef`, `idCheck`, `attribution`(앱 안 출처 표기 필수: "이벤트 데이터: 인벤 우마무스메 DB"). 육성마 파일의 공통 이벤트는 `commonEventIds` → `trainingEvents('common')`. 자료 없는 카드는 null | 구현 |
| `findCourse(coursesIndex, { trackId, distance, ground })`, `coursesByTrack(coursesIndex)` | `=> 항목 \| null` / `Map<trackId, 항목[]>` | 경기장·거리·마장으로 코스 찾기(직접 입력 목표), 경기장별 코스 목록(T06) | 구현 |
| `fetchFromBaseUrl(base)` / `readFromDirectory(dir?)`(`@uma/data/node`) | `=> JsonFetcher` | 웹·렌더러용 / Node·테스트용 fetcher | 구현 |
| `resolveKrDate(dates, model?, { userAnchors? })` | `=> { date, estimated, source: 'kr'\|'model'\|'build-estimate'\|'none' }` | 한국 서버 기준 날짜(DOM-08). 사용자 보정 기준점 반영 | 구현 |
| `estimateKrDate`, `makeKrEstimator(model, { userAnchors? })`, `todayKst`, `isoToKstDate`, `isReleasedKr`, `isVisible`, `releaseState`, `mergeAnchors` | 순수 함수 | KST 날짜·격차 모델·출시 판정. 격차 모델 계산(`makeKrEstimator`·`mergeAnchors`)은 `@uma/domain/kr-release`에 있고 data는 같은 이름으로 다시 내보낸다(T01 후속)(`@uma/core` 날짜 유틸과 겹치면 T00이 이쪽을 재사용). `isVisible`·`releaseState`는 `@uma/domain/kr-release` 규칙을 따른다: 예상일이 7일 이상 지나고 krDate가 없으면 `'released-estimated'`(출시 추정, 미출시 포함이 꺼져도 보임) | 구현 |
| `DATA_FILES`, `schemaForPath(path)`, `DataLoadError` | | 경로 ↔ 스키마 대응, 오류 타입 | 구현 |
| (미래시) | | 별도 함수 없이 `client.load('futureIncome' \| 'futureBanners' \| 'futureEvents' \| 'gachaRules')`로 읽는다(T14) | 구현 |

### `@uma/assets` (T01)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `assetUrl(kind, id, size?, base?)` | `('cards'\|'supports', id, 32\|48\|72\|112?, string?) => string` | 이미지 경로(WebP). size 생략 = 원본, 32·48 → 96px, 72·112 → 224px 썸네일 | 구현 |
| `cardImage(id, size?)`, `supportImage(id, size?)`, `THUMB_SIZES`, `joinUrl` | | 같은 경로의 단축형 | 구현 |
| `orbTemplatePaths(kind)`, `parseOrbTemplates(meta, bin)` | | ORB 템플릿 파일 경로 / 복사 없는 Float32Array·Uint8Array 뷰 | 구현 |

### `@uma/ui` (T00)

05 문서 7장의 컴포넌트 + 대표 요소. 각 컴포넌트 props는 `packages/ui/README.md`와 `#/ui-gallery`가 기준이다. 상태: 구현

- 토큰·테마(`@uma/ui`와 `@uma/ui/tokens`): 이름 `COLOR_TOKENS`·`SCALE_TOKENS`·`DENSITY_TOKENS`·`cssVar(name)`, 참조 `color`·`space`·`radius`·`text`·`font.family.base`(의미 이름만), 테마 `THEMES`·`getTheme(id)`·`DEFAULT_THEME_ID`·`defineTheme`·`themeToCss`·`installTheme`, 글꼴 `FONTS`·`FONT_LICENSES`·`installFonts()`(SUIT, `@uma/ui` 루트에서만), 색 모드 `applyColorMode(mode)`, `ThemeProvider({ theme?, mode?, density? })`, `useDensity()`, `breakpoint`, `THUMB_SIZES`, CSS `@uma/ui/styles.css`(컴포넌트·셸 모양)
- 아이콘: `Icon`, 매핑 `ICON_SET`(`components/icon-set.ts`, 한 곳)
- 시스템 뒤로가기(T19): 앱이 `window`에 `new CustomEvent('uma:back', { cancelable: true })`를 보내면 떠 있는 층(Dialog·Drawer·Popover·명령 팔레트) 중 맨 위 하나를 ESC처럼 닫고 `preventDefault`로 처리했음을 알린다. 층이 없으면 그대로 둔다(안드로이드 `MainActivity`가 보낸다, 웹·데스크톱은 보내지 않음)
- 동작: `Button`, `IconButton`, `Input`, `SearchInput`, `Select`, `Checkbox`, `Switch`, `Field`, `Segmented`, `Tabs`, `Chip`·`ChipGroup`, `Badge`, `Kbd`, `Tooltip`, `HelpIcon`(ⓘ), `Popover`, `Picker`, `Pagination`·`pageItems`, `Collapsible`
- 층: `Dialog`(확인·선택기), `StepDialog`(단계형 대화상자: `steps`·`onClose('done'|'skip')`·`labels`, 첫 실행 둘러보기 — T00 APP-05), `Drawer`(상세 패널, `docked`: 넓은 화면에서 본문 옆 패널로 본문 폭을 줄임 — T02), `CommandPalette`·`filterCommands`, `toast`·`createToaster`·`Toaster`
- 표시: `Panel`, `PageHeader`, `Table`(정렬·선택 행·밀도), `ImageCard`·`LimitBreakMarks`, `Stat`·`StatRow`, `Skeleton`, `ProgressBar`(`tone`·`markers` 기준선), `EmptyState`, `Icon`(Lucide), `Chart`·`niceTicks`
- 대표 요소: `CourseRail`(코스 레일: `step`·`lineWidth`·`lineColor`·`tickHeight`·`minLabelSpacing`), `PedigreeLines`(혈통서 괄호선: `draw`·`gap`·`lineWidth`·`lineColor`)
- (T06) 상단 목표 칩 클래스 `.uma-shell-goal--button`·`--set`, 글자 유틸 `.uma-muted`·`.uma-strong`. `Field`·`Switch` 라벨 id는 마운트마다 고유(`useUniqueId`, 내부)
- `Table`의 `virtual`(가상 스크롤, `maxHeight`와 함께, 행 높이 균일·60행 이상에서 켜짐), `virtualWindow(total, scrollTop, viewport, rowHeight)` (T05, 구현)

## 2. 엔진 패키지

### `@uma/workers` (T03)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `createWorkerClient<Api>(factory, { hardCancelMs? })` | `=> { call(method, args, { onProgress, signal, transfer }), pending, terminate() }` | 요청 id·진행률·취소(응답 없으면 강제 종료 후 재생성)·오류 코드(`WorkerError.code`) | 구현 |
| `exposeWorker(handlers, self)` | 처리기 `(args, { signal, progress }) => 결과` | Worker 쪽 진입. `withTransfer(value, buffers)`로 결과 소유권 이전 | 구현 |
| `pool(name, factory, size?)`, `createPool(factory, size)`, `disposePool(name)` | `=> WorkerPool` | Worker 재사용 풀(이름별 하나, 쉬는 Worker 우선) | 구현 |
| `WorkerError`, `isAbort(e)`, `WorkerLike`, `ToWorker`·`FromWorker` | | 프로토콜 타입 | 구현 |
| `createTemplateLoader({ assetBase, fetch?, cache? })`, `cacheStorageBinCache()` | `.load(kind) => { templates, sha256, downloaded }` | ORB 템플릿 로딩: 메모리 + Cache Storage(binSha256), 재다운로드 없음 | 구현 |
| `@uma/workers/vision`: `visionWorker()`, `absoluteAssetBase(base)`, `VisionApi` | `call('matchOwnership' \| 'stitch' \| 'warmup', …)`(matchOwnership은 선택 `params: Partial<MatchParams>`, `stopAtUnreleased: { gameWidth }` → 결과 `cutAt`) | OpenCV.js 비전 Worker(앱 전체 하나). 진행률 `{ stage: 'engine' \| 'templates' \| 'match', done?, total? }` | 구현 |
| `@uma/workers/vision`: `frameAnalyzerClient(assetBase, signal?)`, `VisionApi.frame*`(`frameIngest`·`frameMatch`·`frameLimitBreaks`·`frameFactorCards`·`frameFactorNames`·`frameCrop`·`frameRelease`·`frameReset`), `FrameIngestArgs` | `@uma/capture` `FrameAnalyzerPort` 모양 | 실시간 인식(T04): ImageBitmap을 Worker로 이전, 판별·스크롤·LSH ORB·돌파·인자 카드는 Worker(OffscreenCanvas)에서. 프레임은 최근 3장만 | 구현(T04) |
| `@uma/workers/ocr`: `ocrEngine(assetBase)`, `disposeOcr()` | `=> OcrEngine` | tesseract.js + 동봉 kor 데이터(`assets/ocr/`), 인스턴스 재사용 | 구현 |
| `@uma/workers/ocr`: `setOcrProvider(provider: ((assetBase) => OcrEngine) \| null)`, `OcrProvider` | | 앱 주입(T19 결정): 앱 진입점이 넣은 공급자가 있으면 `ocrEngine()`이 그 엔진을 돌려준다(안드로이드 ML Kit). null이면 tesseract로 | 구현(T19) |
| `ENGINE_LICENSES` | `{ name, license, path }[]` | 동봉 엔진 라이선스(설정 > 정보) | 구현 |
| `@uma/workers/planner`: `plannerSearch(data, { dataVersion, request, mode: 'fast'\|'precise', budgetMs }, { onProgress, signal })`, `plannerBatch(data, args, opts)`, `plannerWorker()`, 타입 `PlannerRequest`·`PlannerData`·`PlannerProgress` | `=> SearchOutcome \| PreciseOutcome` | 가계도 탐색 Worker(T09, 앱 전체 하나). 카드·상성 데이터는 Worker마다 한 번만(`no-data`면 붙여 재전송). 정밀 탐색·재설계는 시간 조각으로 돌려 cancel을 받는다. 진행 메시지 = 중간 결과 | 구현(T09) |

### `@uma/vision` (T03, 인식기 추가 T04·T15·T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `FeatureMatcher` = `createOrbMatcher(cv, params?)` | `match(image, templates, { signal, onProgress, params }) => { groups: { x, y, hits: { id, count, ratio, x, y }[] }[], scale, keypoints }` | ORB 매칭(폭 1100, 특징점 6000~16000, kNN 0.72, RANSAC 4px, inlier 8·0.4, 35px 묶음). cv 주입, `resolveOpenCv(mod)` | 구현 |
| `photoMatchPlan(w, h)`, `photoMatchScale(w, h)`, `PHOTO_MAX_WIDTH`·`PHOTO_GAME_WIDTH`·`PHOTO_MAX_UPSCALE` | `=> { scale, width, height, gameWidth, params }` | 사진 등록 대조 배율: 게임 열 폭 min(폭, 높이×9/16)을 1000px로 키움(최대 3배), 세로 화면은 폭 1100 이하로만 축소. params = maxWidth·groupRadius | 구현 |
| `findUnreleasedBand(img, gameWidth)`, `cutAboveUnreleased(img, gameWidth)`, `UNRELEASED_BAND` | `=> y \| null` / `=> { image, cutAt }` | 육성 우마무스메 목록의 미해방 구분 띠(초록, 게임 열 폭 60% 이상·4줄) 찾기, 그 위만 남기기 | 구현 |
| `OcrEngine` = `createTesseractOcr({ createWorker, workerOptions })` | `recognize(image, { lang, rect?, psm?, signal }) => { text, lines: { text, confidence, bbox }[] }` | tesseract.js 어댑터 / ML Kit(T19)는 같은 계약 | 구현 |
| `createNativeOcr(port: NativeOcrPort)` | `=> OcrEngine`, `port.recognize({ bytes, rect? }) => { lines: { text, confidence?: 0~1, bbox }[] }` | 네이티브 OCR 어댑터(ML Kit, T19). RGBA는 BMP로 감싸 넘기고 신뢰도를 0~100으로(없으면 -1). lang·psm 무시, 요청은 차례로 | 구현(T19) |
| `stitch(inputs, opts)` / `planStitch` / `renderStitch` | `inputs: { image, crop }[] => { order, seams[{ cut }], draws, width, height, resultCrop, image } \| { ok: false, code, images? }` | 이어붙이기(640px 순서 → 원본 ±5px 정밀, 헤더·푸터 유지). `STITCH_ERROR_MESSAGES`. (T11 추가) `opts.order`(수동 순서)·`opts.cuts`(이음매별 잘라 낼 원본 높이, null = 자동) → `seams[k].manual` | 구현 |
| `matchOverlap`, `checkSequencePair`, `orderScreens`, `sampleScreen`, `groupByPosition` | | 하위 단계(현행 규칙) | 구현 |
| `RgbaImage`, `GrayImage`, `Rect`, `CropPercent`, `cropRect`, `toGray`, `cropRgba`, `resizeRgba`, `AbortError` | | 이미지 버퍼 유틸 | 구현 |
| `detectGameArea(img)`, `selectProfile(profiles, w, h)`, `classifyScreen(img, area, profile, { search? }) => { kind, layout }`(탐침 수 → 제자리 일치 수 → 순서), `probeMatches`, `regionStats`, `normRect`, `colorDistance` | | 게임 영역 자동 자르기·프로필·화면 종류 판별(T04) | 구현 |
| `readLimitBreak(img, art, spec)`, `readLimitBreakNear(img, art, spec, slack)`, `limitBreakFromMarks` | `=> { value: 0..4 \| null, marks }` | 서포트 돌파 마름모(T04) | 구현 |
| `createTracker(radius)`, `majorityVote(reads, key?)`, `scrollSample`, `estimateScroll(prev, cur)` | | 위치 추적·다수결(null 무시, 과반 없으면 conflict)·스크롤 이동량(T04) | 구현 `estimateScroll`는 소수 자리까지(등각 직선 맞춤, 완전히 맞으면 정수), `FrameInfo.scroll.dy`는 세로 축척으로 환산한다(스크롤마다 쌓이던 반올림 오차 제거). |
| `findFactorCards(img, list, columns)`, `findStarBands`, `countStars`, `factorColor`, `binarizeFactorName`, `isGold` | | 인자 카드(이름 영역·별·색, T04) | 구현 |
| `createPooledOrbMatcher(cv, params?)`, `createLshIndex(data, rows, opts?)`, `hamming` | `FeatureMatcher` | 실시간용 ORB(템플릿 LSH 색인, 위치 = homography 투영 중심). T03 `createOrbMatcher`는 그대로 | 구현 |
| `binarizeForOcr(img, targetHeight?)`, `binarizeWhitish(img, minValue?, maxSaturation?, targetHeight?)`(채도 높은 띠·단추 위 흰 글씨), `findColorBand(img, color, tolerance?, minFraction?, minRows?)`, `regionSignature(img)`, `signatureDiff`, `signatureMaxDiff`, `barFill(img, minSaturation?, minValue?)`, `meanColor(img)` | | 글자 영역 이진화(Otsu, 배경 흰색), 영역 서명(바뀐 때만 다시 읽기), 체력 막대 채움 %(T15, 밝고 채도 높은 열만: 실기기의 줄어든 칸은 어두운 갈색) | 변경 예정(T15) |
| `createFrameAnalyzer({ matcher, templates, keep? }) => FrameAnalyzer`, `FrameInfo`, `IngestOptions`, `MIN_GAME_WIDTH` | `ingest`·`match`·`limitBreaks`·`factorCards`·`factorNames`·`crop`·`release`·`reset({ keepCalibration? })` | 프레임 분석기(Worker·Node 공용, T04). 프로필은 `resolveProfile`, 위치 보정값은 같은 소스 동안 재사용 | 구현 보유 말 카드 대조는 게임 열 폭(min(영역 폭, 높이×9/16)) 기준으로 확대한다(넓은 화면). |
| `IngestOptions.areaCandidates` | `readonly NormRect[]` | 외부 게임 영역 후보(T19, 예: 검은 띠 없는 필러박스). 자동 자르기·전체 프레임과 같은 판정 점수로 겨루고, 이긴 영역은 같은 소스 동안 고정(연속 12프레임 실패 시 해제, 새 세션에서 해제, 재개는 유지). 넓은 화면 자체는 가로 기준점 레이아웃으로 처리한다(기둥 자르기 없음) | 구현 |
| `resolveProfile(profiles, w, h)`, `adaptRect(rect, anchor, from, to, anchorX?)`, `adaptLayout(layout, from, to)` | `=> ScreenProfile \| null` | 화면비 전체 커버(T04): `adapt` 프로필을 대상 비율로 기준점 계산(긴 화면: 폭 기준 + 세로 기준점, 넓은 화면: 높이 기준 + 가로 기준점), 그 비율에 맞는 프로필 화면은 예외로 앞에(맞지 않으면 기준점 레이아웃). `adapt`가 없으면 예전 `selectProfile` | 구현 |
| `searchProbe(img, area, probe, match, search?)`, `DEFAULT_PROBE_SEARCH`, `MAX_PROBE_SEARCH`, `findLandmark`, `calibrateLayout`, `applyCalibration`, `Calibration` | | 위치 오차 흡수: 탐침 주변 탐색(세로 ±2%·0.5%, 가로 ±1%, 탐침당 최대 45곳), 기준 띠로 배율·오프셋 보정(y' = s·y + o) | 구현 |

### `@uma/capture` (T04, 안드로이드 T19)

| 공개 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `FrameSource`, `Frame`, `ScreenKind`, `RecognitionEvent` … | `@uma/schema/capture` 재수출 | 창 캡처·화면 공유(`platform.capture`)·영상·이미지·안드로이드(T19) | 구현 |
| `createSampler(source, { fps, skipSimilar, threshold, keepAliveMs, signature })`, `rgbaSignature`, `signatureDistance`, `defaultSignature` | `=> { frames(), stats }` | 프레임 시각 기준 fps, 16×16 서명으로 비슷한 프레임 건너뜀(닫음) | 구현 |
| `arraySource(frames, opts)`, `imageFileSource(files)`, `videoFileSource(file, { fps })` | `=> FrameSource` | 메모리 RGBA / 이미지 / 녹화 영상(CAP-06, seek) | 구현 |
| `ScreenRecognizer` | `{ id, kinds: ScreenKind[], recognize(frame: AnalyzedFrame, ctx: RecognizerContext) => Promise<RecognitionEvent[]>, finish?(at) }` | 화면별 인식기 계약. `ctx = { analyzer: FrameAnalyzerPort, ocr, signal, options: { factorNames? } }` | 구현 `RecognizerContext.debug?(line)`: 진단 로그 한 줄(선택, 숫자·id만, 진단을 켰을 때만, 프레임당 `DEBUG_LINES_PER_FRAME`=60줄). |
| `createRecognizerRegistry()`, `recognizers`, `registerRecognizer(id, factory)`, `registerDefaultRecognizers(registry)` | | 등록(세션마다 factory로 새 인스턴스). 기본 3종: `ownershipRecognizer('cards'\|'supports')`, `factorRecognizer()` | 구현 |
| `createCapturePipeline({ source, analyzer, profiles, registry, ocr?, sampler?, recognizer?, manualArea?, onEvent, beforeIngest?, onFrame? })` | `=> { run(), pause(), resume(), stop(), paused, stats }` | 판별 → 인식기 → 사건. 한 번에 한 프레임 | 구현 `debug?: () => ((line) => void) \| null`(진단 로그, 기본 끔). |
| `FrameAnalyzerPort`, `localAnalyzer(analyzer)` | | 분석기 손잡이(Worker 클라이언트 / Node) | 구현 |
| `loadScreenProfiles(raw?)` | `=> ScreenProfile[]` | `profiles/default.json`(비율별 레이아웃 데이터, 실기기 보정: 갤럭시 폴드 접은·펼친 화면 실측) + `profiles/phone.json`(T19, `mergeProfiles`로 합침). raw를 주면 그것만 | 구현 |
| `mergeProfiles(base, extra)` | `=> ScreenProfile[]` | 같은 id는 base에 없는 화면 종류만 더하고(base가 이김), 새 id는 뒤에 붙인다 | 구현(T19) |
| `registerTrainingRecognizers(registry)`, `trainingHudRecognizer`, `trainingEventRecognizer`, `trainingHintRecognizer`, `trainingSkillsRecognizer`, `trainingStartRecognizer` | `=> off` | 육성 화면 인식기 5종 + 결과 인자(`factorRecognizer`) 등록(T15, T19 재사용). 프로필 `regions`에서 글자 영역을 읽고, HUD는 영역 서명이 바뀔 때만 OCR, 이벤트·힌트·스킬 줄은 표 2개가 같으면 그만 읽음. 시작 화면은 칸마다 ORB(3프레임) | 변경 예정(T15) |
| `loadPhoneProfiles()` | `=> ScreenProfile[]` | `profiles/phone.json`만: 18:9·20:9·21:9 전체 + 19.5:9(`portrait-tall`) 육성 화면(`training-*`). **좌표는 실기기 보정 전 추정치**. `loadScreenProfiles()`가 이미 합치므로 보통은 따로 부르지 않는다 | 구현(T19, 추정치) |
| `toFrameDiag(info)`, `diagText(diag, game?)`, `candidatesText(cs)`, `FrameDiag` (`@uma/capture`) | | 개발용 진단 한 줄(가져오기·육성 공용, T19가 import에서 옮김): 원본 → 게임 영역(비율) [자른 이유] · 화면 종류 · 프로필 · 크기 · 후보 탐침(#46) | 구현(T19) `frameLogLine(info, ms, game?)`: logcat·콘솔용 `UmaCapture frame …` 한 줄(화면 종류·프로필·크기·게임 영역과 출처 `FrameInfo.areaFrom`·ms·네이티브 영역·알림 보류). |
| `androidFrameSource(port: AndroidFramePort, { label?, timeoutMs?, decode? })` (`@uma/capture`, `@uma/capture/android`) | `=> AndroidFrameSource` (kind `'android'`, `FrameSource` + `gameArea() => { x, y, width, height, fullWidth, fullHeight, note? } \| null` 진단용 + `areaCandidates() => NormRect[]`(기본: 상태 표시줄 아래 안전 영역, 선택: 넓은 화면 가운데 기둥 — 파이프라인 `areaCandidates` 옵션용); `gameArea().held`(알림 겹침 보류 수)·`seq`(네이티브 프레임 번호)·`received`(받은 수)), `normalizeRect` | 네이티브가 축소·인코딩한 프레임을 `port.nextFrame({ afterSeq, timeoutMs })`로 당겨 온다(기본 디코드 `createImageBitmap`). `AndroidEncodedFrame { seq, at, width, height, mime, data: base64 \| bytes, area?, fullWidth?, fullHeight? }`(네이티브가 자른 게임 영역, T19). 네이티브 종료는 `port.onEnded` | 구현(T19) |
| `createNameDictionary(names)`, `factorKey`, `fixTrailingSymbol`, `cleanOcrText`, `editDistance`, `matchScore`, `alternativesOf`, `addRange`, `subtractRanges` | | 인자 이름 보정(○·◎·× 보존)·일치도·구간 도우미 | 구현 |

## 3. 계산 패키지 `@uma/domain` (하위 경로 export, 전부 순수 함수)

| 하위 경로 | 주요 공개 이름 | 소유 | 상태 |
|---|---|---|---|
| `domain/grades` | `requiredStars(from, to)`(1·4·7·10★, 5단계 이상 null), `boostFromStars(n)`, `startGrade(base, stars)`(A까지, S 유지), `startAptitudes(aptitudes, factors)`, `starTotals`, `GRADE_A`·`GRADE_LABELS`, 적성 키 `APTITUDE_KEYS`·`AptitudeKey`·`isAptitudeKey`·`APTITUDE_NAMES`·`aptitudeKeyOf(이름)`, `RedFactor`. `domain/goal`의 `boostFromStars`·`aptitudeWithFactors`·`GRADE_A`는 여기를 다시 내보낸다 | T09 | 구현 |
| `domain/kr-release`(격차 모델·보정, T01 후속) | `mergeAnchors(base, pairs?)`, `makeKrEstimator(model, pairs?) => (jpDate) => krDate`, `validateCalibrationPairs(pairs) => ('date'\|'order'\|'range'\|'duplicate'\|null)[]`, `makeKrCalibration(model, pairs) => KrCalibration { pairs, base, estimate, shift }`(잘못된 쌍은 무시, 최대 `MAX_CALIBRATION_PAIRS`=3), `calibrationDeltas(model, pairs)`(기본 모델 대비 일수), `calibrateDates(dates, cal)`(확정은 그대로, 빌드 예상일은 보정만큼 이동, 일본 날짜만 있으면 새로 추정), `estimateBasis(dates, cal) => 'confirmed'\|'model'\|'user'\|'none'`, `isIsoDate`, `CALIBRATION_OFFSET_RANGE` | T01 | 구현 |
| `domain/kr-release` | `releaseStatus(dates, today, graceDays?) => 'released'\|'released-estimated'\|'scheduled'\|'estimated'\|'unknown'`, `isListed(dates, { includeUpcoming, today, owned?, graceDays? })`(보유는 항상 보임), `isShownWhenUpcomingHidden(status)`, `RELEASE_GRACE_DAYS`(7) — DOM-08 표시 규칙(총괄 승인 2026-12-11) | T02 | 구현 |
| `domain/race` | `distanceType(m)`, `distanceTypeId(m)`, `isBasisDistance(m)`, `conditionStyle(pace)`(대도주 → 도주), `raceContext(race: RaceInput, overrides?) => RaceContext`(Competition을 그대로 받음, 0·null = 미확인, 금지 규칙 포함), `customRace(fields)`(금지 정책 상속 안 함), 타입 `RaceContext`·`RaceInput`·`Pace`·`RunningStyle` | T05 | 구현 |
| `domain/conditions` | `parseCondition(expr) => ConditionAst`(캐시), `conditionContext(race, pace)`, `evaluateCondition(ast, ctx)`, `judgeSkill(skill, race, pace) => SkillJudgement { verdict: 'ok'\|'dynamic'\|'ng'\|'banned', reason, matches, unknownKeys }`, `judgeWithContext`, `isSuitable(j)`, `STATIC_CONDITION_KEYS` | T05 | 구현 |
| `domain/event-rules` | `eventRules({ banned, banPolicy }) => EventRules`, `NO_RULES`, `isBanned(skill, rules)`, `banPolicyForbidsDebuff(policy)`(임시: 정책 이름), `classifyHarm(detail) => 'debuff'\|'penalty'\|null`, `normalizeRuleName` | T05 | 구현 |
| `domain/skills` | `buildSkillIndex(index, details?) => SkillIndex { all, byId, family, upper, lower, bySupport }`(항목에 `kind`·`harm`·`searchKey`), `families(items)`, `skillKind`, 문장화 `describeEffect`·`describeDuration`·`describeCondition`·`describeSkillGroups`(분기마다 `duration`·`cooldown`(거리 보정, 없으면 null)·조건 문장)·`conditionKeyLabel`, 정렬 `sortSkills(list, sort)`·`compareRecommended`·`guideNames` | T05 | 구현 |
| `domain/goal` | `buildGoalProfile(goal, data: GoalData, { valuator? }) => GoalProfile \| null`(판정 → 발동 구간 → 평가기 × 가중치 → 순위 → 등급 → 균형 규칙), `valuationOf(profile, id)`, `skillsByGrade`, `resolveTarget`, `targetCourseKey`, `unobtainableReason`, `toPace` / 평가기 `SkillValuator { id, label, measured, value(skill, ctx) => { value(마신 환산), confidence } \| null }`·`createMarginsValuator(margins)`·`createHeuristicValuator()`·`chainValuators(...)`(앞에서부터 값을 낸 것, `valueWithSource`)·`HEURISTIC`(회복 계수, 분야 판정용 효과 계수)·`HEURISTIC_BY_DISTANCE`(거리 구분별 효과 계수, T06b)·`HEURISTIC_LEGACY`(처음 단일 계수)·`HEURISTIC_PROFILE`(`'by-distance' \| 'legacy'` 스위치)·`heuristicCoefficients(distanceType, profile?)`·`EffectCoefficients`·`createHeuristicValuator({ profile? })`·`analyzeEffects`·`skillCategory`·`isLateAccel`·`conditionFitness`·`recoveryValue` / 코스 `analyzeCourse(course \| null, race)`·`phaseSpans`·`statProfile`·`estimateRecovery(distance, pace, stats?, mode?: 'normal'\|'extreme') => RecoveryEstimate { requiredPct(=conservePct), conservePct, spurtPct, conserveWindow, staminaDuel { eligible, threshold, coefficient }, conserveMode, … }`(모드는 `Goal.conserveMode`, 기본 평소 ×1.05)·`recoveryTiming(zones, recovery) => 'before'\|'inside'\|'after'\|null`·`CONSERVE`·`STAMINA_DUEL`·`STAMINA_SOFT_CAP`(비공식 계산기 기준 상수)·`effectiveStamina`·`displayStamina`(1200 초과 절반)·`staminaDuelCoefficient(distance)`·`REFERENCE_STATS`, `GoalData.referenceStats?`(공략 기준 스탯)·`GoalData.runnerSkillIds?`(목표 주자의 고유·진화 스킬 → 얻을 수 있음, 근거 `runner`) / 주자 추천 `suggestRunners(cards, { ground, distance, pace, guideRunnerIds? }, limit?) => RunnerSuggestion[]`·`runnerFit`·`targetAptitudeKeys`·`GoalData.guide?: GoalGuideInput`(GuideTargets 부분집합: 우선순위 → 순위·핵심, accelMin → 가속 프리셋, stats·staminaCut → 기준 스탯)·`guideReferenceStats(guide, distance)`·`staminaCutGapPct(stamina, cut, distance, pace)` / 온존 계산(GOAL-06) `simulateStamina(StaminaInput) => StaminaResult { maxHp, usableHp, conserveLineHp, finishLineHp, marginHp, reachPct, finishLinePct, finishRate, verdict: 'ample'\|'avoid'\|'finish'\|'short', safety, lastSpurt { rate, maxSpeedRate }, staminaDuel { eligible, rate, speedBonus, coefficient }, fullSpurt { eligible, rate }, recoveryHp, wastedRecoveryHp, debuffHp, temptationPct, positionAdjustments, secureLeads, correctedStats }`(무작위 '기대값'은 시드 고정 층화 표본 256회: 평균 HP, 가장 빠듯한 라인)·`correctStats`·`positionKeepDistanceCoef`·`RECOVERY_RATES`·`DEBUFF_RATES`·`STAMINA_SIM`(시뮬레이션 상수), `defaultBalanceRules(course, pace, recovery, { accelMin? })` / 구간 `conditionZones`·`skillZones`·`mergeSpans`·`intersectSpans`·`spanLength`·`ZONE_KEYS` / 균형 `evaluateBalance({ skillIds?, aptitudes?, factorStars? }, profile, rules?) => { ok, rules: RuleResult[], value(체감 적용 점수 합, 비교용·실제 마신 아님), rawValue }`·`defaultBalanceRules`·`boostFromStars`·`aptitudeWithFactors`(DOM-02, T09가 grades로 옮길 예정)·`GRADE_A` | T06 | 구현 |
| `domain/guides` | `guideItems(guides) => GuideItem[]`(공략 → 칸: 주자 공략 + 주자 없는 각질 공략), `itemTargets(item, { profile }?) => GuideTargets`(주자 > 그룹 병합), `guideTargetsFor(guides, goal: { target, pace, runnerCardId }, { profile }?: GuideTargetsOptions) => GuideTargets \| null`(profile(GoalProfile)을 주면 분류 참조를 펼침, 없으면 `pendingCategories`에 남김), 본육성 편성 → 덱 6칸 `presetMainDeck(preset, owned) => { slots, missing }`(보유 먼저, 미보유는 첫 장만 대여 칸 — GDE-03), 분류 펼치기 `expandCategory(category, profile, limit = CATEGORY_LIMIT(3))`·`expandSkillRefs(refs, profile?) => { ids, pending }`(heal = 분류 recovery, early-accel = 분류 acceleration이고 발동 구간이 초반 0~1/6과 겹침, 프로필 순서·적합한 것만), `hasTargets`, `STAT_KEYS`, 타입 `GuideItem`·`GuideTargets`·`GuideStatKey`. 공략 데이터는 `@uma/data`의 `client.guides(eventId?)`로 읽어 넘긴다 | T08 | 구현 |
| `domain/support-perf` | `stepOf(rarity, lb, basis)`(R·SR 풀돌, SSR 미입력 0돌, `'max'`면 4), `levelOf(table, rarity, lb, basis)`, `effectAt(card, metric, step)`, `effectAtLevel`, `peerMaxima(cards)`(같은 등급·유형 풀돌 최댓값), `relativePerformance(card, step, maxima)`·`performanceScores`, `PERF_GROUPS`(hint·pt·training), 타입 `PerfCard`·`PerfBasis`(`'mine'\|'max'`)·`LimitBreakStep` | T07 | 구현 |
| `domain/deck` | `designFactorDeck(input, profile) => FactorDeckResult`(slots 6칸·카드별 gains·`coverage { targets[{ skillId, grade, must, status: deck\|body\|owned\|rental\|inherit, cards }], covered, ratio, byStatus }`·`targets`), `balancedDeck(candidates, skills, opts)`(현행 다중 시작 탐욕 일반화: `DeckSkill.core`가 있으면 핵심 카드 `CORE_STARTS`장도 시작점, 결과는 필수 → 핵심 확보 → 합계 순, 대여 1칸, 같은 유형 1/(1+0.35n), 고정 카드, 경로 계수, 같은 분야 체감, 스탯 보정), `buildCandidates`, `goalSkillValues(profile, eligible, { upper?, upperShare?, core? })`·`DECK_CORE`(0.2·40개·boost 4)·`UPPER_SHARE`(0.5)·`upperShareFor(index, discount)`(수완가 등 할인이면 `domain/budget` 구입 비용 비율로 올림)·`ASSUMED_HINT_LV`, `DesignInput.discount`(상태 할인 %)·`core`·`guidePriority`(공략 우선순위 → 덱 핵심 대상)·`priorityTargets(priority, index, eligible)`(금색 → 하위 흰 스킬)·`PRIORITY_TAIL`, `FactorDeckResult.requiredStatus`·`requiredStatusOf(must, profile, coverage, eligible, excluded?)`·`RequiredState`(banned·mismatch·unique·upper·덱 상태, DECK-07), `fixedSkillValues`·`fixedScore`·`LEGACY_WEIGHTS`(현행 1000/60/40), `coverageReport`, `extraCandidates`(DECK-09), `acquisition`·`mainDeckWarnings`·`factorBenefit`·`routeDelta(current, next, relevant, order?, limit=12)`(편성 증감)(DECK-05·10), `supportSkills`, `BALANCED_WEIGHTS` | T07 | 구현 |
| `domain/affinity` | `buildAffinityIndex({ items }) => AffinityIndex { known, pair, triple, score }`(쌍은 미리, 3인은 처음 물을 때 계산), `treeAffinity(charAt, index, root?) => AffinityBreakdown { base, complete, knownTerms, terms }`(루트 기준 7항, 빈칸·데이터 없음은 미확정), `baseAffinity(chars7, index)`, `AFFINITY_TERMS`, `termIndices(root)` | T09 | 구현 |
| `domain/lineage` | 트리 `depthOf`·`parentsOf`·`childOf`·`siblingOf`·`sixSources`·`branchIndices`·`isInBranch`·`hasAncestor`·`branchOf`·`slotPath`·`LineageCard` / 목표 `raceTypes(race)`·`CLASSIC_TARGET`·`trainingTargets`·`farmingTargets`·`starsNeeded`·`classicNeeds`·`allocateFactors`·`canFarm`·`preparationAdvice`·`LineageRace` / 초안 `DraftNode`·`fillDraft`·`emptyNode`·`sanitizeNode`·`POSITION_MODES` / 제약 `normalizeConstraints`·`matchConstraints(keys, constraints, complete)`·`designLocks`·`rentalConflict`·`individualKey`·`individualIdOf`·`nodeKey` / 대여 `normalizeRental(record, card)`·`rentalIndices`·`RentalRecord` / 보유 `validateTrainingOwnership`·`borrowedBy`·`rentalStage` / 윗세대 `buildLineage(input) => { plan: LineagePlan } \| { error }`·`foundationFactorAssignments`·`sourceFactors`·`IndividualSource`·`TopEntry` / 평가 `evaluateTree(draft, ctx) => TreeEvaluation { nodes, warnings, rentalStages, stages, hidden }`·`geneReference` / 편집 `moveNode`·`copyBranch`·`swapBranches`·`draftFromPlan`·`pinCandidate`·`isRentalPosition` / 추천 `recommendSlot(draft, index, candidates, ctx)`(그 후보 때문에 새로 생긴 경고만 위반) / 오류 `LineageError`·`LineageFailure { code, index?, name? }`·`asFailure` | T09 | 구현 |
| `domain/lineage-search` | 빠른 탐색 `searchPlans(input: SearchInput) => SearchOutcome { alternatives: Alternative[], interrupted, error, scope }`(빔 40·검증 300·대안 3, `DEFAULT_LIMITS`), `compareAlternatives`·`altScore`·`topAffinity`·`validPedigree` / 정밀 `preciseSearch(input, { budgetMs, now, cancelled }) => Generator<PreciseOutcome \| null, PreciseOutcome>`(빠른 결과 → 분기한정, null은 양보 지점), `runToEnd(gen)` / 재설계 `candidateBatch(base, draft, index, cardIds, editBase, opts)` / 필수 계승기 `resolveRequired`·`mergeInheritedSkills`·`REQUIRED_MAX`·`PARENT_PIN_MAX` / 목적 함수 `buildObjective({ weights, runner, race, output, targets, isOwned, affinity?, pool? })`(→ `scale: SkillScale { deliverable, undeliverable, ceiling }`, `ObjectiveScore.parts { affinity, skill(상한 대비), skillRaw(전체 대비), red, newTrainings }`)·`OBJECTIVE_PRESETS`(affinity = 상성만·현행, skill·balanced는 상성 가중치 0)·`AFFINITY_ONLY`·`AFFINITY_TIEBREAK` / 계승 확률 `sourceChance(entry, slot, target, factor?)`·`affinityFactor(affinity, slot)`·`slotAffinity(top, slot, index)`·`AFFINITY_REF`·`STAR_CHANCE`(한섭 미검증) / 상한 `skillScale(targets, runner, pool?, affinity?)`·`objectivePool(cards, individuals, runner)` / `skillCoverage(top, targets, affinity?)`·`newTrainingSlots`·`TargetSkill` / 실제 개체 `toIndividualSource(FactorIndividual, FactorCatalog)` | T09 | 구현 |
| `domain/factors` | 사전 `buildFactorCatalog({ skills, details, catalog }) => FactorCatalog { get(name), skill(id), names(), entries() }`·`normalizeFactorName`·`categoryFromData`·`BLUE_FACTORS`·`RED_FACTORS` / 입력 `parseFactorText(text, opts)`·`splitStars`·`suggestFactorName(row, catalog)`(exact·trimmed·fuzzy 후보, 확인 해제)·`closestFactorName`·`editDistance`·`mergeFactors(rows, catalog)`(한 개체 안) / 판정 `classifyFactor(row, catalog, ctx)`·`aptitudeFit`·`factorCourseFit`·`evaluateIndividual(ind, { catalog, ctx, criteria }) => FactorEvaluation { rows, summary, counts, skills, hidden, status: 'pass'\|'fail'\|'pending', reasons }`·`compareIndividuals(evals)` / 컨텍스트 `factorContextFromProfile(profile \| null)`·`NO_GOAL_CONTEXT`(FactorContext = race·style·judge) / 점수 `goalScore(rows, profile, catalog, { weights?, tuning?, guideStats? }?) => GoalScore { score 0~100, parts(skills·aptitude·stats·unique), contributions, missingAptitudes, statSource: 'guide'\|'course', statWeights }`(guideStats = 목표에 맞는 공략의 목표 스탯, 없으면 코스 추정)·`statWeightsFor(profile, guideStats?)`·`SCORE_WEIGHTS`(55/20/15/10)·`SCORE_TUNING`(skillTopN 6 등)·`ScoreTuning`·`fillOf`·`goalAptitudes` / 문장 `describeRowReason`·`describeReason`·`FACTOR_CATEGORY_LABELS`·`FACTOR_STATUS_LABELS`·`FACTOR_ROW_STATUS_LABELS` | T12 | 변경 예정(PR) |
| `domain/budget` | 해석 `parsePurchaseScreen(text \| lines, skills \| NameDictionary) => PurchaseRead[]`(한 줄 여러 스킬·아래 줄 숫자 분배, 같은 이름은 `options`)·`buildNameDictionary`·`normalizeSkillName`·`joinOcrRows(ocrLines)`(2열 조각을 가로줄로) / 비용 `hintCost(base, hintLv, discount)`·`purchaseCost(self, lower[], discount)`(상위 단계 = 자기 + 아직 사지 않은 하위)·`costCheck`·`HINT_DISCOUNT`·`STATUS_DISCOUNTS`·`MAX_POINTS` / 준비 `prepareCandidates(rows: BudgetRow[], { skills, profile, discount }) => Candidate[]`(가치 = 목표 프로필 score, 습득 같은 계열 차감, 제외 사유 `ExcludeReason` 코드, `recoveryPct`는 회복 제약에 셈하는 양으로 발동 시점 'after'면 0·`recoveryTiming` 함께, `countedRecovery`)·`autoCost(rows: Pick<BudgetRow, skillId·hintLv·owned>[], T15 힌트 표도 사용)` / 배분 `optimizeBudget(items, points, BalanceTargets \| null, priority?: string[]) => { ok, items, cost, value, remaining, excluded, why: PickReason('required'\|'recovery'\|'acceleration'\|'guide'\|'value'), balance, balanceMet } \| { ok: false, error: OptimizeError }`(계열 배타 MCKP: 필수 → 균형 → 공략 우선순위(사전식, 최대 50개) → 가치. 균형·우선순위 없으면 현행과 동일) / 묶음 `planBudget(rows, points, { skills, profile, discount, balance, priority }) => { candidates, result, report: BalanceResult }`·`balanceTargets(profile, ownedIds)`·`ownedSkillIds` | T13 | 구현 |
| `domain/income` | `expandIncome(data, state, {from,to}, resolve) => IncomeEntry[]`(기간 (from, to], `IncomeEntry.rankBased`), `sumIncome`, `incomeByCategory`, `incomeTimeline`, `ruleDates(rule, from, to)`, `resolveReward(spec, state, tables, date, packages)`, `rankFor`, `rewardDependsOnRank`, `conditionMet`, 구매 일정 `PurchaseEntry`·`purchaseDates`·`entryActive`·`legacyPurchases`·`LegacyPurchases`·`PACKAGE_IDS`, `futureDateResolver(estimate?)`, `addRes`·`subRes`·`isZero`·`ZERO`·`RESOURCE_KEYS`, `IncomeState`(`purchases: PurchaseEntry[]`, 선택 `purchaseAnchor` = 시작일 없는 기간형 패키지의 주기 기준일)·`DEFAULT_INCOME_STATE`, 날짜 `addDays`·`diffDays`·`dayNumber` | T14 | 구현 |
| `domain/gacha` | `GachaModel`(`exactModel`, `monteCarloModel(runs, seed)`), `exactPullDistribution(rule, copies)`·`monteCarloPullDistribution` → `{cdf, mean, median, p90, max}`, `successProbability(dist, pulls)`, `pullsFromBudget`, `copiesNeeded`, `planOdds`, `allocationTable`, `seededRandom` | T14 | 구현 |
| `domain/future-plan` | `projectBalances(base, holdings, banners, plans, income, opts) => BannerProjection[]`, `plannedJewels`, `summarizePlan`, `balanceSeries`, `projectionOptions(rules)`, `BannerPlan`(선택 `ownedLimitBreak`)·`EMPTY_PLAN`·`PlanBanner`(선택 `targets`·`note`) | T14 | 구현 |
| `domain/training` | 세션(이벤트 소싱) `replay(entries, { events?, skills? }) => TrainingState`, `reduce(log, entry, ctx) => { log, state }`, `compactLog`(같은 key 자동 기록 = 갱신), `nextSeq`, `latestTurn`, 기록 `TrainingEntry`(자동: hud·event·hint·skill-seen·deck-seen·factor / 사용자: deck·reject·restore·set-hint·mark-event·assign-event·assign-hint·set-turn·end), `entryFromRecognition(e)`(인식 사건 → 기록), `TrainingDeck`·`EMPTY_DECK` / 대조 `buildEventIndex({ supports, chara?, common? })`·`matchEventTitle`(오타·잘림·한글만 재대조)·`buildSkillDictionary`(○·◎ 구분)·`summarizeChoice`·`eventHints` / 표시 `remainingEvents`·`hintRows(state, skills, { tiers?, discount?, owned? })`(필요 Pt = domain/budget `autoCost`·`hintCost`)·`hintsForBudget`·`timeline`·`inferAction`·`statProgress` / 글자 `parseTrainingDate(text, prevTurn?)`·`parseMood`·`parseHintText`·`parseNumber`·`textKey`·`similarity`·`fixGradeSymbol`·`STAT_KEYS`·`MOOD_LABELS` | T15 | 변경 예정(T15) |

## 4. intent (기능 간 요청)

| intent | 입력 | 출력 | 받는 기능 | 상태 |
|---|---|---|---|---|
| `goal.setSkillRequired` | `{ goalId, skillId, required: boolean }` | `void` | goal | 구현(T05 SKL-03, 계약 변경: 추가). 켜면 필수에 넣고 제외에서 뺌, 끄면 필수에서만 뺌. 없는 goalId는 IntentError. 보내는 쪽: skills |
| `goal.setActive` | `{ goalId } \| { race: GoalTarget, pace?, name?, required?: string[] }` | `void` | goal | 구현(T06). `race`는 같은 대상(각질을 주면 각질까지) 목표가 있으면 전환하고 `required`를 필수에 더함, 없으면 새로 만듦. 없는 goalId는 IntentError |
| `collection.applyOwnership` | `{ cards: string[], supports: { id, limitBreak }[] }` | `{ added, changed }` | collection | 구현(타입) |

> `applyOwnership` 병합 규칙(총괄 확정): 합집합이라 기존 보유를 지우지 않는다. `limitBreak`가 숫자면 기존 값과 비교해 큰 값을 남긴다(게임에서 돌파는 줄지 않음). `null`은 "돌파 모름"이다. 이미 보유한 카드면 기존 돌파를 그대로 두고, 새 카드면 돌파를 `null`(미입력)로 저장한다. 화면은 미입력 표시를 하고, 계산은 0돌로 본다. 사용자가 보유 화면에서 직접 고친 값은 그대로 덮어쓴다(이 intent와 별개).

| `imports.openWithImages` | `{ images: MediaId[] }` | `void` | imports(T03, `#/import/photo`로 이동, media를 `imports:<사진 id>`로 retain·사용 후 release) | 구현 |
| `factors.addIndividual` | `{ images?: MediaId[], factors?: FactorEntryInput[], source, name? }` | `{ individualId }` | factors | 변경 예정(T12 PR). 확인 전 개체를 만들고 사진을 `factors:<id>`로 retain, 이름은 사전 후보로만 보정. 화면 이동 없음(편집기 `#/factors/<id>`). 없는 사진은 IntentError |
| `receipts.openWithImages` | `{ images: MediaId[], returnTo? }` | `{ composite?: MediaId }` | receipts(T11, `#/receipts`로 이동, media를 `receipts:<작업 id>`로 retain. **결과 Promise는 사용자가 [보내기]·[돌아가기]를 누를 때 끝난다(총괄 확정, 보내는 쪽은 await하지 않아도 된다)**: [보내기] = `{ composite }`, [돌아가기]·삭제 = `{}`. 앱 재시작 뒤 [보내기]는 `returnTo?receiptComposite=<id>`로 이동. 합성본은 작업이 소유하니 받는 쪽이 retain) | 구현 |
| `skillBudget.importCandidates` | `{ hints: { skillId, hintLv }[], owned?: string[], points?: number, mode?: 'merge' \| 'replace', open?: boolean }` | `{ added, updated, unknown: string[] }` | skill-budget | 구현(T13, 계약 변경). `hintLv` = 누적 힌트 레벨(T01b 이벤트 보상 "힌트 LV+n"의 합, 0~5). 힌트 행은 확인된 행으로 들어가고 비용은 힌트 Lv·상태 할인으로 계산. 같은 스킬은 큰 Lv. `owned`는 습득 표시(상위 단계 비용에서 하위 빠짐), `points`는 보유 Pt, `replace`는 기존 후보를 비움, `open: false`면 화면 이동 없음(추천은 `budgetPlan`). `unknown` = 데이터에 없거나 구입 불가(비용 없음) id |
| `stamina.open` | `{ fromGoal?: boolean }` | `void` | stamina | 구현(T06, GOAL-06). `#/stamina`로 이동하고 `fromGoal`이면 현재 목표의 코스·각질·마장·기준 스태미나·근성·온존 모드로 입력을 채움. 보내는 쪽: goal(목표 화면 '온존 계산 열기') |
| `deck.designFor` | `{ cardId, targetSkills?: string[], mainDeck?: (string \| null)[] }` | `void` | deck | 구현(T07). 인자작 대상 = cardId, targetSkills는 필수로 설계, 직접 고정한 카드는 비우고 `#/deck`으로 이동. `mainDeck`(T08, GDE-03): 본육성 덱 제안 6칸(5 = 대여). 덱의 본육성 덱이 비어 있을 때만 적용(`mainDeckFromIntent`). 보내는 쪽: guides(T08, 처리기가 없으면 버튼 숨김), planner(T09, 결과의 '새로 육성할 개체' → 목표 흰 인자 스킬을 targetSkills로) |

## 5. 공개 시그널·selector (읽기 전용)

> **규칙(총괄 결정)**
> - 각 기능은 `package.json`의 `exports["./selectors"]`(`src/selectors.ts`)로만 상태를 공개한다. 다른 기능은 `import { … } from '@uma/feature-<id>/selectors'`로만 읽는다.
> - selectors는 읽기 전용 시그널(`computed`)·순수 함수만 내보내고 store 쓰기는 금지한다. 바꾸려면 intent를 보낸다.
> - 위반은 `pnpm lint`가 잡는다(dependency-cruiser + ESLint).
> - 구현 예: `@uma/feature-shell/selectors`의 `appSettings`, `includeUnreleased`(T00, 구현)
> - `@uma/feature-shell/selectors`의 한국 서버 일정 보정(DOM-08, T01 후속, 구현): `krCalibration`(`ReadonlySignal<KrCalibration \| null>`, 보정이 없으면 null), `krDates(dates)`(보정 반영 날짜. 출시 판정·예상일 표시에 넘긴다), `krBasis(dates)`(툴팁 근거). 보정값은 store `shell.krCalibration`(설정 백업에 포함). 쓰는 곳: collection `listedCards`·`listedSupports`·출시(추정) 배지, deck 후보, future `dateResolver`

| 이름 | 타입 | 소유 | 상태 |
|---|---|---|---|
| `skillBookmarks`, `requiredSkills` | `ReadonlySignal<ReadonlySet<string>>`(`@uma/feature-skills/selectors`). **현재 목표 기준**(SKL-03): 목표가 있으면 필수 = 목표의 `adjustments.required`, 북마크 = 목표별. 없으면 도감 기본 세트 | skills(T05) | 구현 |
| `ownership` (`@uma/feature-collection/selectors`) | `{ hasCard(id), hasSupport(id), supportLB(id), level(id), all() => { cards: Set, ssr: Map }, ready: ReadonlySignal<boolean> }`(ready는 처음 읽을 때 카탈로그를 불러오고, collection setup이 앱 시작 때 미리 불러온다), 별명 `cardAliases(id) => readonly string[]`·`CARD_ALIASES`(Picker keywords용, COL-05), 목록 `listedCards(catalog, { includeUpcoming, today? })`·`listedSupports(...)`(출시·출시(추정) + **보유한 항목은 항상**, DOM-08. `catalog.visibleCards/visibleSupports` 대신 쓴다) | collection(T02) | 구현 |
| `activeGoalProfile`, `goalProfileStatus`(`'none'\|'loading'\|'ready'\|'error'`), `goalList`(`{ id, name, active }[]`), `activeGoalAdjustments`(`{ goalId, adjustments } \| null`, 저장값을 바로 읽음. T05 SKL-03) | `ReadonlySignal`(`@uma/feature-goal/selectors`). 프로필은 목표 전환 직후·계산 중 `null` | goal(T06) | 구현 |
| `activeGuideTargets`(`ReadonlySignal<GuideTargets \| null>`), `guideTargetsFor(guides, goal)`·`hasTargets`·`STAT_KEYS`(`domain/guides` 다시 내보내기) — `GuideTargets { guideKey, itemId, stats: { speed, stamina, power, guts, wit: number \| null }, staminaCut: number \| null, accelMin: number \| null, prioritizedSkillIds: string[], prioritySource: 'guide' \| 'lists', pendingCategories: GuideSkillCategory[] }`(activeGuideTargets는 현재 목표 프로필로 분류 참조를 펼침) | `@uma/feature-guides/selectors`. 현재 목표(대회·각질·주자)에 맞는 공략 값. 맞는 공략이 없거나 목표 계산 중이면 null, 공략이 정하지 않은 값은 null(기존 계산 사용). 읽는 쪽: T07·T12·T13. 목표(T06)는 순환을 피해 이 selector 대신 `domain/guides`의 `guideTargetsFor` + `client.guides()`를 쓴다 | guides(T08) | 구현 |
| `factorIndividuals` (`@uma/feature-factors/selectors`) | `{ list: ReadonlySignal<FactorIndividual[]>, ready, byId(id), scored(profile) => ScoredIndividual[] { individual, evaluation, score }(점수 내림차순, 사용자 판정 기준 미적용, 능력치는 목표에 맞는 공략의 목표 스탯 → 없으면 코스 추정), active: ReadonlySignal<ScoredIndividual[]> }` | factors(T12) | 변경 예정(PR) |
| `budgetPlan` (`@uma/feature-skill-budget/selectors`) | `ReadonlySignal<BudgetPlanSummary \| null>` 읽기 전용 computed: `{ goalId, points, error: OptimizeError \| null, picks: { skillId, name, cost, why: 'required'\|'recovery'\|'acceleration'\|'guide'\|'value' }[], cost, remaining, balance: { kind: 'recovery'\|'acceleration', required, actual, met }[], balanceMet, excluded }`. 스킬 데이터를 아직 불러오지 않았으면 null(intent를 보내면 불러옴) | skill-budget(T13) | 구현 |
| `deckSelection` (`@uma/feature-deck/selectors`), `deckSelectionOf(state)` | `ReadonlySignal<DeckSelection \| null>`: `{ trainee: string \| null(계획 카드 ?? 인자작 대상), mainDeck: (string \| null)[6](5 = 대여), factorDeck: (string \| null)[6](고정 칸) }`. 저장소를 읽기 전 null. 추천 결과는 공개하지 않음 | deck(T07, 추가 T15) | 구현 |
| `plannerTrainings` (`@uma/feature-planner/selectors`), `plannerTrainingsOf(state)` | `ReadonlySignal<readonly PlannerTraining[]>`: 지금 초안에서 대상 카드와 부모가 하나라도 있는 육성 단계 `{ index, depth, trainee, parents: [id \| null, id \| null] }`(최종 주자부터, #0 칸이 비면 목표 주자 `runnerId`). 읽기 전 [] | planner(T09, 추가 T15) | 구현 |
| `screenCount` | `ReadonlySignal<number>` | screens(T10) | 구현 |
| `futureEvents.upcoming`, `futureEvents.competitions` | `ReadonlySignal<{ event: FutureEvent, date, estimated }[]>`(한국 날짜순, 오늘 이후 / 그중 CM·LOH) | future(T14) | 구현 |
| `liveStatus` (`@uma/feature-import/selectors`) | `ReadonlySignal<LiveStatus { running, paused, screen: 화면 이름, counts: { cards, supports, factors }, frames, diag: string \| null }>` — 안드로이드 패널 가져오기 카드용. diag는 '개발 중 기능'일 때만(게임 영역·자른 이유·프로필·후보별 탐침 맞은 수) | imports(T04, T19가 추가) | 구현(T19) |
| `liveFound` (`@uma/feature-import/selectors`) | `ReadonlySignal<{ running: boolean, count: number }>` — 실시간 인식 중인지, 검토 목록 종류 수(육성 카드 + 서포트 + 인자) | imports(T04, T19가 추가) | 구현(T19) |
| `mountTrainingOverlay(root, platform, { subscribe? })` (`@uma/feature-training/overlay`) | 오버레이 진입점. `subscribe(page, cb) => off`를 주면 BroadcastChannel 대신 그것으로 받는다(안드로이드 패널, T19 추가) | training(T15) | 구현(T19 추가) |

## 6. 앱 `@uma/extension` (T16, 크롬 확장)

> 다른 패키지가 import하지 않는 앱이다. 공유 계약은 바꾸지 않았고 `@uma/core`(`normalizeText`, `kstDate`), `@uma/data/generated/factor-catalog.json`, `@uma/schema/data`(`FactorCatalogFile`), `@uma/ui`(컴포넌트·`themeToCss`)만 쓴다. 엔진은 앱 안(`src/engine`)에 두고 fixture 테스트를 붙였다.

| 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| `parseFriendList(root, base?)` | `=> { items: { record, node }[], failed }` | 인벤 친구 목록 DOM → `FriendRecord`(닉네임·친구코드는 읽지 않음) | 구현 |
| `summarizeFriend(record, classify, scope)` | `=> FriendSummary` | 흰인자·공통 스킬 종류 수, 분류별 집계(`'main' \| 'total'`) | 구현 |
| `matchesFriend(summary, settings, since)` | `=> boolean` | 흰인자·스킬·GⅠ·기간·청적인자 조건. 미확인은 통과하지 않음 | 구현 |
| `recentCutoff(now?, months = 2)` | `=> 'YYYY-MM-DD'` | KST 달력 기준 최근 기간 시작일 | 구현 |
| `createClassifier(catalog)` | `=> (name, kind) => string` | 인자 분류 사전으로 기타 인자 세부 분류(히든·각성·유전자) | 구현 |
| 저장 키 `umaFriendFilter.v1` | `chrome.storage.local` | 조건만 저장(`sanitizeSettings`로 검증) | 구현 |

## 7. 앱 `@uma/android` (T19, 안드로이드)

> 다른 패키지가 import하지 않는 앱이다. 공유 계약은 바꾸지 않았다(`Platform`에 필드 추가 없음). `apps/android/README.md`에 빌드·설치·확인 순서가 있다.

| 이름 | 형태 | 설명 | 상태 |
|---|---|---|---|
| Capacitor 플러그인 `ScreenCapture` | `start(opts) => { started }`, `nextFrame({ afterSeq, timeoutMs }) => { frame? }`, `stop()`, `isRunning()`, `stats()`(frames·black·held·published·requests·delivered — 뒤에서 처리 멈춤 진단), 이벤트 `ended { reason }` | MediaProjection + 포그라운드 서비스(type mediaProjection). 축소 VirtualDisplay → 16×16 서명으로 건너뜀 → JPEG/PNG base64(메모리 한 장) | 구현(1단계) |
| Capacitor 플러그인 `Overlay` | `state()`, `requestPermission()`, `show()`, `hide()`, `setBadge({ text })`, `setExpanded({ expanded })`, `setClickThrough({ on })`, `setOpacity({ opacity })`, `post({ message })`, 이벤트 `message { message }`·`state` | 버블 + 접이식 패널 WebView(`overlay.html`, `https://appassets.androidplatform.net` 출처만, 이동·외부 요청 차단) | 구현(1단계) |
| Capacitor 플러그인 `NativeOcr` | `recognize({ data, rect? }) => { lines }` | ML Kit 한국어(번들 모델) | 구현(1단계) |
| Capacitor 플러그인 `UmaDevice` | `info()`, `permissions()`, `requestNotifications()`, `requestBatteryUnrestricted()`, `openAppSettings()`, `saveFile({ name, mime, data })`, `notify({ title, body? })`, `vibrate({ ms })`(버블 알림 '진동', VIBRATE 일반 권한) | 권한·설정·파일 저장·알림 | 구현(1단계) |
| 패널 메시지(`src/overlay/protocol.ts`) | 앱 → 패널 `data { page, data }`, 네이티브 → 패널 `state { open, clickThrough }`, 패널 → 네이티브 `close`·`click-through { on }`·`collapse`·`open-app`, 패널 → 앱 `ready` | 패널은 `mountTrainingOverlay(root, platform, { subscribe })`로 T15 오버레이를 그린다 | 구현(2단계) |
| 버블 알림(`src/bubble.ts`) | `wireBubble(bridge, platform) => Platform` | 가져오기 `liveFound`로 배지 "N"(처음 발견하면 버블 띄움), 육성 오버레이 값에 이벤트가 생기면 패널 펼침 + 배지 "!". 버블 길게 누르기 = 클릭 통과 켜고 끄기 | 구현(2단계) |
| OCR 주입(`src/main.tsx`) | `setOcrProvider(() => createAndroidOcr(bridge))` | 앱 주입 결정 | 구현(2단계) |
