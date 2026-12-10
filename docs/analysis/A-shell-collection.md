# A. 앱 셸 & 컬렉션(육성 우마무스메 / 서포트 카드 보유 관리) 분석

대상: 미러링된 소스 `(배포본 미러)/` (원본은 minify됨. 분석은 prettier로 정형화한 사본 `(배포본 미러)/` 기준. 아래 줄 번호는 정형화 사본 기준)

범위 파일: `index.html`, `app.js`, `character-search.js`, `ownership-import.js`, `ownership-worker.js`, `profile-backup.js`, `page-help.js`, `button-help.js`, `engine.js`, `foundation-factors.js`, `race-conditions.js`, `style.css`, `collection.css`, `character-search.css`, `dialogs.css`, `ownership-import.css`, `typography.css`, 데이터 `data/catalog.json`, `data/ko.json`, `data/vision-templates.json`.

---

## 0. 한눈에 보기

| 항목 | 내용 |
|---|---|
| 형태 | 빌드 도구 없는 순수 ES Module SPA. `index.html`이 `<script type="module" src="app.js">` 하나만 로드하고, 나머지는 `import`로 연결 |
| 렌더링 | 템플릿 문자열 + `innerHTML` 통째 교체 + 이벤트 핸들러 재바인딩(`el.onchange = ...`). 가상 DOM, 상태 구독 같은 건 없음 |
| 라우팅 | URL·hash 없이 메모리 변수 `tab`만 씀. 새로고침하면 항상 `cards` 탭으로 돌아감 |
| 저장소 | **IndexedDB** `uma-factor-local`(v1) / object store `state`(key-value). localStorage는 `receiptNumber` 하나뿐(receipts.js) |
| 데이터 로딩 | 시작할 때 `data/catalog.json`과 `data/ko.json`을 top-level `await`로 받아 `catalog.cards[i].ko`, `catalog.supports[i].ko`에 붙임 |
| 이미지 인식 | Web Worker(`ownership-worker.js`, classic worker)에서 OpenCV.js(`vendor/opencv.js`)로 ORB 특징점 + BFMatcher kNN + Lowe ratio + RANSAC homography. 템플릿 특징점은 `data/vision-templates.json`에 미리 계산되어 있음 |
| 백업 | "통합 프로필" JSON(`kind:"inja-workshop-profile"`): IDB 전체 레코드를 타입 태그가 붙은 envelope로 직렬화하고 Blob은 base64로 넣음. 구 형식(state 객체를 그대로 넣은 JSON)도 복원 가능 |
| 서버 통신 | 없음. 사진은 업로드되지 않음 |

---

## 1. 앱 구조

### 1.1 HTML 골격 (`index.html`)

```
<a.skip-link href="#content">본문으로 건너뛰기</a>
<aside>
  a.brand (SVG 로고 + "인자 공방" + small.brand-sub "우마무스메 한섭 육성 도구")
  nav[aria-label="작업실 메뉴"] > button[data-tab][data-title] × 10
  div.local > span.status-dot + "브라우저 저장"
</aside>
<main>
  header > div > h1#title + p#page-description
         > div.actions > (5개 버튼, 아래 표)
  section#stats[aria-label="컬렉션 현황"]
  div.toolbar.release-toolbar > label > input#upcoming "미출시·출시일 미확인 포함"
                              > small "한국어 명칭 · 출시일 GameTora ↗" (https://gametora.com/ko/umamusume/characters)
  section#content[tabindex=-1]   ← 각 탭 렌더 대상
  footer > div.notice (ⓘ 안내문) + p "인자 공방 · 비공식 팬 도구 · 캐릭터 이미지 © Cygames, Inc."
  div#toast[role=status]
</main>
```

- `<title>`: `인자 공방 · 나만의 계승 플래너`, `theme-color` `#179b83`, `lang="ko"`.
- CSS 로드 순서(뒤에 로드된 것이 덮어씀): `style.css` → `collection.css?v=20261029` → `character-search.css` → `lineage.css` → `dialogs.css?v=20261029-close` → `ownership-import.css` → `typography.css?v=2` → `factor-evaluation.css`. 쿼리스트링은 수동 캐시 버스팅용.

### 1.2 탭(라우팅) 메커니즘

nav 버튼 10개(`data-tab`, `data-title`, nav에 보이는 텍스트):

| data-tab | data-title (h1) | nav 표기 | 렌더 함수 / 모듈 | 설명문(`descriptions[tab]` → `#page-description`) |
|---|---|---|---|---|
| `cards` (기본, `class="active" aria-current="page"`) | 육성 우마무스메 | 육성 우마무스메 | `app.js list()` | 의상별로 보유 여부를 등록할 수 있습니다. |
| `supports` | 서포트 카드 | 서포트 카드 | `app.js list()` | 유형·등급별로 검색하고 보유 카드를 등록할 수 있습니다. |
| `planner` | 가계도 설계 | 가계도 설계 | `app.js planner()` = `basePlanner()` + `campaign.js campaignPanel()`(→ `general-planner.js` → `tree-workspace.js` 등) + 적인자 행 추가 | 부모와 조부모를 연결하고, 다음 육성의 계승 조건을 확인하세요. |
| `deck` | 인자작 덱 | 인자작 덱 | `recommendations.js renderRecommendations({mode:"deck"})` | 대회와 주자에 맞춰 보유 카드로 인자작 덱을 준비하세요. |
| `skills` | 스킬 도감 · 필수 지정 | 스킬 도감 | `recommendations.js renderRecommendations({mode:"skills"})` | 필요한 스킬을 찾고, 북마크와 필수 스킬로 정리하세요. |
| `guides` | 공략 모음 | 공략 모음 | `guides.js renderGuides` | 대회별 공략과 주자별 편성을 한곳에서 확인하세요. |
| `screens` | 스크린샷 보관함 | 스크린샷 보관함 | `app.js screens()` (`render()`의 else 분기) | 나의 육성 기록을 이미지로 차곡차곡 모아두세요. |
| `receipts` | 인자 영수증 합치기 | 인자 영수증 | `receipts.js renderReceipts` | 연속 스크롤 사진을 공통 부분의 중복 없이 이어보세요. |
| `skillBudget` | 스킬 포인트 구입장 | 스킬 포인트 (아이콘 `◈`) | `skill-budget.js renderSkillBudget` | 사진 속 구입 후보와 실제 비용을 확인하고, 남은 포인트를 배분하세요. |
| `factors` | 인자 자동평가 | 인자 자동평가 (아이콘 `☆`) | `factor-evaluation.js renderFactorEvaluation` | 개체별로 등록하고 대회 조건에 맞춰 평가·비교하세요. |

nav 버튼의 `onclick` 처리 순서 (app.js 424–442):
1. `tab = b.dataset.tab`
2. `query = ""`. 검색어는 탭을 옮기면 비워짐. `ownedOnly`, `rarity`, `supportType`은 비우지 않으므로 cards↔supports를 오가도 유지됨
3. 모든 `[data-tab]` 버튼의 `.active`를 토글하고 `aria-current="page"`를 옮김
4. `#title` ← `data-title`, `#page-description` ← `descriptions[tab]`
5. `document.body.dataset.view = tab`. CSS의 탭별 표시/숨김과 각 모듈의 "아직 이 탭인가" 비동기 가드가 이 값을 씀
6. `render()` 호출
7. `window.scrollTo({top:0, behavior:"instant"})`

`render()` (app.js 362–410)는 `stats()`를 먼저 부른 뒤 탭에 따라 분기한다. 다른 모듈에 넘기는 의존성은 다음과 같다.
- `guides`: `{root, state, save, catalog, label, navigate}`
- `skillBudget`: `{root, state, read, write, say}`
- `factors`: `{root, state, save, say, read, write, navigate}`
- `deck`/`skills`: `{root, state, save, catalog, available, isOwned, label, mode: tab}`
- `receipts`: `renderReceipts(root, say, {onEvaluate})`. `onEvaluate(payload)`는 `returnFromReceipt(payload)`로 스냅샷을 만들어 IDB `factor-current-draft`에 쓰고, `factor-open-draft=true`로 둔 다음 factors 탭 버튼을 프로그램으로 클릭함
- `navigate(view)` / `apply(view)` = `document.querySelector('[data-tab="'+view+'"]').click()`. 탭 간 이동은 모두 버튼 클릭을 흉내 내는 방식

비동기 렌더 경쟁 방지: 각 모듈이 `await` 뒤에 `document.body.dataset.view !== "<tab>"`이면 return한다(guides.js:20, skill-budget.js:30, receipts.js:80/110, factor-evaluation.js:89 등). `campaignPanel`은 `anchor.isConnected`로 확인한다.

초기 상태 주의: 첫 로드 때는 `body.dataset.view`가 설정되지 않는다. page-help는 `manuals[undefined] || manuals.cards`로 처리하고, CSS 규칙 `body[data-view]:not(...)`는 속성이 없으니 매치되지 않아 cards 화면처럼 보인다.

### 1.3 탭별 헤더/공통 UI 표시

헤더 `.actions`의 버튼 5개는 **모든 탭에서 똑같이 보인다**(탭별로 숨기는 JS나 CSS가 없음).

| 요소 | id/구조 | 동작 |
|---|---|---|
| 사진으로 등록 | `button#photoOwnership.primary` | `openOwnershipImport({catalog, label, onApply: applyPhotoOwnership})` |
| 보유목록 JSON 등록 | `label.button.primary > input#ownershipImport[type=file][accept=application/json][hidden]` | 1.9 참고 |
| 백업 내보내기 → JS에서 텍스트를 **"통합 프로필 내보내기"**로 바꿈 | `button#export` | 1.8 참고 |
| 백업 불러오기 | `label.button > input#restore[type=file][accept=application/json][hidden]` | 1.8 참고 |
| ? 사용 설명서 | `button#page-help[aria-haspopup=dialog]` | 1.6 참고 |

- `label.button`은 `tabindex=0`이고, keydown에서 Enter/Space를 누르면 `preventDefault` 후 내부 `input`을 click한다(키보드 접근성, app.js 806–813).
- `#stats`: CSS(collection.css 마지막 레이어 877)에서 `body[data-view]:not([data-view="cards"]):not([data-view="supports"]) #stats {display:none}`으로 cards/supports 탭에서만 보인다. 그래도 `render()`가 매번 `stats()`를 부르므로 DOM은 갱신된다.
- `.release-toolbar`(미출시 포함 토글)은 `factors` 탭에서만 숨겨지고(factor-evaluation.css 157), 나머지 탭에서는 보인다. 토글 값 `includeUpcoming`은 `available()`을 통해 planner/deck/skills에도 영향을 준다.

### 1.4 전역 상태 (app.js 모듈 스코프 변수)

| 변수 | 초기값 | 의미 | 영속 여부 |
|---|---|---|---|
| `catalog` | fetch | `{source, collectedAt, koreanReleaseVerified, cards[], supports[], skills[], relations[]}`. cards/supports 각 원소에 `.ko = ko[type][id] || {}`를 덧붙임(mutation) | X |
| `ko` | fetch | 한국어 이름·의상명·출시일 | X |
| `today` | `Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date())` → `"YYYY-MM-DD"` (KST 기준) | 출시 판정 기준일. 로드할 때 한 번만 계산 | X |
| `includeUpcoming` | `false` | `#upcoming` 체크 상태 | X (새로고침하면 false) |
| `db` | IDB 연결 | | |
| `state` | IDB `profile` 또는 기본값 | 프로필(아래 1.7) | O |
| `tab` | `"cards"` | 현재 탭 | X |
| `query` | `""` | 목록 검색어 | X |
| `ownedOnly` | `false` | "보유만" | X |
| `rarity` | `"3"` | 서포트 등급 필터(`"3"`,`"2"`,`"1"`,`"all"`) | X |
| `supportType` | `"all"` | 서포트 유형 필터(`"all"` 또는 `"0"`~`"6"`) | X |
| `supportTypes` | `["스피드","스태미나","파워","근성","지능","친구","그룹"]` | `support.command` 인덱스 → 라벨 | 상수 |

도우미 함수:
- `$ = s => document.querySelector(s)`
- `esc(s)`: `& < > " '` 5문자를 HTML 엔티티로 바꿈. 같은 함수가 16개 모듈에 복붙되어 있음
- `released(c) = Boolean(c.ko.release && c.ko.release <= today)`: 문자열 사전순 비교. `release`가 null이면 미출시 취급
- `available(type) = catalog[type].filter(c => includeUpcoming || released(c))`
- `name(c) = c.ko?.name || "한국어 이름 미확인"`
- `title(c) = c.ko?.title || "한국어 명칭 미확인 · ID " + c.id`
- `label(c) = name(c) + " " + title(c)`. 예: `"스페셜 위크 [스페셜 드리머]"`. 여러 모듈에 주입됨
- `isOwned(c, type)`: cards이면 `state.ownedCards.includes(String(c.id))`, supports이면 `c.rarity < 3 || state.ownedSupports.includes(String(c.id))`. **R·SR은 항상 보유로 간주**
- `save()`: `write("profile", state)` 후 `stats()`. 매번 state 전체를 IDB에 put함
- `say(text)`: 토스트(1.5)
- `options(items, selected)`: `<option value="">선택하세요</option>` + `label(c)` 옵션 목록 (planner/deck용)

### 1.5 토스트

```js
say(text): #toast.textContent = text; display = "block"; setTimeout(() => display = "none", 3000)
```
- 큐도 타이머 취소도 없다. 연달아 호출하면 앞선 타이머가 뒤 메시지를 일찍 숨긴다(버그).
- 스타일: `position:fixed; bottom:25px; right:25px; z-index:10`. 최종 테마 배경은 `#554268`, 글자는 흰색, `role="status"`(스크린리더용 live region).

앱 셸에서 쓰는 토스트 메시지:
| 상황 | 메시지 |
|---|---|
| 통합 프로필 내보내기 성공 | 모든 탭의 저장 데이터와 보관 사진을 내보냈습니다. |
| 내보내기 실패 | `백업 실패: ${e.message}` |
| 구 형식 복원 성공 | 백업을 복원했습니다. |
| 복원 실패(모든 예외) | 지원하지 않거나 손상된 백업 파일입니다. |
| JSON 보유목록 등록 성공 | 사진에서 확인한 보유 목록을 등록했습니다. |
| JSON 보유목록 등록 실패 | 보유 목록 파일을 확인해주세요. |
| 사진 등록 반영 | `${ids.length}개 항목을 보유목록에 반영했습니다.` |
| 스크린샷 업로드 저장 | 이 브라우저에 저장했습니다. / 실패: 저장 공간을 확인해주세요. |
| 스크린샷 붙여넣기 | `${n}장 붙여넣어 저장했습니다.` / 실패: 이미지를 저장하지 못했습니다. 저장 공간을 확인해주세요. |

### 1.6 도움말

#### (a) 페이지 사용 설명서 (`page-help.js`)
- `installPageHelp(button)`: `#page-help` 클릭 시 `manuals[document.body.dataset.view] || manuals.cards`에서 `[title, purpose, steps[]]`를 꺼낸다.
- 동적으로 `dialog.page-help-dialog[aria-labelledby=page-help-title]`을 만든다. 구성은 `header > h2#page-help-title "{title} · 사용 설명서"` + `button "닫기"(aria-label="사용 설명서 닫기")`, 그리고 `div.page-help-body > p.page-help-purpose + ol > li*`.
- `showModal()`을 호출하고 닫기 버튼에 focus를 둔다. `onclose`에서 dialog를 DOM에서 제거하고 `#page-help`로 focus를 돌려준다. ESC는 네이티브 cancel → close로 처리된다.
- 내용(cards/supports만 원문 그대로, 나머지 탭은 다른 분석 범위):
  - cards: "육성 우마무스메" / "보유한 말과 의상을 등록해 가계도와 덱 추천에 활용합니다." / ① 이름으로 검색하고 보유한 의상에 체크하세요. ② 사진으로 등록을 누르면 스크린샷에서 보유 후보를 찾습니다. 인식 결과를 확인한 뒤 반영하세요. ③ 다른 기기로 옮길 때는 통합 프로필을 내보내세요.
  - supports: "서포트 카드" / "보유 카드를 정리하고 추천에 사용할 카드 목록을 준비합니다." / ① 이름·유형·등급으로 카드를 찾고 보유 여부를 체크하세요. ② 스크린샷은 사진으로 등록에서 확인 후 반영할 수 있습니다. ③ 보유 목록은 인자작 덱 추천에 사용됩니다.
  - planner, deck, skills, guides, screens, receipts, skillBudget, factors는 각 3~4단계(소스 `manuals` 객체 참고).

#### (b) 버튼 툴팁 (`button-help.js`)
- side-effect 모듈(`import "./button-help.js"`). 문서 전체에 `mouseover`/`focusin` 위임 리스너를 건다.
- `describe(e)`: 가장 가까운 `button`을 찾고, 이미 `title`이 있으면 건너뛴다. `hints` 맵의 data-속성(예: `data-keep-mode`, `data-undo`, `data-zoom-fit`, `data-close` 등 26개, 대부분 가계도 편집기용)을 가진 버튼이면 해당 설명을 `title`로 넣는다. 아니고 `data-tab`이 있으면 `"{data-title} 화면으로 이동합니다."`를 넣는다.
- 네이티브 `title` 툴팁이라 네트워크가 없어도 되고, 동적 dialog에도 적용된다. 한 번 넣은 title은 유지된다.
- 주의: `data-close` 힌트("현재 창을 닫고 가계도로 돌아갑니다.")는 사진 등록 dialog의 닫기 버튼에도 걸리지만, 그 버튼은 자체 `title`이 있어서 실제로는 적용되지 않는다.

### 1.7 영속 저장소: IndexedDB 키 목록 & localStorage

DB `uma-factor-local` version 1, `onupgradeneeded`에서 `createObjectStore("state")`(out-of-line key). `read(key)`, `write(key,value)`는 app.js의 Promise 래퍼이며 다른 모듈에는 인자로 주입된다.

| 키 | 쓰는 곳 | 값 형태 |
|---|---|---|
| `profile` | app.js `save()` 등 전 모듈(주입된 `save`) | **Profile 객체**(아래) |
| `screens` | app.js `screens()`, paste 핸들러 | `Array<Blob|File>`. 스크린샷 원본 이미지 |
| `receipt-workspaces` | app.js: 시작할 때 read → `restoreReceiptSnapshot`, **내보내기 직전에만** write(`receiptSnapshot()`) | `{active: string, workspaces: Array<[key, {context:any, entries: Array<{file:File, name, top, bottom, left, right}>}]>}` |
| `factor-current-draft` (`DRAFT_KEY`, factor-storage.js) | factor-evaluation.js, app.js(receipts→factors 전송) | `{draft:{id,name,complete,factors[]}, files:File[], composite:{file,...}|null, crop:{top,bottom,left,right}, columns:2, receiptCrops?}` 또는 `null` |
| `factor-open-draft` (`OPEN_DRAFT_KEY`) | app.js, factor-evaluation.js | `boolean`. factors 탭을 열 때 초안을 바로 열지 결정 |
| `factor-images:<individualId>` | factor-evaluation.js | `File[]` |
| `factor-composite:<individualId>` | factor-evaluation.js | `{file: File, ...crop meta} | null` |
| `skill-budget-v1` | skill-budget.js | 스킬 구입장 draft(rows, event, style 등. 별도 분석 범위) |

localStorage:
| 키 | 위치 | 값 |
|---|---|---|
| `receiptNumber` | receipts.js 422 | 숫자 문자열. 영수증 PNG를 저장할 때마다 +1 해서 파일명 `영수증{n}.png`에 씀 |

sessionStorage, Cache API, ServiceWorker는 쓰지 않는다.

#### Profile 객체 스키마 (IDB `profile`)

```ts
interface Profile {
  version: 1;                       // 고정
  ownedCards: string[];             // 육성 카드 id 문자열 (예 "100101")
  ownedSupports: string[];          // SSR 서포트 id 문자열 (예 "30321"). R/SR은 저장 안 함(항상 보유 취급)
  slots: string[7];                 // 수동 가계도 7칸 카드 id ("" = 비어 있음). 0=최종 육성마, 1·2=부모, 3–6=조부모(1-1,1-2,2-1,2-2)
  mandatory: string[];              // 필수 계승기 캐릭터(카드 id). 현재 UI는 비활성(`false ?` 분기)
  deck: string[6];                  // 구 덱 미리 구성(서포트 id). app.js deck()은 사용되지 않는 코드
  lineageRulesVersion?: 3;          // 마이그레이션 마커
  lineagePlan?: LineagePlan | null; // general-planner 자동 가계도 (version:3, nodes[], target{dirt,mile}, race{surface,distance,style}, manualEdited ...)
  redFactors?: Array<{type: "other"|FactorKey, stars: 1|2|3}>; // 길이 6, planner()에서 ??=로 초기화
  plannerTarget?: {dirt:1..7, mile:1..7};   // 구버전 필드(복원 검증만 하고 다른 곳에서는 사용 안 함)
  generalPlanner?: {runner, mandatory[], style:"1"|"2"|"3"|"4"|"escape", surface:"turf"|"dirt", distance, dirt, mile,
                    requiredSkills[], parentRequiredSkills[≤2], selfPairIds[2], selfPairSwap, treeDraft, rentalRecord, rentalRecordId, ...};
  rentalRecords?: Array<{id:string, name:string, record:{cards:[], factors:[]}}>;
  recommendations?: {event:"cm39"|"loh12", style:"1".."4", runner, pace?, mainDeck:string[6], bookmarks:string[], required:string[],
                     performanceLevel:50, fullLevelComparisonVersion:2, ...};
  campaignProfiles?: Record<runnerId, Recommendations>;   // 주자별 recommendations 보관
  campaignRevision?: any;           // app.js 복원 때 복사만 함(사용처 없음)
  affinityRecord?: {signature:string, actual:Record<string,string[]>, planned:Record<string,string[]>}; // 복원 검증만, 사용처 없음
  factorEvaluation?: {version:1, individuals[≤200], criteria:{minSkills, minHidden, required[]}, eventId?, style?};
}
```

기본값(IDB에 없을 때): `{version:1, ownedCards:[], ownedSupports:[], slots:Array(7).fill(""), mandatory:[], deck:Array(6).fill("")}`

#### 버전 관리 / 마이그레이션
- IDB 스키마 버전은 1뿐이다(upgrade 로직은 store 생성만 함).
- `state.lineageRulesVersion !== 3`이면 `state.lineagePlan = null; state.lineageRulesVersion = 3;` 후 즉시 저장한다(app.js 95–99). 가계도 규칙이 바뀌면 이전 자동 가계도를 버리는 방식.
- recommendations.js 96: `r.performanceLevel !== 50 || r.fullLevelComparisonVersion !== 2`이면 두 값을 덮어쓰고 저장한다.
- 프로필 `version`은 항상 1. 통합 프로필 `version`도 1. 그 밖의 마이그레이션 프레임워크는 없다.

### 1.8 백업 / 복원

#### (a) 내보내기 (`#export`, 라벨 "통합 프로필 내보내기")
1. `await save()`로 현재 state를 flush
2. `write("receipt-workspaces", receiptSnapshot())`로 영수증 작업 공간을 IDB에 반영(**평소에는 저장되지 않고 이때만 저장됨**)
3. `exportProfile(db)`: 한 트랜잭션에서 `getAllKeys()`와 `getAll()`을 같이 읽어 `[[key, value], ...]`를 만들고 `pack()`
4. `JSON.stringify` → Blob(`application/json`) → `<a download>` 클릭. 파일명은 `"인자공방-통합프로필-" + new Date().toISOString().slice(0,10) + ".json"`(**UTC 날짜**). 1초 뒤 `revokeObjectURL`

**통합 프로필 JSON 스키마**
```json
{
  "kind": "inja-workshop-profile",
  "version": 1,
  "createdAt": "2026-12-10T01:23:45.678Z",
  "records": <Packed>
}
```
`Packed`는 타입 태그가 붙은 재귀 배열이다(`profile-backup.js pack/unpack`).
| 원본 | 인코딩 |
|---|---|
| `Blob`/`File` | `["blob", mimeType, fileName \|\| "", lastModified \|\| 0, base64]` (16384바이트씩 끊어 `String.fromCharCode` → `btoa`) |
| `undefined` | `["undefined"]` |
| Array | `["array", [Packed...]]` |
| 일반 객체 | `["object", [[key, Packed], ...]]` |
| 원시값(string/number/boolean/null) | `["value", v]` |

`records`를 unpack하면 `Array<[string key, any value]>`, 즉 IDB store 전체가 나온다. 예:
```json
["array", [
  ["array", [["value","profile"], ["object", [["version",["value",1]], ["ownedCards",["array",[["value","100101"]]]], ...]]]],
  ["array", [["value","screens"], ["array", [["blob","image/png","shot.png",1733,"iVBOR..."]]]]]
]]
```

`unpack(node, depth)` 검증 규칙:
- depth > 100이거나 배열이 아니면 `"잘못된 프로필 데이터"` 오류
- `"value"`는 null/string/number/boolean만 허용
- `"object"`: 각 pair가 `[string, node]` 길이 2여야 하고, 키 `__proto__`, `constructor`, `prototype`은 거부(`"잘못된 필드"`). 프로토타입 오염 방지
- `"blob"`: 파일명이 있으면 `File`, 없으면 `Blob`으로 복원
- 그 밖의 타입은 `"지원하지 않는 프로필 데이터"`

`decodeProfile(data)` 검증:
- `kind`와 `version===1`(`"지원하지 않는 통합 프로필"`)
- records는 배열이고 길이 ≤ 10000, 각 원소는 `[string, any]`, 키 중복 없음(`"잘못된 저장 목록"`)
- `profile` 레코드가 있어야 하고 `version===1`, `ownedCards/ownedSupports/slots/mandatory/deck`가 모두 string 배열, `slots.length===7`, `deck.length===6`(`"잘못된 보유 프로필"`)

#### (b) 복원 (`#restore` change)
1. 파일을 `JSON.parse`
2. **`next.kind === "inja-workshop-profile"`이면** `decodeProfile` → `validateFactorState(profile.factorEvaluation)`(실패 시 `"평가 데이터 오류"`) → `confirm("모든 탭의 저장 데이터와 사진을 이 통합 프로필로 교체할까요? 현재 데이터를 보관하려면 먼저 내보내세요.")` → `replaceProfile(db, records)`(한 트랜잭션에서 `store.clear()` 후 전부 put) → `location.reload()`
3. **그 외는 구 형식(state 객체를 그대로 담은 JSON)**. 아래 검증 중 하나라도 실패하면 `throw` → 토스트 "지원하지 않거나 손상된 백업 파일입니다."
   - `validIds(arr, list)`: 배열이고 모든 원소가 string이며 `""`이거나 list에 있는 id
   - `version === 1`; `ownedCards`(cards), `ownedSupports`(supports), `slots`(cards, 길이 7), `mandatory`(cards), `deck`(supports, 길이 6)
   - `recommendations`가 있으면: `event ∈ {cm39, loh12}`, `style ∈ {"1".."4"}`, runner는 유효한 카드, `mainDeck` 길이 6에 유효한 서포트, `bookmarks`·`required`는 숫자 문자열 배열
   - `redFactors`가 있으면: 길이 6, `type ∈ {"other", ...FACTORS 키}`, `stars ∈ {1,2,3}`
   - `plannerTarget`이 있으면: dirt·mile이 1..7 정수
   - `generalPlanner`가 있으면: `treeDraft`는 `normalizeConstraints`로 검증(throw 가능), `selfPairIds`는 길이 2인 유효 카드, `selfPairSwap`은 boolean, `parentRequiredSkills`는 ≤2이고 `requiredSkills`의 부분집합, runner·mandatory는 유효, `style ∈ {1,2,3,4,escape}`, `surface ∈ {turf,dirt}`, dirt·mile은 1..7
   - `affinityRecord`가 있으면: `signature`는 string, actual·planned 값은 string 배열
   - `campaignProfiles`가 있으면: 각 값의 runner, mainDeck(6), bookmarks, required 배열
   - `rentalRecords`가 있으면: `{id:string, name:string, record:{cards:[], factors:[]}}`
   - `validateFactorState(next.factorEvaluation)`
   - `confirm("현재 보유 목록과 설계를 백업 내용으로 교체할까요?")`
   - **화이트리스트 필드로 state를 새로 만듦**: factorEvaluation, rentalRecords(||[]), lineageRulesVersion:3, lineagePlan(있으면 `restoreLineage(next.lineagePlan, catalog.cards, next.ownedCards)`. throw 가능), plannerTarget, generalPlanner, campaignProfiles, campaignRevision, affinityRecord, redFactors, recommendations, version:1, ownedCards, ownedSupports, slots, mandatory, deck
   - `save()` → `render()` → 토스트. 이 경로는 screens 등 다른 IDB 키를 건드리지 않는다.
4. `#restore`의 `value`를 초기화하지 않아서 같은 파일을 다시 고르면 change 이벤트가 발생하지 않는다(`#ownershipImport`는 초기화함).

### 1.9 JSON 보유목록 등록 (`#ownershipImport`)
- 형식:
```json
{ "kind": "owned-from-screenshots", "cards": ["100101", "100201"], "supports": ["30001", "30321"] }
```
- 검증: `kind` 일치, cards·supports 모두 배열. cards의 모든 id가 `catalog.cards`에 있어야 하고(`String(c.id) === id`, **id는 문자열이어야 함**), supports의 모든 id는 `catalog.supports`에 있으면서 **`rarity === 3`(SSR)**이어야 한다. 하나라도 틀리면 전체를 거부한다.
- 반영은 **합집합 병합**(`[...new Set([...state.ownedCards, ...incoming.cards])]`). 기존 보유를 지우지 않는다.
- `save()` → `render()` → 토스트. 끝나면 `e.target.value = ""`.
- 이 형식을 앱 안에서 만들어 주는 기능은 없다. 외부 도구나 이전 버전과 연동하려는 용도로 보임.

### 1.10 전역 붙여넣기
`document` paste 리스너: `tab`이 `screens`나 `receipts`일 때만 동작한다. 클립보드 item 중 `kind==="file" && type.startsWith("image/")`만 고른다.
- receipts이면 `addReceiptFiles(images)`
- screens이면 IDB `screens`에 append하고 `screens()`를 다시 렌더한 뒤 토스트
- 사진 등록 dialog 안의 paste는 `stopPropagation`해서 여기까지 오지 않는다.

### 1.11 스크린샷 보관함 (`screens()`, 컬렉션 연계)
- 패널 안내문과 `input#upload[type=file][accept=image/*][multiple]`, 그 아래 `div.screens#screens`
- IDB `screens` 배열을 순회하며 이미지마다 `<div>`를 만든다. 내용은 `img`(objectURL, onload 때 revoke), **"이 사진으로 보유 등록"** 버튼(`openOwnershipImport({catalog,label,files:[b],onApply:applyPhotoOwnership})`), "삭제" 버튼(splice 후 write 후 다시 그림)
- 업로드할 때 `image/*`만 append하고 토스트를 띄운다.

---

## 2. 기능 상세 (cards / supports 탭)

### 2.1 통계 패널 `#stats` (`stats()`)
네 칸을 `div.stat`으로 그린다(라벨 + `<strong>N<small>종</small></strong>`).
1. **육성 캐릭터 도감**: `available("cards").length`
2. **서포트 카드 도감**: `available("supports").length`. R/SR/SSR 전부 포함
3. **등록한 보유 캐릭터**: `state.ownedCards.length`
4. **등록한 SSR**: `state.ownedSupports.length`

- 1·2는 "미출시 포함" 토글에 따라 바뀌고, 3·4는 토글과 무관하게 원시 배열 길이다. 그래서 미출시 카드를 보유로 등록해 두면 도감 수와 맞지 않을 수 있다.
- `save()`와 `render()` 때마다 다시 계산한다.
- 기준일 2026-12-10, ko.json release 기준으로 출시된 것은 카드 214, 서포트 467(이 중 SSR 253)이다. 토글을 켜면 271 / 563.

### 2.2 출시 필터 "미출시·출시일 미확인 포함" (`#upcoming`)
- 기본은 꺼짐. 꺼져 있으면 `ko.release`가 있고 `<= today(KST)`인 항목만 보인다. release가 null(출시일 미확인)이면 숨긴다.
- change하면 `includeUpcoming = checked; render()`. 저장하지 않는다.
- planner의 수동 슬롯 select는 `includeUpcoming || released(c) || state.slots.includes(id)`로, 이미 고른 미출시 카드는 계속 보여 준다.
- 사진 등록 dialog의 대조 대상과 수동 검색 목록은 출시 필터를 **적용하지 않는다**(catalog 전체, supports는 SSR 전체).

### 2.3 목록 화면 (`list()`)
`#content`에 다음을 렌더한다.
```
div.toolbar
  input#search[type=search][aria-label="우마무스메와 서포트 카드 검색"][placeholder="이름 · 의상 · 카드명 · ID 검색"]
  label > input#only[type=checkbox] "보유만"
  (supports 탭일 때만)
    select#supportType[aria-label="서포트 유형"]: all="모든 유형", 0..6 = 스피드/스태미나/파워/근성/지능/친구/그룹
    select#rarity[aria-label="서포트 등급"]: "3"=SSR(기본), "2"="SR · 모두 보유", "1"="R · 모두 보유", "all"=전체
  span#count  ("N종 표시")
div.grid#grid
```

필터(`paint()`, AND 조건):
1. `available(type)`: 출시 필터
2. supports만: `supportType==="all" || String(c.command)===supportType`
3. supports만: `rarity==="all" || String(c.rarity)===rarity`
4. `!ownedOnly || isOwned(c,type)`. R/SR은 항상 보유이므로 "보유만"이어도 보인다
5. 검색: `` `${label(c)} ${c.id}`.toLowerCase().includes(query.toLowerCase()) ``

**검색 방식(목록)**: 한국어 이름, 의상명(대괄호 포함), id를 이어 붙인 문자열에 대한 단순 부분 문자열 일치다. 공백 정규화, NFKC, 초성 검색, 일본어명(`commonName`, `character.name`) 검색은 **없다**. 그래서 "스페셜위크"(공백 없음)로는 "스페셜 위크"가 검색되지 않는다. 입력할 때마다(`oninput`) 디바운스 없이 grid 전체를 다시 그린다.

카드 타일 마크업:
```html
<article class="card [owned]">
  <img loading="lazy" src="assets/{cards|supports}/{id}.png" alt="{name}">   <!-- onerror → visibility:hidden -->
  <div class="body">
    <span class="badge">{supports: "SSR · 스피드" | cards: "육성"} · {id}</span>
    <strong>{name}</strong>
    <small>{title}</small>
    <label><input type="checkbox" data-id="{id}" [checked] [disabled if support rarity<3]>
           {support rarity<3 ? "보유 · 풀돌 가정" : "보유"}</label>
  </div>
</article>
```
- 결과가 없으면 `<p class="empty">일치하는 항목이 없습니다.</p>`
- 정렬은 하지 않고 catalog 배열 순서 그대로다(catalog.json은 대체로 최신 출시가 앞).
- 체크박스 change: `key = ownedCards|ownedSupports`. 해당 id를 지운 뒤 checked이면 push하고, `save()`, 그다음 가장 가까운 `.card`의 `owned` 클래스를 토글한다. "보유만" 필터 중에 체크를 해제해도 다음 `paint()` 전까지 타일이 남아 있다.
- 보유 표시: CSS `.card.owned::after { content: "✓ 보유" }` 배지, 초록 테두리, 라벨 배경 변경.

**의상(outfit) 단위 보유**: catalog.cards는 의상(카드) 단위다(id 6자리 = characterId 4자리 + 의상 순번 2자리, 예 `100101`, `100102`). 같은 캐릭터라도 의상마다 따로 체크한다. 캐릭터 단위로 묶어 보거나 일괄 체크하는 기능은 없다.

**등급/돌파 처리**:
- 육성 카드: `rank`(1/2/3 = 초기 ★1/2/3)는 데이터에 있지만 UI에서는 쓰지 않는다. 보유는 boolean.
- 서포트: SSR만 보유를 체크할 수 있다. R/SR은 "모두 보유 · 풀돌 가정"으로 `isOwned`가 true이고 체크박스는 disabled. **돌파 단계(0~4)나 레벨은 저장하지 않는다**. 추천 모듈은 SSR도 "풀돌·Lv50"을 가정한다(recommendations.js `performanceLevel=50`).
- 등급 필터 기본값이 SSR이라 처음에는 SSR만 보인다.

### 2.4 사진으로 보유 등록 (ownership-import.js + ownership-worker.js)

#### 진입점
- 헤더 "사진으로 등록"(모든 탭): `openOwnershipImport({catalog, label, onApply: applyPhotoOwnership})`
- 스크린샷 보관함의 "이 사진으로 보유 등록": 위 인자에 `files:[blob]`을 더해 사진을 미리 넣어 둔다.

#### dialog 구조 (`dialog.ownership-dialog`, `showModal()`)
```
header: strong "사진으로 보유목록 등록" + button[data-close][title="사진 등록 창을 닫습니다."] "닫기 ×"
section:
  p 안내: "파일 선택 또는 Ctrl+V로 사진을 넣으세요. 보유 목록 사진을 도감 이미지와 대조합니다. 사진은 서버로 전송하지 않습니다. R·SR은 기존처럼 전체 보유로 취급합니다."
  input[data-files][type=file][accept=image/*][multiple]
  label "대조 도감" select[data-kind]: cards="육성 우마무스메" | supports="SSR 서포트 카드"
  p "사진을 한 장씩 선택해 미보유 영역·메뉴를 잘라내세요. 말과 서포트 사진은 따로 대조하세요."
  div[data-photos] (사진별 버튼 "1. 파일명")
  button[data-remove-photo] "선택한 사진 제거"
  div.ownership-crop: canvas[data-preview] + label "위 제외 %" input[data-top number 0..95] + label "아래 제외 %" input[data-bottom] + p "회색으로 덮인 부분은 대조하지 않습니다."
  label input[data-confirm][checkbox] "모든 사진에서 보유 목록 영역만 남겼습니다."
  div.toolbar: button[data-run] "이미지 대조 시작" + button[data-cancel][disabled] "중단"
  p[data-status][role=status]
  p "대조 결과는 오인식·누락이 있을 수 있습니다. 원본 사진과 비교한 뒤 선택하여 등록하세요. 결과 없음은 미보유 판정이 아닙니다."
  input[data-search][type=search][placeholder="누락된 말·카드 이름 검색"]
  div[data-manual]  (수동 추가 후보 버튼)
  div.toolbar: button[data-select-all] "후보 전체 선택" + button[data-select-none] "선택 해제"
  div[data-results]
footer: span[data-count] "선택 N개" + button[data-apply][disabled] "선택한 항목을 보유목록에 추가"
```

#### 로컬 상태
`photos: Array<{bitmap: ImageBitmap, top:%, bottom:%, name}>`, `active`(선택한 사진 인덱스), `worker`, `running`, `rows: Array<{id, selected, alternatives?, thumb?, note}>`, `kind`("cards"), `started`(performance.now)

- `items()`: cards이면 `catalog.cards` 전체, supports이면 `catalog.supports.filter(rarity===3)`
- `find(id)`: `items()`에서 `String(c.id)===id`

#### 단계별 흐름
1. **사진 추가** `add(files)`: `image/*`만 받아 `createImageBitmap(f)`로 변환한다. 실패하면 status "읽을 수 없는 사진이 있습니다." 이름은 `f.name` 또는 `"사진 N"`. 추가할 때마다 사진 버튼 목록을 다시 그리고, `data-confirm`을 해제하고, 미리보기를 갱신한다.
   - 붙여넣기: dialog의 paste 이벤트에서 이미지가 있으면 `preventDefault` + `stopPropagation`, 실행 중이 아니면 `add`.
2. **사진 선택/미리보기** `preview()`: canvas 폭 300, 높이는 비율대로. 위 `top%`, 아래 `bottom%`를 반투명 회색(`#333b`)으로 덮는다. CSS로 최대 220×400(모바일 140) 크기로 표시한다.
3. **크롭 입력**: `top`/`bottom` 입력값을 `clamp(0,95)`로 사진별로 저장하고 confirm을 해제한다.
4. **도감 종류 변경**: `kind`를 바꾸고 `rows=[]`, 결과와 수동 검색을 비운다.
5. **사진 제거**: 실행 중이 아닐 때 현재 사진의 bitmap을 close하고 splice한다. **`rows`(모든 결과)도 초기화한다.** canvas를 비우고 `add([])`로 목록을 다시 그린다.
6. **대조 시작** `data-run` 검증:
   - 사진이 없거나 confirm이 해제되어 있으면 "사진을 넣고 보유 영역 확인에 체크하세요."
   - `top+bottom >= 95`인 사진이 하나라도 있으면 "남은 사진 영역이 너무 작습니다."
   - 통과하면 `rows=[]`, `busy(true)`(run, files, kind, top, bottom, confirm 비활성, cancel 활성, apply 비활성), `new Worker("ownership-worker.js")`(classic)
7. **사진을 하나씩 처리** `next()`:
   - `scale = min(1, 1100 / bitmap.width)`. 폭이 1100px을 넘으면 축소하고 확대는 하지 않는다.
   - 크롭 영역(`y = H*top%`, `h = H*(1-(top+bottom)%)`)을 축소 canvas에 그리고 `getImageData`로 `{kind, image: ImageData}`를 postMessage한다(structured clone 복사).
   - status: `"{i}/{n}장 · 대조 엔진 준비 중…"`, 진행 메시지가 오면 `"{i}/{n}장 · 도감 {done}/{total}개 대조"`
8. **Worker 처리** (아래 2.4.1)
9. **결과 수신** `type:"done"`, `groups`:
   - 그룹마다 대표 `r = group[0]`(count 최대). 이미 `rows`에 같은 id가 있으면 건너뛴다(사진 간 중복 제거. 대표 id 기준).
   - 썸네일: 축소 canvas에서 `(x-55, y-65)`부터 110×130을 잘라 dataURL로 만든다. 좌표는 크롭·축소된 이미지 기준.
   - `rows.push({id, selected:false, alternatives: group, thumb, note: "사진 {i} · 특징점 {count}개 일치[ · 비슷한 후보 확인]"})`. **기본값은 선택 안 됨**
   - `results()`를 다시 그리고 다음 사진으로 넘어간다. 마지막 사진이면 worker를 terminate하고 status `"대조 완료 · {초}초 · 중복 제외 {rows.length}개 후보. 확인한 항목에 체크하세요."`
   - `type:"error"`이면 terminate하고 status `"대조 실패: {message}"`. `worker.onerror`이면 "대조 엔진을 실행하지 못했습니다. 새로고침 후 다시 시도하세요."
10. **중단** `data-cancel`: terminate하고 `busy(false)`. status "중단했습니다. 지금까지 찾은 후보를 확인할 수 있습니다." 이미 찾은 rows는 남긴다.
11. **결과 검토 UI** `results()`, 행 `article.ownership-result`:
    - `input[type=checkbox][data-pick=i]` (aria-label `"{label} 등록 선택"`)
    - 스크린샷 썸네일(`alt="스크린샷 대조 위치"`) + 도감 이미지 `assets/{kind}/{id}.png`(70×85 contain)
    - `<strong>{label}</strong><small>{note}</small>`
    - 대안이 2개 이상이면 `select[data-alternative=i]`, 옵션은 `"{label} · 일치 {count}"`. 바꾸면 `row.id`를 교체하고 다시 렌더한다. 같은 위치에서 겹친 후보 중 사용자가 고르는 방식.
12. **수동 추가** `data-search` input: `q = trim().toLowerCase()`. `items()` 중 `label(c).toLowerCase().includes(q)`인 항목 최대 20개를 `button[data-add]`로 보여 준다. 누르면 rows에 없을 때만 `{id, selected:true, note:"직접 추가"}`를 추가한다.
13. **전체 선택 / 선택 해제**: 모든 rows의 `selected`를 설정한다.
14. **카운트**: 선택된 고유 id 수를 `"선택 N개"`로 표시. `apply`는 `!n || running`이면 disabled.
15. **반영** `data-apply`: 고유 id로 `await onApply(kind, ids)` → close. 예외가 나면 status "저장하지 못했습니다. 브라우저 저장 공간을 확인하세요."
    - `applyPhotoOwnership(kind, ids)` (app.js): `ownedCards`나 `ownedSupports`에 합집합으로 넣고 `save()`, `render()`, 토스트 `"{n}개 항목을 보유목록에 반영했습니다."`. 보유 해제는 하지 않는다.
16. **닫기**: `[data-close]` 클릭 또는 ESC(`cancel` 이벤트를 preventDefault한 뒤 close)이면 worker를 terminate하고, 모든 bitmap을 `close()`하고, dialog를 제거한다.

#### 2.4.1 인식 알고리즘 (ownership-worker.js)
- `importScripts("vendor/opencv.js")`. `cv`는 Promise처럼 쓰이는 모듈 객체이고 `ready = cv.then(lib => ({lib}))`(OpenCV.js 4.x의 MODULARIZE 빌드).
- 템플릿은 worker 수명 동안 한 번만 `fetch("data/vision-templates.json")`한다(`templates ??=`). 응답이 ok가 아니면 "도감 대조 자료를 불러오지 못했습니다." **worker를 실행할 때마다 새로 만들기 때문에 실행마다 약 21MB를 다시 받고 파싱한다**(HTTP 캐시에 의존).
- 처리:
  1. `cv.matFromImageData` → `cvtColor(RGBA2GRAY)`
  2. `featureBudget = clamp(ceil(w*h/220), 6000, 16000)`. 주석에 따르면 세로로 긴 컬렉션 스크린샷에서 6k로 고정하면 프레임이나 별 아이콘이 특징점을 다 써 버려 일부 초상화가 빠졌다고 한다.
  3. `new cv.ORB(nfeatures=featureBudget, scaleFactor=1.2, nlevels=8, edgeThreshold=15, firstLevel=0, WTA_K=2, scoreType=ORB_HARRIS_SCORE, patchSize=31, fastThreshold=10)` → `detectAndCompute(gray, emptyMask, kp, des)`
  4. `BFMatcher(NORM_HAMMING, crossCheck=false)`
  5. `templates.filter(t => t.kind === data.kind)`를 순회:
     - `t.des`(base64)를 Uint8Array로 바꾸고 `matFromArray(points.length, 32, CV_8U)`. 템플릿당 650개 × 32바이트 ORB 디스크립터
     - `des.rows >= 2`이면 `knnMatch(ref, des, k=2)`. query는 템플릿, train은 스크린샷
     - **Lowe ratio test**: `m.distance < 0.72 * n.distance`이면 템플릿 좌표 `t.points[m.queryIdx]`를 a에, 스크린샷 좌표 `kp[m.trainIdx].pt`를 b에 추가
     - 좋은 매치가 **8개 이상**(`a.length >= 16`, 좌표 쌍)이면 `findHomography(src, dst, RANSAC, reprojThreshold=4, inliers)`
     - homography가 비어 있지 않고 **inlier ≥ 8**이며 **inlier 비율(inlier / good matches) ≥ 0.4**이면 `results.push({id, count: inliers, ratio, x, y})`. x, y는 inlier 스크린샷 좌표의 평균(초상화 중심 추정)
     - 10개마다 `postMessage({type:"progress", done:i, total})`
     - Mat 객체는 `try/finally`에서 모두 `delete()`(WASM 메모리 누수 방지)
  6. `results`를 count 내림차순으로 정렬
  7. **위치 그룹화**: 결과를 차례로 보면서, 기존 그룹 대표(`g[0]`)와의 유클리드 거리가 **35px 미만**이면 그 그룹에 넣고 아니면 새 그룹을 만든다. 같은 초상화 위치에서 경쟁하는 템플릿(같은 캐릭터의 다른 의상 등)을 대안으로 남기기 위함
  8. `postMessage({type:"done", groups})`, 예외가 나면 `{type:"error", message}`
- "신뢰도"는 inlier 수(`count`)와 비율(`ratio`, UI에는 안 보임)뿐이다. UI에는 "특징점 N개 일치"로만 표시하고 자동 선택은 하지 않는다. 사람이 확인하는 것을 전제로 한 설계.
- 메시지 프로토콜:
  - main → worker: `{kind: "cards"|"supports", image: ImageData}` (사진마다 1회, 같은 worker를 재사용)
  - worker → main: `{type:"progress", done, total}` | `{type:"done", groups: Array<Array<{id, count, ratio, x, y}>>}` | `{type:"error", message}`

### 2.5 상세보기 / 기타
- cards/supports 탭에는 상세 dialog, 정렬 옵션, 페이지네이션, 가상 스크롤이 없다. 이미지는 `loading="lazy"`만 쓴다.
- 일본어 원문(`title`, `commonName`, `character.*`)은 표시하지 않는다.

### 2.6 character-search.js (선택형 select 검색 보강)
**cards/supports 목록 검색과는 별개다.** 가계도와 추천 화면의 `<select>`에 검색 입력을 덧붙이는 범용 데코레이터다.
- `installCharacterSearch($("#content"))`를 앱 시작 때 한 번 호출한다. `MutationObserver(root, {childList, subtree})`로 DOM이 바뀔 때마다 `decorate()`.
- 대상 select: `select[data-self-pair], select[data-slot], select[data-field="runner"], select[data-required], select#rec-runner, select[data-rental-slot]`. `data-image-picker`가 있으면 제외한다(inheritance-picker.js가 설정). `WeakSet`으로 중복 설치를 막는다.
- 제목(접근성 라벨): data-self-pair → "자가 계통 보유마 N", data-slot → slotNames[i](최종 육성마/부모 1/부모 2/조부모 1-1/1-2/2-1/2-2), data-required → "필수 계승기 N", data-rental-slot → "대여 계통 N", #rec-runner → "본육성 주자", 그 외 → "자동 가계도 주자"
- 설치할 때 select의 옵션 `{value, text}` 스냅샷을 떠 둔다(value가 빈 것은 제외). **select 옵션이 나중에 바뀌어도 스냅샷은 갱신되지 않는다.**
- UI: `div.character-search > input[type=search][autocomplete=off][aria-controls] + small.character-search-status[role=status] + div.character-search-results`를 select 앞에 삽입한다. placeholder는 data-required이면 "계승기 이름·캐릭터 검색", 아니면 "이름·의상으로 검색".
- **매칭**: `normalize = text.normalize("NFKC").toLocaleLowerCase("ko").replace(/\s+/g,"")`. 공백을 모두 지운 뒤 부분 문자열 일치. 대상 문자열은 `option.text + " " + aliases[value]`.
  - 별칭(하드코딩): `100202: "수영복 수스즈 수즈카"`, `106601: "터보"`, `113301: "크로노"`
  - **초성 검색은 없다.** 한글 자모 분해나 퍼지 매칭도 없다.
- 결과는 최대 20개 버튼이다. status는 `"{n}개 검색됨"`, 20개를 넘으면 `" · 앞의 20개 표시, 더 입력하면 좁혀집니다."`, 결과가 없으면 "검색 결과가 없습니다. 다른 이름이나 의상명으로 검색하세요."
- 버튼(`aria-label="{title} 선택: {text}"`)을 클릭하면 `select.value = value`, 입력을 비우고, `select.dispatchEvent(new Event("change", {bubbles:true}))`. 기존 change 핸들러를 그대로 재사용한다.
- 키보드: IME 조합 중(`isComposing`)이면 무시한다. Escape는 입력을 지우고, Enter는 첫 결과를 클릭하고, ArrowDown은 첫 결과 버튼으로 focus를 옮긴다(그다음 화살표 이동은 구현되지 않음).

---

## 3. 도메인 로직

### 3.1 engine.js (적성 등급 / 인자 보정)
- `grades = ["", "G","F","E","D","C","B","A","S"]`. 적성 값 1..8을 문자로 바꾼다(catalog 적성은 1..7, 즉 G..A).
- `requiredStars(from, to)`: 적성을 `from`에서 `to`로 올리는 데 필요한 같은 종류의 인자 ★ 합계.
  - `steps = max(0, to - from)`. `steps > 4`이면 `null`(불가), `0`이면 0, 그 외에는 `1 + (steps-1)*3`
  - 1단계 1★, 2단계 4★, 3단계 7★, 4단계 10★
- `boost(stars)`: ★ 합계에 따른 적성 상승 단계. `≥10 → 4`, `≥7 → 3`, `≥4 → 2`, `≥1 → 1`, 0 → 0 (requiredStars의 역함수)
- `startGrade(base, stars) = min(7, base + boost(stars))`. 상한은 A(7). 인자 계승으로는 S가 안 된다는 전제
- `requirements(card, target={dirt:4, mile:6})` → `{dirt: requiredStars(aptitudeDirt, 4 /*D*/), mile: requiredStars(aptitudeMile, 6 /*B*/)}`. app.js에서 import하지만 **사용하지 않는다**(campaign-engine.js에 비슷한 함수가 따로 있음).
- `validatePedigree(slots, cards, mandatory=[])` → 오류 메시지 배열(중복 제거)
  - slots[0]이 없으면 `["최종 육성마를 선택하세요."]`만 반환
  - 비어 있는 슬롯이 있으면 "부모와 조부모 6칸을 모두 선택하세요."
  - mandatory id가 slots[1..2]에 없으면 "필수 계승기 캐릭터를 직계 부모에 배치하세요."
  - 트리 관계 `[child, a, b]`: `[0,1,2]`, `[1,3,4]`, `[2,5,6]`. 자식과 부모가 같은 `characterId`이면 "육성 대상과 부모에 같은 캐릭터를 사용할 수 없습니다.", 두 부모가 같은 characterId이면 "부모 두 칸에 같은 캐릭터를 사용할 수 없습니다."
  - 같은 캐릭터라도 의상이 다르면 같은 characterId로 본다(비교 키가 characterId).

app.js `basePlanner()`/`planner()`에서 쓰는 방식(planner 탭 상단):
- 슬롯마다 `starsNeeded(c, trainingTargets(c))`(lineage.js)를 써서 "클래식 루트 시작 최소 보정: 잔디 n★ / 더트 … / 시작 보정 불가"를 표시한다.
  - `CLASSIC_TARGET = {dirt:4(D), mile:6(B), middle:6, long:6}`
  - `trainingTargets(card)`: 잔디·더트 기본 적성이 같으면 둘 다 7(A). 아니면 높은 쪽(주력)이 7(A), 반대쪽이 4(D)
- 최종 주자: 적인자 6칸(`state.redFactors`)의 dirt·mile ★ 합으로 `startGrade(aptitudeDirt, total)`과 `startGrade(aptitudeMile, total)`을 계산해 "최종 육성 시작: 더트 X / 마일 Y"를 보여 준다.
- 적인자 select 옵션은 `raceTypes(state.lineagePlan?.race || state.generalPlanner || {surface:"turf", distance:2200, style:"2"})`로 제한한다. 즉 [마장, 거리 구분, 각질]. 범위 밖이면 경고한다.

### 3.2 foundation-factors.js (`foundationFactorAssignments`, generator)
가계도 탐색(lineage.js 553)에서 증조부·고조부 4칸(보이는 조상 4명)에 둘 "보정용 적인자" 조합을 열거하는 백트래킹 generator다.
- 입력: `globalNeed`(4칸 합계 필요량 `{type: stars}`), `childNeeds[2]`(왼쪽 [0,1]과 오른쪽 [2,3] 쌍별 필요량), `fixedSources`(이미 고정된 인자 출처 `{type, stars}[]`), `indices`(4개 노드 인덱스), `locks`(인덱스별 `{factor?, cardId?}`), `output`(대회용 출력 인자 타입), 옵션 `{shouldStop, allowedTypes(i)}`
- 요구사항 3개: `{positions:[0,1,2,3], need:globalNeed, sources:fixedSources}`, `{[0,1], childNeeds[0]}`, `{[2,3], childNeeds[1]}`. need 값에 `null`(불가)이 하나라도 있으면 바로 종료한다.
- 후보 타입 `useful` = childNeeds·globalNeed에서 양수인 타입 ∪ {output, "turf"}
- 칸별 domain: lock에 factor가 있으면 그 factor 하나만. 없으면 `useful` 중 `allowedTypes(i)`를 통과한 타입마다 `{type, stars:3}`. **잠기지 않은 칸은 항상 3★로 가정한다.**
- 가지치기 `possible()`: 요구사항마다, 고정 출처 합 + (배정된 칸은 실제 값, 미배정 칸은 domain 안 해당 타입 최대 ★)이 need 이상인지 본다(낙관적 상한).
- `walk(slot)`: 0..3을 깊이 우선으로 배정하고, slot이 4가 되면 `assigned` 복사본을 yield한다. `shouldStop()`을 자주 확인해 탐색을 끊을 수 있다.

### 3.3 race-conditions.js
- `distanceType(distance)`: `<1600 → "short"`, `≤1800 → "mile"`, `≤2400 → "middle"`, 그 외 `"long"`
- `distanceTypeId(distance)`: short=1, mile=2, middle=3, long=4. 스킬 조건 `distance_type`과 대응(recommendation-engine.js)

### 3.4 FACTORS (lineage.js, app.js에서 사용)
`{turf:"잔디", dirt:"더트", short:"단거리", mile:"마일", middle:"중거리", long:"장거리", runner:"도주", leader:"선행", betweener:"선입", chaser:"추입"}`
각질 매핑: `{1:"runner", escape:"runner", 2:"leader", 3:"betweener", 4:"chaser"}`(기본 leader). 카드 적성 필드는 `"aptitude" + Capitalized(type)`.

---

## 4. 데이터 모델

### 4.1 `data/catalog.json` (1.1MB)
최상위: `{source, collectedAt, koreanReleaseVerified, cards[], supports[], skills[], relations[]}`
- `source`: `https://xn--gck1f423k.xn--1bvt37a.tools` (= `ウマ娘.攻略.tools`)
- `collectedAt`: `"2026-10-26T06:36:24.771Z"`, `koreanReleaseVerified: false`

**cards[] (271개, 캐릭터 135명)**: 육성 우마무스메(의상 단위)
```json
{"id":"110802", "publishedAt":"$D2026-10-13T03:00:00.000Z",
 "talentSpeed":8,"talentStamina":0,"talentPow":0,"talentGuts":8,"talentWiz":14,      // 성장률 %
 "aptitudeTurf":7,"aptitudeDirt":1,"aptitudeShort":1,"aptitudeMile":7,"aptitudeMiddle":7,"aptitudeLong":5,
 "aptitudeRunner":1,"aptitudeLeader":5,"aptitudeBetweener":7,"aptitudeChaser":7,     // 1=G … 7=A
 "rank":3, "title":"[Claret Nosferatu]", "limited":false, "characterId":1108,
 "commonName":"赤ドゥラ", "dressId":110840, "ev":false,
 "character":{"id":1108,"name":"ドゥラメンテ","castId":101,"alphabetId":"duramente","uiColorSub":"4e4e4e","uiColorMain":"bf3344","alphabetName":"Duramente","uiSpeechColor1":"cd355c"}}
```
- `id`는 **문자열**. `rank` 분포는 3:249, 2:13, 1:9(초기 ★). `limited`·`ev`가 true인 것은 2개
- `publishedAt`은 `"$D"` 접두사가 붙은 날짜(RSC/superjson 직렬화 흔적. 일본 서버 기준). **앱은 쓰지 않고 출시는 ko.release로 판정한다**
- 앱에서 실제로 쓰는 필드: `id`, `characterId`, `aptitude*`(+ 추천·가계도 모듈에서 talent 등)

**supports[] (563개: SSR 316 / SR 101 / R 146)**
```json
{"id":30321, "name":"ドゥラメンテ", "title":"[“最強”なる眷属]", "rarity":3, "command":2,
 "publishedAt":"$D2026-09-30T03:00:00.000Z", "ev":true, "linkScenarioIds":[]}
```
- `id`는 **숫자**(cards와 타입이 다름. 앱은 항상 `String(c.id)`로 비교)
- `rarity` 1=R, 2=SR, 3=SSR. `command`는 0=스피드, 1=스태미나, 2=파워, 3=근성, 4=지능, 5=친구, 6=그룹 (SSR 분포 72/55/58/60/55/11/5)
- `linkScenarioIds`: 예 `["aoharu","smd"]`(시나리오 링크)
- 주의: app.js `deck()`의 `catalog.supports.find(...)?.name`은 일본어 이름이다(데드 코드)

**skills[] (990개)**: 컬렉션·셸 코드에서는 **사용하지 않는다**(약 913KB, catalog의 80%). 스킬 기능은 별도의 `data/skills.json` 등을 쓴다.
```json
{"id":414011,"rarity":6,"groupId":41401,"groupRate":1,"gradeValue":633,"skillCategory":4,"tagId":"401/814",
 "activateLot":1,"iconId":20366,"needSkillPoint":null,"skillName":"…","skillDesc":"…","cardIds":"100503,102201,…"|null,
 "supportCardIds":"10028,…"|null,"skillNameKana":"…","precondition1":"distance_type==3@distance_type==4","precondition2":"",
 "characterCardId":null,"effectPatterns":[{"baseTime":30000,"cooldownTime":300000,"effects":[{"value":4500,"target":27,"rangeType":1,"rangeValue":0}],
 "conditions":[{"behind_near_lane_time":[{"sign":">=","value":"3"}]}],"preconditions":[]}],"popularityParams":[{"type":"スピード","val":60}]}
```

**relations[] (6개 카테고리)**: 계승 상성 그룹. 셸이나 컬렉션 코드에서는 사용하지 않는다(상성은 `data/affinity.json`을 씀).
```json
{"id":52,"name":"距離適性","order":1,"successionRelations":[
  {"id":54061,"relationType":3003,"relationPoint":7,"relationName":"中距離グループ","successionRelationCategoryId":52,"characters":[{"id":1014},…]}]}
```
카테고리: 52 距離適性(4그룹, pt7) / 53 脚質適正(4, pt7) / 54 コース適性(2, pt7) / 55 学年(6, pt2) / 56 寮(3, pt2) / 57 元性別(2, pt1)

### 4.2 `data/ko.json` (136KB, 출처 `https://gametora.com/ko/umamusume`, collectedAt `2026-10-26T06:40:56.014Z`)
```json
{ "source": "...", "collectedAt": "...",
  "cards":    { "100101": {"name":"스페셜 위크","title":"[스페셜 드리머]","release":"2022-06-20"}, ... },   // 272개 (catalog에 없는 100903 하나 더)
  "supports": { "10001":  {"name":"스페셜 위크","title":"[트레센 학원]","release":"2022-06-20"}, ... },      // 566개 (추가 30322, 30323, 10149)
  "skills":   { "10071":  {"name":"파란주의포!","description":"…"}, ... } }                                // 446개. 앱에서 사용 안 함
```
- `release`: `"YYYY-MM-DD"` 또는 `null`(카드 58개, 서포트 99개가 null이고 미출시 또는 출시일 미확인)
- 카드는 id 문자열 키로 매핑된다. catalog의 모든 카드와 서포트가 ko에 있다.

### 4.3 `data/vision-templates.json` (21.9MB)
배열 587개 = cards 271 + supports 316(SSR 전부). 각 원소:
```json
{"kind":"cards", "id":"110802", "w":400, "h":400,
 "points":[[226.0,133.0],[78.0,334.0], ...],   // 정확히 650개, 템플릿 이미지 좌표(px)
 "des":"<base64>"}                              // 650 × 32 bytes ORB 디스크립터 = 20,800 bytes (base64 약 27.7KB)
```
- 템플릿 크기: cards 400×400, supports 300×400. 도감 이미지(`assets/{kind}/{id}.png`)에서 오프라인으로 계산한 것으로 추정
- `w`/`h`는 worker에서 쓰지 않는다
- `id`는 모두 문자열. 카탈로그와 1:1로 대응한다(카드 271/271, SSR 316/316)

### 4.4 참조 파일·자산 경로 전체 목록

| 경로 | 참조 위치 | 비고 |
|---|---|---|
| `data/catalog.json` | app.js | 앱 시작 시 필수 |
| `data/ko.json` | app.js | 앱 시작 시 필수 |
| `data/vision-templates.json` | ownership-worker.js | 사진 등록 시 |
| `vendor/opencv.js` | ownership-worker.js (`importScripts`) | **미러에 없음** |
| `assets/cards/{cardId}.png` | app.js list, ownership-import, lineage-view, tree-workspace 등 | 미러에 없음 |
| `assets/supports/{supportId}.png` | app.js list, ownership-import, recommendations, deck-details 등 | 미러에 없음 |
| `assets/fonts/choco-cookie-web.ttf` | typography.css `@font-face "ChocoCookie"` (size-adjust 125%) | 미러에 없음 |
| `vendor/factor-ocr/tesseract.min.js` 등 | factor-recognition.js, skill-budget-ocr.js | 다른 범위, 미러에 없음 |
| `data/skills.json`, `events.json`, `skill-margins.json`, `skill-details.json`, `support-performance.json`, `leader-guide-6191261.json`, `cm39-guide.json`, `affinity.json`, `inherited-skills.json`, `lineage-feature-audit.json` | 각 탭 모듈 | 미러에 있음 |
| `data/factor-catalog.json`, `data/factor-details.json` | factor-evaluation.js | **미러에 없음** |
| `candidate-batch.js`, `precise-search.js` | candidate-batch-worker.js, planner-worker.js에서 import | **미러에 없음** |
| 외부 링크 | `https://gametora.com/ko/umamusume/characters` | 출처 표기 |

이미지 경로 규칙: `assets/{type}/{id}.png`. `type`은 `cards` 또는 `supports`이고 id는 catalog id를 그대로 쓴다(카드 6자리 문자열, 서포트 5자리 숫자). 로드에 실패하면 `visibility:hidden`(자리는 유지).

---

## 5. 스타일 / 테마 요약 (재구현 참고)

- CSS 레이어가 3~4겹으로 덮여 있다. `style.css`(초기 사이드바형 민트 테마, `.welcome`/`.hero-art`/`.topbar`/`.aside-note` 등 HTML에 없는 셀렉터가 많음) → `collection.css` 1단(상단 가로 nav, 녹색 컴팩트) → `collection.css` 2단 "Original racecourse artwork"(최종 테마) → 개별 파일.
- **최종 테마**:
  - body 배경은 인라인 SVG 경마장 일러스트(하늘 그라데이션 + 잔디 + 트랙), `fixed cover`
  - `.brand`/`.local` 바 `#514668`(보라), brand-mark `#93c934` 원형
  - nav: 가운데 정렬, 버튼은 `linear-gradient(#fff,#f5f3f8)`이고 active는 `linear-gradient(#87c945,#65a62c)` 흰 글자
  - `main`: `max-width:1280px`, 반투명 `#faf9fdef` 패널, radius 5
  - `h1`: `#5d5073` 배경, 흰 글자, `skew(-7deg)`, 오른쪽 `#a7d65f` 5px 보더
  - `.actions .primary`: `linear-gradient(#8ecf48,#69aa2d)`. `#page-help`는 `#625078` 배경
  - `#stats`: flex 한 줄, 칸 사이 세로 구분선, 숫자 `#5e4c78` 16px
  - 그리드: `repeat(auto-fill, minmax(128px,1fr))`, gap 10. 600px 이하에서는 3열. 카드 이미지 높이 148px(모바일 110), 체크무늬 배경
  - 보유 카드: 테두리 `#8bb84b`, `::after "✓ 보유"` 배지 `#78a839`
  - 토큰 `--ink:#39344e; --mint:#458424; --line:#dad8e2; --paper:#f8f7fb`
- 폰트: typography.css가 `ChocoCookie`를 `!important`로 전체 강제한다(button, input, select, dialog, svg text까지).
- 반응형 브레이크포인트: 1600/1500/1100/900/760/600/550px.
- dialogs.css: 공용 dialog 스킨(`.tw-dialog`, `.inheritance-dialog`, `.deck-detail-dialog`, `.guide-dialog`, `.page-help-dialog` 헤더). 백드롭 `#122a35a3` + `blur(3px)`. 대부분 가계도·덱 모듈용이다. 사진 등록 dialog는 `ownership-import.css`(폭 `min(960px,94vw)`, sticky header/footer `#edf3e5`).

---

## 6. 문제점 / 리팩토링 포인트

### 6.1 구조·결합도
1. **app.js가 갓 모듈이다**: 부트스트랩, IDB, 라우팅, 컬렉션 UI, 수동 planner, 스크린샷 보관함, 백업 검증(다른 탭의 스키마까지 알고 있음), 붙여넣기 라우팅이 한 파일에 섞여 있다. 탭마다 `mount(root, ctx)`/`unmount()` 인터페이스를 갖는 독립 feature 모듈로 나누는 것이 좋다.
2. **state를 공유하고 변경한다**: 모든 모듈이 같은 `state` 객체를 받아 직접 고치고 `save()`를 부른다. 스키마 소유권이 없다(예: `recommendations`는 campaign.js, recommendations.js, factor-evaluation.js, skill-budget.js, tree-workspace.js가 모두 읽고 쓴다). 재작성할 때는 slice별 store와 action 함수, 스키마(zod 등)를 두는 편이 낫다.
3. **백업 검증 로직이 흩어져 있다**: 구 형식 복원 검증(app.js 486–608)이 generalPlanner, recommendations 등 다른 모듈의 내부 스키마를 하드코딩하고 있다. 각 slice가 `validate`/`migrate`를 갖게 해야 한다.
4. **catalog를 mutation한다**: `c.ko = ...`를 원본 객체에 붙인다. 정규화된 ViewModel(`{id, characterId, nameKo, titleKo, releaseKo, ...}`)을 한 번 만들어 주입하는 편이 낫다.
5. **탭 이동이 DOM 클릭에 의존한다**: `navigate(view)`가 `querySelector('[data-tab=..]').click()`이다. 라우터 함수(+ URL hash/history)로 바꾸면 새로고침해도 탭이 유지되고 딥링크도 가능하다.
6. **body.dataset.view로 비동기 렌더를 가드한다**: 탭마다 토큰이나 AbortController를 쓰는 것이 더 견고하다.

### 6.2 중복
- `esc()`가 16개 모듈에 복붙되어 있다. 이미지 경로 문자열 `assets/cards/…`도 여러 곳에 있다(경로 헬퍼가 필요).
- 검색 구현이 세 가지다. ① list의 단순 `toLowerCase().includes`, ② character-search의 NFKC + 공백 제거 + 별칭, ③ 사진 등록 수동 검색(`trim().toLowerCase().includes`). 공통 `matchText(query, item)`(정규화, 별칭, 초성까지)로 합쳐야 한다.
- `slotNames` 배열이 app.js와 character-search.js에 중복되어 있다. `requirements()`(engine.js)와 campaign-engine.js 155에도 비슷한 코드가 있다.
- 파일을 base64로 바꾸는 코드가 profile-backup.js(16384 청크)와 factor-storage.js(32768 청크)에 따로 있다.

### 6.3 죽은 코드 / 하드코딩
- `deck()`(app.js 290–312)는 호출되지 않는다(deck 탭은 recommendations.js가 렌더). `data-lock` 필수 계승기 체크박스는 `${false ? ... : ""}`라서 항상 꺼져 있다. `#clearLocks` 버튼은 여전히 렌더된다.
- import했지만 안 쓰는 것: `requirements`, `selectCampaignRunner`.
- 쓰이지 않는 상태 필드: `plannerTarget`, `campaignRevision`, `affinityRecord`, `deck`(구), `mandatory`(사실상).
- 쓰이지 않는 데이터: `catalog.skills`(약 913KB), `catalog.relations`, `ko.skills`. 시작할 때 받는 페이로드의 80% 이상이 낭비다.
- style.css에 HTML에 없는 셀렉터가 많다(`.welcome`, `.hero-*`, `.topbar`, `.aside-note`, `.mini-track`, `.orbit` 등). 테마가 덮어쓰기로 쌓여 있다.
- 하드코딩: `supportTypes` 라벨, 별칭 3개, 이미지 인식 상수(1100px, 0.72, 4px, 8, 0.4, 35px, 썸네일 110×130), 필터 기본값 SSR, 탭 설명과 manuals 문구, `"cm39"`/`"loh12"` 이벤트 id, 수동 planner 기본 레이스 `{turf, 2200, "2"}`.

### 6.4 버그·엣지 케이스
- 토스트 타이머가 겹친다(앞 타이머가 뒤 메시지를 숨김).
- `#restore`의 input value를 초기화하지 않아 같은 파일을 다시 고를 수 없다.
- `receipt-workspaces`는 **내보낼 때만** IDB에 기록된다. 영수증 작업 공간은 사실상 자동 저장되지 않으며, 마지막 내보내기 시점의 스냅샷이 시작할 때 복원된다.
- 내보내기 파일명 날짜는 UTC이고, 출시 판정 `today`는 KST다. 또 `today`는 로드할 때만 계산하므로 자정을 넘기면 갱신되지 않는다.
- 사진 등록에서 "선택한 사진 제거"를 누르면 모든 사진의 결과(rows)가 지워진다.
- 사진 간 중복 제거는 그룹 대표 id만 본다. 대안 select로 id를 바꾸면 같은 id 행이 중복될 수 있다(apply 때 Set으로 최종 중복은 제거됨).
- worker를 실행할 때마다 새로 만들어 21MB 템플릿을 다시 fetch하고 JSON.parse한다. 템플릿 base64도 매번 디코드한다.
- `find(r.id)`가 undefined이면 `label(undefined)`에서 TypeError가 난다(템플릿과 카탈로그가 어긋나면 발생).
- 목록에서 "보유만" 중 체크를 해제해도 즉시 사라지지 않는다(의도일 수도 있음).
- 통계의 "등록한 SSR/캐릭터"는 출시 필터와 무관한 원시 길이라 도감 수와 기준이 다르다.
- 구 형식 복원은 다른 IDB 키(screens, factor-images 등)를 그대로 두고 profile만 바꾼다. 통합 형식은 전부 교체 후 reload한다. 동작이 일관되지 않다.
- `character-search`는 select 옵션 스냅샷을 갱신하지 않는다. 옵션이 다시 렌더된 select는 새 요소라 다시 설치되지만, 같은 요소의 옵션만 바뀌면 검색 결과가 낡는다.
- `say`나 `render`의 innerHTML 재생성 때문에 입력 focus가 사라지는 경우가 있다(list의 검색창은 paint만 다시 그리므로 괜찮음).

### 6.5 성능
- 검색 입력마다 grid 전체(최대 563개)를 innerHTML로 다시 만들고 핸들러를 다시 바인딩한다. 디바운스, 키 기반 diff, 이벤트 위임이 필요하다.
- `isOwned`가 `Array.includes`로 O(n)이다. 필터와 렌더에서 반복 호출되므로 `Set`으로 바꾸는 것이 좋다.
- `validIds`가 `list.some`으로 O(n·m)이다. id Set이 필요하다.
- `save()`는 토글 하나에도 state 전체(factorEvaluation, lineagePlan 등 큰 객체 포함)를 structured clone해 IDB에 쓴다. slice별 키로 나누는 것을 권한다.
- 통합 프로필 백업은 모든 Blob을 base64 문자열로 메모리에 올리고 `JSON.stringify`한다. 사진이 많으면 메모리 피크가 크다. 스트리밍 zip(예: 이미지는 별도 엔트리)을 고려할 만하다.
- 시작할 때 catalog(1.1MB)와 ko(136KB)를 top-level await로 직렬 로드한다(`Promise.all`이 아님). 그동안 UI가 비어 있다(로딩 표시 없음).

### 6.6 재작성 권장 구조(요약)
- `core/`: `db.ts`(IDB 래퍼, slice 키), `store.ts`(slice + 구독), `router.ts`(hash 기반, `mount/unmount`), `toast.ts`(큐), `dialog.ts`(공용 모달 + focus trap), `search.ts`(정규화, 별칭, 초성), `assets.ts`(경로 헬퍼), `escape.ts`
- `data/`: `catalog.ts`(catalog와 ko를 병합한 ViewModel, 필요한 필드만 남긴 빌드 산출물), `release.ts`(KST 기준일, 출시 판정)
- `features/collection/`: `CollectionPage(type)`, `StatsBar`, `CollectionFilters`, `CollectionGrid`(이벤트 위임)
- `features/ownership-import/`: `PhotoImportDialog`, `vision.worker.ts`(템플릿 1회 로드와 디코드 캐시, 상수는 config로), `jsonImport.ts`
- `features/backup/`: `pack/unpack`, slice별 `validate/migrate` 레지스트리, 버전 필드 기반 마이그레이션
- 도메인: `engine.ts`(grades, requiredStars, boost, startGrade, validatePedigree), `race.ts`(distanceType), `foundationFactors.ts`를 순수 함수로 두고 단위 테스트를 붙인다.
