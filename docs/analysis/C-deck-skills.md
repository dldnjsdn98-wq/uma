# C. 인자작 덱(`deck`) · 스킬 도감·필수 지정(`skills`) · 서포트 성능 데이터 분석

대상 소스: `(배포본 미러)/` (minified ES module들. 읽기용 prettier 결과는 `(배포본 미러)/`에 둠)
분석 범위 모듈: `recommendations.js`(메인 뷰, 736줄 포맷 기준), `recommendation-engine.js`, `balanced-deck.js`, `deck-details.js`, `leader-guide.js`, `support-performance.js`, `support-search.js`, `special-skill-routes.js`, `event-rules.js`, `skill-information.js`, 그리고 같이 엮인 `factor-information-view.js`, `campaign.js`, `campaign-profiles.js`, `race-conditions.js`, `app.js`.
실제 데이터로 엔진 함수를 node에서 돌려 확인한 수치도 함께 적었다(§2.9).

---

## 0. 한눈에 보는 구조

```
app.js
 └─ render(): tab === "deck" | "skills"
      → renderRecommendations({root:#content, state, save, catalog, available, isOwned, label, mode: tab})
           ├─ data: skills.json, events.json (최초 1회, 모듈 변수 캐시)
           │        support-performance.json (최초 1회, mode 상관없이 로드)
           │        cm39-guide.json (campaign.getCampaign)
           │        leader-guide-6191261.json (최초 1회)
           │        factor-details / skill-details / skill-margins (installSkillInformation이 프리페치)
           ├─ recommendation-engine: families, rankSkills, compareSkills, acquisition,
           │                         additionalCards(rankCards), recommendationPool, (suggestDeck: 미사용)
           ├─ balanced-deck: balancedDeck, BALANCED_WEIGHTS  ← support-performance.relativePerformance
           ├─ leader-guide: matchesLeaderGuide, renderLeaderGuide(planFactorPreset)
           ├─ campaign / campaign-profiles: getCampaign, selectCampaignRunner, initializeCampaignProfile, presetDeck
           ├─ support-search: installSupportSearch (select → 검색형 fieldset)
           ├─ support-performance: renderPerformance (지연 로딩 details)
           ├─ special-skill-routes: isScenarioOnly, specialRouteStatus
           ├─ factor-information-view: installSkillInformation (스킬 상세/인자 도감 다이얼로그)
           └─ deck-details: installDeckDetails / disposeDeckDetails (deck 모드만, DOM을 다이얼로그로 재배치)
```

- `deck`과 `skills` 탭은 **같은 함수**(`renderRecommendations`)가 `mode`만 바꿔 그린다. `skills` 모드는 deck 전용 패널(본육성 덱, 인자작 덱 추천, 공략, 비교, 성능 DB, deck-details 다이얼로그화)을 생략하고 "대회와 주자 설정 + 직접 입력 대회 + 스킬 검색·북마크·필수" 패널만 남긴다.
- 모든 상태 변경은 `r.xxx = …; await save(); redraw()` 패턴이다. `redraw`는 `renderRecommendations`를 다시 호출해 **화면 전체를 innerHTML로 다시 만든다**.
- 영속 저장소는 localStorage가 아니라 **IndexedDB** `uma-factor-local`(v1) / objectStore `state` / key `"profile"`에 상태 객체 전체를 넣는다(`app.js`의 `save()`). 이 범위의 모듈은 localStorage를 쓰지 않는다(앱 전체에서 localStorage는 `receipts.js`의 `receiptNumber` 하나뿐).

---

## 1. 기능 상세 (사용자 관점)

### 1.1 탭 진입과 공통 헤더

- 사이드바 버튼: `data-tab="deck"` (제목 "인자작 덱", 설명 "대회와 주자에 맞춰 보유 카드로 인자작 덱을 준비하세요."), `data-tab="skills"` (제목 "스킬 도감 · 필수 지정", 설명 "필요한 스킬을 찾고, 북마크와 필수 스킬로 정리하세요.").
- `? 사용 설명서`(page-help.js) 내용
  - deck: "본육성에서 부족한 스킬을 인자로 남길 수 있도록 인자작 대상을 비교하고 덱을 준비합니다." 단계: ① 대회·각질·본육성 주자 → 본육성 카드 선택 ② 인자작 대상 말·카드 선택 또는 추천 구성 실행(그림을 누르면 선택창) ③ 인자 추천 결과에서 남길 스킬 확인(내장 스킬도 비교, 상세 경로는 상세창).
  - skills: ① 대회·각질 맞춘 뒤 이름 검색 ② 스킬 이름 클릭 → 효과·조건 ③ 북마크·필수 체크. "필수여도 마장·각질이 맞지 않으면 추천 점수에서 제외".
- 진입 시 `recommendations.css`를 `<link id="recommendation-style">`로 동적 추가(미러에는 이 CSS 파일이 없음).
- `app.js`에는 예전 단순 덱 화면 `deck()` 함수가 남아 있지만 `render()`에서 호출되지 않는 **죽은 코드**다.

### 1.2 도메인 용어

| 용어 | 의미 | 상태 필드 |
|---|---|---|
| 본육성 | 최종으로 대회에 내보낼 말을 육성 | `r.runner`(의상 card id), `r.mainDeck[6]` |
| 인자작 | 부모가 될 말을 육성해 흰 인자(스킬 인자)를 남기는 육성 | `r.factorRunner`, `state.deck[6]` |
| 대여 슬롯 | 6번 칸(index 5). 미보유 카드 1장 허용 | — |
| 북마크 | 관심 스킬. 점수 60 | `r.bookmarks[]` (skill id 문자열) |
| 필수 | 반드시 확보할 스킬. 점수 1000, 덱 추천에서 사전식 최우선 | `r.required[]` |
| 공략 추천 | 대회/공략 데이터가 각질별로 추천하는 스킬 이름. 점수 40 | `event.recommendedByStyle[style]` |
| 같은 계열(family) | 하위/상위(○/◎, 흰/금, 계승 버전) 묶음 | `families()` |

보유 판정(`app.js isOwned`): 서포트는 **R·SR(rarity<3)은 항상 보유로 간주**, SSR은 `state.ownedSupports`에 id가 있으면 보유. 출시 판정 `available(type)`: `ko.json`의 `release`가 오늘(Asia/Seoul) 이하, 또는 상단 "미출시·출시일 미확인 포함" 체크 시 전체.

### 1.3 "대회와 주자 설정" 패널 (deck·skills 공통)

입력:
1. **대회** `#rec-event`: `events.json`의 `events[]`(`cm39` 11월 챔미 CLASSIC, `loh12` LOH 예상). 변경 시 `r.event` 저장.
2. **각질** `#rec-style`: 옵션 `대도주(escape)`, `도주(1)`, `선행(2)`, `선입(3)`, `추입(4)`. "대도주"는 렌더 후 JS로 prepend되는 별도 옵션이다. 선택 시
   - `escape` → `r.pace="escape"`, `r.style="1"`(조건 판정은 도주로 처리)
   - 그 외 → `r.pace="normal"`, `r.style=value`
3. **최종 주자 · 의상** `#rec-runner`: `available("cards")` 전체(보유 여부 무관). 변경 시 `r.runner` 저장, `r.pace="normal"`로 리셋.

출력(요약 텍스트):
- `트랙명 · 잔디/더트 거리m · 우회전/좌회전/회전 미확인 · 봄/여름/가을/겨울/계절 미확인`
- `start ~ end · note · 날씨(맑음/흐림/비/눈) · 상태(양호/다습/포화/불량)`
- course가 있으면 `종반 시작 {course.spurtStart.meters}m · 오르막 N곳 · 내리막 M곳` (slope>0 / <0 개수)
- `자료 확인 {events.checkedAt} · 대회 조건 출처 링크 · (event.guide 있으면) "디시 선입 공략 참고"` 링크(라벨 "선입" 하드코딩)
- 경고: 오늘 > `event.end` → "이 대회는 종료되었습니다. 최신 공지를 확인하고 대회 데이터를 갱신해야 합니다." / `status==="estimated"` → "예상 일정·마장입니다. 한섭 확정 공지가 나오면 변경될 수 있습니다."

### 1.4 "다른 대회 · 마장 조건 직접 입력" (`<details>`, 공통)

- `r.useCustom`이면 펼친 상태로 시작.
- 체크박스 `#custom-enabled` "직접 입력한 조건 사용": 최초 체크 시 `r.customEvent = {...현재 event 복제, course:null, recommendedByStyle:{}}` 생성, `r.useCustom` 토글.
- 숫자 입력 7개(`data-custom`): ground(1~2), distance(100~4000), track(0~99999), turn(0~2), season(0~4), weather(0~4), condition(0~4). 0은 "미확인".
- 금지 스킬 textarea(줄마다 이름).
- "조건 적용": 모든 input이 `checkValidity()` && 값 존재가 아니면 `#custom-error`에 "입력 범위 안의 정수를 입력하세요." 통과 시
  `r.customEvent = {...event, ...입력값(Number||null → 0은 null), id:"custom", name:"직접 입력", trackName:"직접 입력 마장", course:null, note:"직접 입력한 조건", start:"", end:"9999-12-31", source:"#", guide:null, status:"custom", recommendedByStyle:{}, banned:[...] }`, `r.useCustom=true`.
- 사용자 안내: "공략 프리셋 없이 모든 주자·덱을 비교합니다." 실제로 `useCustom`이면 공략 그룹(guideGroup)·선행 개정 공략(leaderRevision) 모두 비활성.
- 주의: 금지 정책(`banPolicy`)은 `...event` 스프레드로 이전 대회 것이 그대로 따라온다(커스텀인데 cm39 banPolicy가 남을 수 있음).

### 1.5 deck 모드 화면 구성 (최종 DOM 순서)

DOM 삽입 순서가 복잡해서 최종 순서를 정리하면:

1. **"11월 챔미 공략 예시"** (goalPanel, prepend) — cm39-guide의 runners 버튼(`수영복 사일런스 스즈카 · 대도주`, `트윈 터보 · 대도주`, `크로노 제네시스 · 선행`). 클릭 → `selectCampaignRunner(state, id)`(§2.7). 공략 로드 실패 시 "공략 프리셋을 불러오지 못했습니다. 일반 스킬·덱 추천은 사용할 수 있습니다." 설명: "주자별 본육성 덱·북마크·필수 스킬을 따로 유지합니다… 대도주 전용 순위·경합·회복 시뮬레이션은 미구현입니다."
2. **"{대도주|선행} 공략 기본값"** (guideGroup이 있을 때만: `!useCustom && event==='cm39'` && style 2 → `leader`, style 1+pace escape → `escape`, 그 외 없음) — 그룹 note, 주자 condition, 각질 공략·무인도 시나리오 도움말 링크, "조건부 후보 (자동 필수 아님)", **공략의 인자작용 서포트 후보**(`guide.factorSupports` 11장 중 출시된 카드 이미지, "보유" / "미보유 · 대여 후보"), 근거 링크 `guide.sources[0]`.
3. 대회와 주자 설정 패널 (§1.3)
4. 직접 입력 details (§1.4)
5. **"본육성에 사용할 덱"**
   - 설명: 최종 주자 본체와 이 덱에서 얻을 수 있는 힌트·이벤트 스킬과 같은 계열은 인자작 추천 우선순위를 낮춤.
   - **본육성 편성 비교**(runner의 `mainDeckPresets`가 있을 때): "현재: {preset label | 직접 편집한 덱}", 프리셋마다 details — note, **현재 덱 대비 차이**(본육성 경로 추가 N개/감소 M개, 각각 최대 12개 스킬명), 카드 목록(미보유면 "(미보유 · 대여 필요)"), 근거 링크, 미보유 2장 이상이면 오류 문구, "이 편성 적용" 버튼(출시 목록에 없는 카드가 있으면 disabled + "출시 목록에서 확인되지 않는 카드가 있습니다.").
   - 6개 슬롯 select(`data-main`) → support-search로 검색형 picker로 교체됨. 1~5번 옵션: 보유 카드(`own`) + 현재 선택된 미보유 카드(유지용). 6번: 출시 카드 전체.
   - `#main-warnings`: 같은 캐릭터 중복 / 최종 주자와 같은 캐릭터 / 1~5번에 미보유 카드("{카드} 미보유: 대여는 6번 한 칸만 가능합니다.") / 빈 슬롯("비어 있는 본육성 슬롯이 있습니다. 보유 카드 또는 대여 카드로 채워 주세요.").
   - details "본육성 덱의 획득 가능 스킬 N개 보기": `acquisition(mainDeck, mainCharacter)` 키 목록.
   - 슬롯 변경 시 `r.mainDeckPreset="custom"`.
6. **"선행 인자작 · 10월 26일 개정 공략"** (`#leader-revision`, `matchesLeaderGuide` 통과 시만; §1.8)
7. **"인자작 덱 추천"** 패널
   - "현재 인자작 대상 말 · 의상" `#factor-runner` (`available("cards")`) → `r.factorRunner`.
   - 고정 안내문: 시나리오 무인도, "부적합 제외 → 유효 필수 확보 → 새 스킬·힌트·Pt·훈련 균형 평가" 순서, 자동 추천은 SSR만(R·SR 기본 제외).
   - 체크박스 `#rec-lower-rarity` "예외적으로 R·SR도 자동 추천·후보에 포함" → `r.includeLowerRarity`.
   - 하위 패널 **"자동 추천 성능 기준"**: "기본 비교 기준: SSR 풀돌·Lv50 …", 가중치 number input 4개(`data-balance-weight` = skill/hint/pt/training, 0~100, 기본 40/20/25/15). 유효하지 않거나 빈 값이면 무시. 변경 시 `r.balanceWeights` 저장.
   - 버튼 **"보유 5장 + 대여 1장으로 추천 구성"** `#suggest-deck` (성능 DB 로딩 실패 시 disabled) → `balancedDeck()` 실행 → `state.deck` 교체, `r.balanceReport` 저장(§2.4).
   - 인자작 6슬롯 select(`data-factor`): 1~5번 `own`, 6번 출시 전체.
   - `#coverage`: 덱 오류(`issues(state.deck, factorRunner)`) + **필수 스킬별 확보 상태**(§1.9). 필수가 없으면 "아래에서 필수 스킬을 지정하면 덱의 확보 여부를 표시합니다."
   - **deck-picture** "현재 인자작 덱 · 6장 구성"(§1.10). balanceReport가 유효하면 상단에 "성능 균형 추천 · 가정 Lv50 · 카드 경로 필수 확보 N개 · 미확보 M개" + notes.
   - **추가 후보 카드**: `additionalCards(...).slice(0,8)` — 카드 이미지, "필수 x개 · 북마크 y개 · 후보 z개", 상위 5개 스킬(본육성 중복이면 "(본육성 중복)"). 없으면 "현재 기준에서 추가로 확보할 스킬이 있는 후보가 없습니다."
8. **"무엇을 인자로 남기면 이득일까?"** 비교 패널(`.factor-comparison`, §1.11)
9. **"스킬 Pt · 힌트 · 훈련 성능 DB 비교"** details (펼칠 때 1회 `renderPerformance`, §1.12). 실패 시 "성능 데이터 로딩 실패 · 다시 화면을 열어 주세요."
10. **"스킬 검색 · 북마크 · 필수 지정"** 패널(§1.13)

그 후 `installDeckDetails(root)`가 위 요소 상당수를 **타일/버튼 + 모달 다이얼로그** 형태로 접는다(§1.14). 즉 실제 사용자는 대부분 "…보기" 버튼과 카드 그림 타일을 보게 된다.

### 1.6 skills 모드 화면 구성

1. 대회와 주자 설정(§1.3) — 대도주 옵션 포함
2. 직접 입력 details(§1.4)
3. 스킬 검색 · 북마크 · 필수 지정(§1.13) — 인라인(다이얼로그화 없음)

skills 모드에서도 `r.mainDeck`/`r.runner`로 계산한 `mainSkills`가 rankSkills에 들어가므로 "본육성 중복" 감점·표시가 적용된다(화면에는 본육성 덱 UI가 없는데 영향은 받음 → 혼란 포인트). 필수/북마크는 deck 탭과 **같은 `state.recommendations` 프로필**을 공유한다.

### 1.7 "필수 지정"이 흘러가는 곳

`r.required`(skill id 문자열 배열)는 다음에 영향:
1. `rankSkills` 점수 1000(적합할 때), 본육성 중복 감점(×0.15) 면제.
2. `balancedDeck`: `required = valid.filter(s => s.must && !body.has(s.id))` — 미확보 필수 희소도(scarcity)·개수로 사전식 우선 선택, multi-start 시드, 결과 `requiredCovered/missingRequired`.
3. `#coverage` 필수 확보 상세 목록.
4. 추가 후보 카드의 "필수 x개" 카운트, deck-picture 카드별 "필수 n개".
5. 비교 패널 필터 "필수 지정 · 충돌/경로 없음 포함".
6. `balanceSignature`에 포함 → 바뀌면 저장된 균형 추천 리포트 무효.
7. 캠페인 프로필별로 저장(`state.campaignProfiles[runnerId].required`). 공략 주자 선택 시 공략 그룹의 `required`(id 있는 것만)로 초기화.

다른 탭(가계도 `general-planner`의 "필수 계승기", 스킬 포인트 탭의 "필수 구매", 인자 자동평가의 `criteria.required`)은 **별개 필드**이며 이 `required`와 연결되지 않는다. 다른 탭이 재사용하는 것은 `state.recommendations.event`/`style` 뿐(skill-budget, factor-evaluation 기본값).

### 1.8 선행 개정 공략 (leader-guide)

활성 조건 `matchesLeaderGuide(guide, profile, event)`:
`guide.scope` 존재 && `!profile.useCustom` && `profile.event === scope.event("cm39")` && `String(profile.style) === scope.style("2")` && `event.track === 10009` && `event.distance === 2200` && `event.ground === 1`.

활성 시 효과:
- `event.recommendedByStyle[style]`에 `leaderRevision.recommended`(59개 이름)를 합집합 → 해당 스킬 점수 40(공략 추천).
- `#leader-revision` 패널 렌더:
  - 제목/설명 하드코딩: "선행 인자작 · 10월 26일 개정 공략", "11월 한신 잔디 2200m · 선행 · 무인도용 선택안… 공략의 스킬 목록은 필수 지정이 아닌 추천 가중치에 반영", "게시 2026-10-26 14:07", notes[0] + "직활강은 발동 위치에 따라 무효일 수 있습니다. 광명 내장은 크로노 제네시스 기준입니다."
  - 프리셋 4개(details): note, 카드 목록(`이름 #id`), "이 편성의 목표: targets", "풀돌 비교: SSR Lv50 (/ SR Lv45 · SR은 이 공략을 직접 선택할 때만 사용)", blocked 오류, 미보유 오류, 버튼 **"(SR 예외 포함 · )인자작 편성 적용"**(blocked면 disabled), **"목표 스킬만 북마크에 추가"**, 하위 details "공략 스킬과 카드 획득 경로 대조"(routes: 카드명 · 힌트·확률/이벤트·조건부, 없으면 "공략 표에는 있으나 현재 DB의 직접 경로 미확인 · 습득 확정 아님"), "편성 밖에서 보완할 항목: outside".
  - details "풀돌 성능 비교 · 공략 카드 11장": guide.cards × performance.metrics 표(데이터 파일에 미리 계산된 값).
  - details "기존 공략과 변경점·주의사항": addedCards, addedSkills, notes[1..], scope.scenarioEvidence.
- 적용 버튼: `planFactorPreset` 결과 deck을 `state.deck`에, `profile.factorGuidePreset = preset.id`, `profile.balanceReport = null`.
- 목표 북마크: `profile.bookmarks = unique([...bookmarks, ...targets.id])`.

### 1.9 필수 스킬 확보 상세 (`#coverage`)

각 필수 스킬 s(ranked에서 찾은 것)마다:
- `found = factorRoutes.has(s.id)` (현재 인자작 대상 본체+인자작 덱에 **정확히 같은 id**의 경로가 있는가)
- reason 우선순위:
  1. `!s.fit.valid` → `s.fit.reason` ("대회 금지 스킬" / "마장 또는 각질 조건 불일치")
  2. `s.inherited || s.rarity !== 1` → "고유·상위 스킬: 백인자 대상/하위 스킬을 별도 확인"
  3. found → "선택 대상·덱에 획득 경로 있음"
  4. 그 외 → `specialRouteStatus(s)?.status` 또는 "선택 대상·덱 경로 미확인 · 획득 불가 단정 아님"
- 표시: `<p class="ok|error">필수: {스킬명} — {reason}{duplicate&&valid ? " · 본육성 중복이어도 필수 유지"}{!valid ? " · 필수여도 추천·덱 점수 제외"}</p>`, 특수 경로가 있으면 route-info(라벨·상태·조건·근거 링크; deck-details가 "획득 경로 상세" details로 감쌈).
- 상단 오류: "같은 캐릭터의 서포트 카드가 중복되었습니다.", "주자와 같은 캐릭터의 서포트 카드는 사용할 수 없습니다."(인자작 대상 기준)

### 1.10 인자작 카드별 추천 근거 (deck-picture)

각 슬롯 i(0~5):
- 배지: `{i+1}번`, i==5면 "대여 가능 슬롯", 상태 "보유" / "미보유 · 대여 필요" / "미선택"
- 카드 이미지 `assets/supports/{id}.png`(onerror → "카드 이미지 없음"), 카드명
- balanceReport 행이 있으면: reason, "스킬 x · 힌트 y · Pt z · 훈련 w(누락 '미확인') / 성능 중복 보정 ×m · 가중 합계 t · 채택 시점의 새 스킬 기여 기준"(deck-details가 "가중 합계 t"만 밖에 두고 나머지는 details 안으로 이동)
- 유형(스피드/스태미나/파워/근성/지능/친구/그룹 = `command` 0~6) · 등급(R/SR/SSR)
- i<5 && 미보유 → "미보유 카드는 대여 슬롯에서 선택하세요."
- hits = comparison 중 `fit.valid && eligible && (hint∋id || event∋id)` → "적합한 인자 후보 N개 · 필수 M개", details "추천 이유 · 확보할 인자 후보": 스킬명(· 필수 · 북마크), "힌트 · 확률" 또는 "이벤트 · 조건부" · benefit 문구.
- 빈 슬롯: "＋ 카드를 선택하세요".

### 1.11 "무엇을 인자로 남기면 이득일까?" (비교 패널)

- 안내: 현재 인자작 대상·덱 → 최종 주자·본육성 덱 비교. 상태 문구: "최종 주자를 선택하세요." / "최종 주자 본체 데이터 미확인." / "인자작 대상 말을 선택하면 본체 스킬도 포함됩니다." / "인자작 대상 본체 데이터 미확인." / "본육성 덱이 미완성이라 중복 비교도 미완성입니다." + "본체 이벤트·무인도 개별 조건은 미확인일 수 있습니다."
- 결과 내 검색 `#comparison-search`(이름·설명·ID, NFKC/소문자/공백 제거)
- 표시 범위 `#comparison-filter`:
  - `priority`(기본) "추천 후보 · 적합한 일반 백인자": `(factorRoutes.length>0 || special?.scenario)` && `fit.valid && eligible`
  - `all` "현재 대상·덱의 모든 스킬": `factorRoutes.length>0 || special?.scenario`
  - `required` "필수 지정 · 충돌/경로 없음 포함": `must`
  - `special` "별도 획득 경로 · 시나리오/조건 확인": `Boolean(special)`
- 정렬: `compareSkills`의 `comparisonScore` desc → `score` desc (§2.3)
- 페이지 30개, 이전/다음. 각 항목: 스킬명(패시브/시나리오 전용 배지), benefit 문구, "상세" 버튼, 북마크/필수 체크박스(변경 → 저장 → 전체 redraw).
- "상세" 다이얼로그: 설명, benefit, **인자작 획득 경로**(route.label — 카드/의상명), **본육성 획득 경로**(같은 계열이면 "· 같은 계열 {스킬명}"), details "조건 및 인자 생성 안내": fit.reason, route-info, "습득 후 확률로 백인자 생성" | "일반 백인자 대상 여부 확인". 경로가 없으면 "저장된 경로 없음".
- 검색어·필터는 모듈 변수(`comparisonSearch`, `comparisonFilter`)라 redraw 후에도 유지, 페이지는 렌더마다 0으로 리셋.
- 결과 없음: "조건에 맞는 스킬이 없습니다. 대상 말·덱 또는 표시 범위를 확인하세요."

### 1.12 서포트 성능 DB 비교 (`renderPerformance`)

- details를 처음 펼칠 때 `data/support-performance.json`을 **다시 fetch**(메인 뷰에서 이미 로드한 `performanceDb`와 별개).
- 입력: "비교용 가정 레벨" select(빈값/30/35/40/45/50, 기본 50), "비교 카드 1/2" select(출시 카드만; 기본 `30242` 아몬드 아이, `30028` 키타산 블랙 — 하드코딩).
- 카드별 출력: 10개 metric 표(`effectAt(card, key, level)`, 없음/레벨 초과 → "미확인"), 상대지표 "힌트 x/100 · Pt 보조 y/100 · 훈련 보조 z/100"(null이면 미확인), details "상대지표 계산 내역"(field=value / 동급·동유형 최댓값), details "고유효과 · 이벤트 Pt 원본"(unique.description, sourceLevel, comparisonSourceLevel, eventPt 각 행 "title / choice / 분기 pattern: 20Pt… · 발생률 미확인"), provenance(확인일·원본 링크).
- 주의: R(max 40)·SR(max 45)을 Lv50으로 보면 전부 "미확인". 이 화면의 레벨은 자동 추천과 무관(자동 추천은 Lv50 고정, 카드 maxLevel로 clamp).

### 1.13 스킬 검색 · 북마크 · 필수 지정 (도감 리스트)

- 상단: "인자 도감" 버튼(`data-factor-dictionary` → `openFactorEncyclopedia`), 범례(routeLegend: 초록=패시브 배지, 파랑=시나리오 전용), "수집 2220개 / 한국어 명칭 1995개 …", 고유·계승·진화 스킬은 일반 백인자 덱 추천에 포함 안 함 안내.
- 필터:
  - `#skill-search` 텍스트(이름·설명·ID; `searchText` = NFKC → `toLocaleLowerCase('ko')` → 공백 제거, 부분일치)
  - `#skill-saved` "북마크·필수만"
  - `#skill-unknown` "한국어 미확인 포함"(기본 off → `localized` true만)
- 정렬: `rankSkills` 결과 순서(score desc, 동점이면 `name.localeCompare(…,'ko')`). 사용자가 바꿀 수 있는 정렬 옵션은 없다.
- 페이지 40개, "N개 · p/P쪽", 이전/다음.
- 항목: 스킬명 버튼(클릭 → 스킬 상세 다이얼로그) + 패시브/시나리오 전용 배지, `#id · 계승|일반(rarity1)|레어(rarity2)|고유·진화 등`, 특수 경로 정보, 설명, 적합성 문구(`fit.reason`, 부적합이면 `.error`) + "· 연결한 공략의 추천 후보"(guide) + "· 최종 주자/본육성 덱에서 같은 계열 획득 가능"(duplicate), 체크박스 북마크/필수.
- 체크 변경: `r[key] = r[key].filter(x => x!==id); if(checked) push(id)` → save → 전체 redraw.
- 검색/필터 상태(`search`, `onlySaved`, `showUnknown`, `page`)는 모듈 변수로 탭 전환/redraw 간 유지(새로고침 시 초기화).
- CSS 클래스: `skill-passive`(passive===true), `skill-special`(isScenarioOnly).

#### 스킬 상세 다이얼로그 (`factor-information-view.js` + `skill-information.js`)
- 루트에 위임 click 핸들러(`installSkillInformation`): `[data-skill-info]` → `openInformationDialog({skillId, name, event, style})`, `[data-factor-dictionary]` → 인자 도감.
- 데이터: `factor-details.json`(미러에 없음), `skill-details.json`, `skill-margins.json`를 `Promise.all` 1회 로드(실패 시 캐시 초기화, 메시지 "상세 자료를 불러오지 못했습니다.").
- 내용: 이름 + 분류(계승형/진화형(rarity 6)/본체 고유(rarity≥3)/일반 스킬), 설명, **필요 포인트**(`cost` "x Pt (단독 기본 비용)" / 고유·진화는 "직접 구입 대상 아님" / "미수집"), **u-tools 마신차**(현재 대회 코스가 margin course(한신 10009/2200/잔디/우)와 일치 && 해당 각질 row → "x.xx마신 · 일본판 참고값", 아니면 "현재 코스의 수집된 u-tools 마신차 없음"/"이 각질의 …없음", 금지면 "대회 금지로 발동 무효"), 분기별 효과 라인·지속시간·재발동·발동 조건·사전 조건(사람이 읽는 문장으로 변환), 원문 조건 code, 금지 시 공식 금지 목록 링크, 출처 링크.
- 인자 도감: factor entries 검색(인자명+힌트 스킬+효과 라인), 분류 select, "한국어 미제공 포함", 60개/페이지, 항목 클릭 → 인자 정보 다이얼로그.

### 1.14 deck-details: 레이아웃 압축/다이얼로그화 (deck 모드만)

`installDeckDetails(root)`는 렌더 직후 DOM을 **이동**시켜(이벤트 리스너 보존) 다음을 만든다.

- `wrap(node, title, {summary, compact})`: node 앞에 런처(`section.panel.deck-detail-launch` 또는 compact `div`) + 버튼("{title} 보기"), `<dialog class="deck-detail-dialog">`(header h2 + "닫기") 안으로 node 이동.
  - node의 직계 `<p>` 중 120자 초과·컨트롤 없음·`.error` 아님 → details "표시 기준·데이터 안내"로 모음.
  - node 안에 search input이 없으면 다이얼로그 상단에 "상세 내용에서 검색" input 추가: `p, tbody tr, .skill-item, .recommend-card` 텍스트 부분일치 아니면 `.deck-search-hidden`, 검색 중엔 모든 details open, "N개 항목 일치".
  - 열기: 이전 열린 다이얼로그 닫기, `body.style.overflow="hidden"`, details면 open, `showModal()`, 포커스(search → 닫기). Escape는 캡처 단계에서 처리해 닫기. 닫히면 스크롤 잠금 해제 + 런처로 포커스.
- 적용 대상:
  - `.support-picker` fieldset 12개 → 카드 이미지 타일(`deck-slot-tile`; 비었으면 "＋", 캡션 "현재 선택: " 제거, 6번은 "대여" small). 다이얼로그 안 picker 상단에 미리보기 이미지.
  - `#rec-runner`("본육성 우마무스메"), `#factor-runner`("인자작 우마무스메") → 검색 input(옵션 텍스트 필터, 현재 선택·빈 옵션 유지) 추가 후 초상 타일(`assets/cards/{id}.png`, `deck-character-tile`).
  - `#main-warnings`(내용 있을 때) "편성 확인", `#coverage` "필수 스킬 확보 상세", `.deck-picture` "인자작 카드별 추천 근거", 스킬 패널 "스킬 검색 · 북마크 · 필수 지정"(summary = 결과 카운트), 비교 패널 "인자 추천 결과 · 획득 경로 비교", `#leader-revision` "선행 개정 공략 · 편성 비교"(summary "4가지 인자작 편성 · 풀돌 성능표 · 획득 경로" 하드코딩), h3가 "…공략 기본값"/"자동 추천 성능 기준"(summary "SSR 풀돌 Lv50 · 가중치 설정")/"본육성 편성 비교"인 패널, 그리고 남은 최상위 `<details>` 전부(카드 안이면 "{카드명} · {summary}").
- 재렌더 시 `disposeDeckDetails`가 열려 있던 다이얼로그 버튼 텍스트를 `pendingFocus`에 저장 → 새 렌더에서 같은 텍스트 버튼에 포커스 복원(다이얼로그는 다시 열리지 않음 → **체크박스 하나 바꿀 때마다 다이얼로그가 닫히는 UX**).
- MutationObserver: 활성 다이얼로그가 DOM에서 사라지면 스크롤 잠금 해제.
- `root.dataset.deckExpandedHeight/CompactHeight` 기록(측정용).

### 1.15 서포트 카드 검색 picker (`support-search.js`)

- 각 `select[data-main|data-factor]`를 `fieldset.support-picker`로 교체: legend("본육성|인자작 카드 n(· 대여 가능)"), 검색 input("서포트 캐릭터명 · 카드명 검색"), "검색 초기화" 버튼, 필터 select 3개(유형: 모든 유형/스피드…그룹 = command 0~6, 등급: 모든/SSR/SR/R, 보유: 1~5번 "보유 카드 전체/보유만", 6번 "보유·미보유 전체/보유만/미보유 · 대여"), status(aria-live), select, "현재 선택: {label}".
- 후보 base: 1~5번은 `isOwned` 카드만, 6번은 전체 출시 카드.
- `filterSupports`: `normalize(label + " " + id)` 포함 && type && rarity && ownership.
- 현재 선택이 필터 밖이면 "현재 선택 유지 · {label}" 옵션을 추가하고 status에 "· 현재 선택은 필터 밖에서도 유지됩니다."; 결과 없으면 "검색 결과 없음 · 검색어 또는 필터를 바꿔 주세요."; 1~5번은 "· 보유 카드만 선택 가능".
- 키보드: Escape → 초기화, ArrowDown/Enter → select로 포커스(IME 조합 중 무시).
- 슬롯별 필터 상태는 모듈 `preferences` Map(`main0..5`, `factor0..5`)에 메모리 보관.

### 1.16 엣지 케이스·메시지 요약

| 상황 | 동작/메시지 |
|---|---|
| cm39-guide 로드 실패 | 공략 패널에 경고, guide 기본값 `{runners:[],groups:{},factorSupports:[]}`; 이때 `guideGroup = guide.groups[...]` = undefined → 패널 생략. 단 `guide.scenario.source` 접근은 guideGroup 있을 때만이라 안전 |
| leader-guide 로드 실패 | `leaderRevision=null` → 개정 공략 비활성 |
| support-performance 로드 실패 | 추천 버튼 disabled. 단 `#suggest-deck` onclick 내부는 `performanceDb.cards` 직접 접근 |
| 최종 주자 본체 데이터 없음(`bundle.characters`에 id 없음) | acquisition에 본체 경로 미포함, 비교 패널에 "최종 주자 본체 데이터 미확인." |
| 대여 슬롯 외 미보유 | 경고 문구, 하지만 선택은 허용(옵션에 현재값 유지) |
| 덱 수동 변경 | balanceReport signature 불일치 → 근거 표시 사라짐 |
| 공략 프리셋 카드 미보유 2장 이상 | 첫 미보유를 대여 슬롯, 나머지 슬롯 비움 + 오류 문구 |
| 대회 종료/예상 | 빨간 경고 (§1.3) |

---

## 2. 알고리즘

### 2.1 정적 조건 적합성 `compatibility(skill, event, style)`

1. `isSkillBanned(skill, event)` → `{valid:false, banned:true, reason:"대회 금지 스킬", matches:0}`
2. 컨텍스트 `contextFor(event, style)`:
   ```js
   { ground_type: event.ground, distance_type: distanceTypeId(event.distance),
     course_distance: event.distance, track_id: event.track||null, rotation: event.turn||null,
     season: event.season||null, weather: event.weather||null, ground_condition: event.condition||null,
     running_style: Number(style), basis_distance: event.distance % 400 === 0 ? 1 : 0 }
   ```
   `distanceTypeId`(race-conditions.js): `<1600` 단거리(1), `≤1800` 마일(2), `≤2400` 중거리(3), 그 외 장거리(4).
3. `skill.conditions`가 비면 `{valid:true, matches:0, unknown:true, reason:"조건 데이터 미확인"}` (실데이터상 0건).
4. `groups = skill.conditionGroups || conditions.map(c => ({condition:c}))` (계승 스킬 272개는 conditionGroups가 null → fallback).
5. 각 group: `evaluate(precondition) × evaluate(condition)`의 데카르트 곱으로 branch 생성.
   - `evaluate(expr)`: 빈 expr → `[{count:0, unknown:false}]`. `@`로 OR 분기, 분기 안은 `&`로 AND 항.
   - 항 정규식 `^([a-z_]+)\s*(==|!=|>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$`. 매칭 실패 또는 ctx에 키 없음/`null` → **unknown=true, 해당 항은 통과로 간주**. 아는 키는 비교해 실패면 그 분기 탈락, 성공이면 count++.
   - 분기가 살아남으면 `{count, unknown}` 반환.
6. 결과: `valid = branches.length>0`, `matches = max(count)`, `unknown = 모든 branch가 unknown`.
   reason: valid&&unknown → "정적 조건 통과 · 순위·발동·미확인 조건 확인 필요", valid&&!unknown → "마장·각질 정적 조건 일치", invalid → "마장 또는 각질 조건 불일치".

즉 **레이스 중 동적 조건(order_rate, phase, corner 등)은 모두 unknown→통과** 처리하고, 마장/거리/각질/코스/계절/날씨/상태처럼 대회로 정해지는 항만 판정한다. cm39·선행 기준 실측: 2220개 중 valid 1342, banned 55, valid 중 unknown 1305.

### 2.2 금지 스킬 `isSkillBanned` (event-rules.js)

```
key = normalizeRuleSkill(skill.name)   // NFKC → [\s·・･] 제거 → lowercase
if key ∉ normalize(event.banned)            → false
if banPolicy.exemptOriginalUniqueAndEvolution && !skill.inherited && rarity ∈ {3,4,5,6} → false  // 본체 고유·진화는 면제
if banPolicy.inheritedOnly ∋ key            → skill.inherited === true   // 계승 버전만 금지
else                                        → true
```
cm39: banned 55개 이름(디버프류 50 + 계승 고유 5), `inheritedOnly` 5개, 면제 true.
`applyEventOverrides(event, overrides)`는 banned/banPolicy를 보존하며 덮어쓰기(이 범위에선 미사용, 다른 탭용).

### 2.3 스킬 점수 `rankSkills` 와 비교 `compareSkills`

```
fit       = compatibility(s, event, style)
duplicate = overlaps(s.id, mainSkills, familyMap)     // 같은 계열 중 하나라도 본육성(주자 본체+본육성 덱)에서 획득 가능
must      = required ∋ s.id
book      = bookmarks ∋ s.id
guide     = event.recommendedByStyle[style] 의 이름 중 공백 제거 후 s.name과 일치
score = fit.valid
        ? (must ? 1000 : book ? 60 : guide ? 40 : 5 + 8*fit.matches) * (duplicate && !must ? 0.15 : 1)
        : 0
sort: score desc, name.localeCompare(ko)
```
- 계열 `families(skills)`: 각 스킬에 `{id, ...versions, ...parents}` 집합을 만들고, 4패스 동안 서로의 집합을 합쳐 전이 폐쇄를 근사(최대 계열 크기 7). 예: `200332 코너 달인○` 계열 = {200331, 200332, 200333}.
- `mainSkills = new Set(acquisition(skills, r.mainDeck, mainCharacter).keys())`.

`acquisition(skills, deck, character)` → `Map<skillId, Route[]>`:
- 덱 카드 id가 `s.hint`에 있으면 `{kind:"hint", source:cardId, label:"서포트 힌트 · 확률"}`, `s.event`에 있으면 `{kind:"event", label:"서포트 이벤트 · 조건부"}`.
- 캐릭터(의상) `innate`("본체 기본 · 구입 필요"), `awakening`("본체 각성 · 해금/구입 필요"), `event`("본체 이벤트 · 조건/한섭 적용 확인"), `unique`("본체 고유"), `evolution`("본체 진화 · 조건 충족 필요"). awakening/evolution/event는 `{key}RegionConfirmed === false`면 `regionUnknown:true`, 라벨에 " · 한섭 데이터 미확인".
- 복잡도 O(스킬 2220 × 덱 6) + 캐릭터 배열.

`compareSkills(ranked, {mainRoutes, factorRoutes, familyMap})`:
```
main   = family(s) 의 각 id에 대한 mainRoutes (route + skillId + exact: id===s.id)
factor = factorRoutes.get(s.id) || []          // 인자작 쪽은 정확히 같은 id만
fixed  = main 중 exact && !regionUnknown && kind ∈ {innate, awakening}   // 본체에서 확정 확보 가능
eligible = s.factorEligible ?? (s.rarity===1 && !s.inherited)
special  = specialRouteStatus(s, {direct: factor.length>0})
benefit  = !valid ? "대상 외 · "+reason
         : !eligible ? "일반 백인자 대상 아님"
         : !factor.length ? (special?.status || "인자작 획득 경로 미확인")
         : fixed ? "본체에서 확보 가능"
         : main.length ? "본육성 경로 중복 · 보완 후보"
         : "본육성 경로 없음 · 우선 후보"
comparisonScore = valid && eligible && factor.length ? score * (fixed ? 0.25 : 1) : 0
sort: comparisonScore desc, score desc
```
(score에 이미 duplicate ×0.15가 반영되어 있으므로 fixed면 실질 ×0.0375.)

### 2.4 성능 균형 덱 추천 `balancedDeck` (balanced-deck.js)

입력(recommendations.js `#suggest-deck`):
```
allowed = recommendationPool(available("supports"), includeLower)    // 기본 SSR만, 예외 시 R·SR 포함
owned   = recommendationPool(own, includeLower)                       // own: 출시 && (R/SR || 보유 SSR)
ranked  = trainable = ranked.filter(localized && factorEligible && (hint.length || event.length))
performance = performanceDb.cards ∩ allowed
runnerCharacterId = 인자작 대상 catalog card의 characterId
bodySkills = factorCharacter.innate || []     // 인자작 대상 본체 기본 스킬만 '이미 확보'로 간주
level = 50, weights = {...BALANCED_WEIGHTS(skill 40, hint 20, pt 25, training 15), ...r.balanceWeights}
```

준비:
```
valid    = ranked.filter(fit.valid && score>0 && (factorEligible ?? true))
required = valid.filter(must && !body.has(id))
w        = 각 가중치 max(0, Number||0);  weightSum = Σw || 1
pool     = all(allowed) 중 characterId ≠ runnerCharacterId,
           supports 데이터 존재, hits = data.skills ∩ valid 가 1개 이상인 카드만
           각 카드: comparisonLevel = min(level, perf.maxLevel),
                    performance = relativePerformance(perf, performance, comparisonLevel).{hint,pt,training}.score (없으면 null)
skillValue(s) = min(60, s.score)           // 필수 1000점을 60으로 캡 → 필수 우선은 사전식으로 처리
skillMax      = max(1, max over pool Σ skillValue(hits))
providers[req]= pool 중 해당 필수 스킬을 가진 카드 수
```

탐욕 선택 `choose(seed)` — 6회 반복:
```
후보 = pool 중 캐릭터 미중복(인자작 대상 캐릭터 포함) && (아직 대여 0장 || 보유 카드)
각 후보:
  fresh    = hits 중 아직 covered 아닌 스킬     (covered 초기값 = bodySkills)
  must     = fresh 중 필수
  scarcity = Σ_{must} 1 / providers[s]
  parts    = { skill: 100 * Σ skillValue(fresh) / skillMax, hint, pt, training (상대 성능 0~100 또는 null) }
  sameType = 이미 고른 카드 중 command(유형)가 같은 수
  performanceMultiplier = 1 / (1 + 0.35 * sameType)
  total = Σ_k (parts[k] ?? 0) * w[k] / weightSum * (k==="skill" ? 1 : performanceMultiplier)
  reason = must.length ? "미확보 필수 스킬 우선 확보" : fresh.length ? "새 스킬 확보와 성능 균형" : "추가 스킬 중복 · 훈련/Pt 보조 성능 보완"
정렬: scarcity desc → must.length desc → total desc → card.id 문자열 asc
i==0 && seed 가 있으면 seed 카드를 강제 선택, 아니면 1위
선택: chars에 캐릭터 추가, hits 전부 covered에 추가, 미보유면 rentals++
결과: {chosen, covered, requiredCovered, total: Σ chosen.total}
```

다중 시작(multi-start): `starts = [null, ...필수 스킬을 가진 pool 카드 id 상위 24개]` → 각각 choose → `requiredCovered desc, total desc`로 최선 1개.

슬롯 배치:
```
ownRows = best.chosen 중 보유
rental  = best.chosen 중 첫 미보유 || ownRows.splice(5,1)[0]   // 6장 모두 보유면 6번째 보유 카드를 6번 슬롯으로
rows    = [...ownRows, ...null×(5-ownRows.length), rental||null]
return { deck: rows.map(id|""), rows, level, weights:w,
         missingRequired: required 중 미확보 id, requiredCovered, total,
         notes: "가정 레벨 · 휴리스틱 다중 시작 탐욕 탐색; 전체 최적해/총 Pt/획득 확률 보장 아님. 동유형 추가 편성은 성능 가점에 1/(1+0.35×기편성 수) 보정. 누락 성능은 가점 보류, 조건부 고유·이벤트 미합산." }
```
- 성능 null(누락) 항목은 0점 처리("가점 보류").
- 결과 저장: `state.deck = report.deck`, `r.balanceReport = {...report, signature}`.
- `signature = JSON.stringify(["balanced-v1", state.deck, r.mainDeck, r.factorRunner, r.runner, event, r.style, r.required, r.bookmarks, 50, balanceWeights, r.includeLowerRarity])`. 렌더 시 일치할 때만 근거 표시. (주의: rows 안에 card 객체·hits(스킬 객체 전체)가 들어 있어 **프로필에 대용량으로 영속**된다.)

### 2.5 상대 성능 지표 `relativePerformance(card, cards, level)` (support-performance.js)

```
effectAt(card, key, level) = (정수 && 1 ≤ level ≤ card.maxLevel) ? card.effects[key].values[level-1] ?? null : null
groups = {
  hint:     [hintLevel, hintRate],
  pt:       [skillPt, initialPt, race],
  training: [training, friendship, motivation, specialty, bond]
}
peers = cards.filter(rarity 같음 && type 같음)
term(field) = { value = effectAt(card, field, L),
                max   = max(0, peers의 non-null effectAt),
                score = value===null ? null : (max ? 100*value/max : 0) }
group.score = 어느 term이라도 null이면 null, 아니면 term score 평균
```
예(아몬드 아이 30242, SSR 스피드, Lv50): hint = avg(3/4, 50/100)×100 = 62.5, pt = avg(1/2, 40/60, 15/15) = 72.2, training = avg(20/20, 35/40, 0/100, 120/120, 30/40) = 72.5. (balancedDeck 실행 시 peers는 '출시 && 추천 풀'로 한정되므로 값이 조금 다를 수 있음 — 실측 hint 79.2, training 75.)

### 2.6 추가 후보 카드 `additionalCards` / `rankCards`

```
selected = 현재 인자작 덱 id들
excludedCharacters = selected 카드 캐릭터 + 인자작 대상 캐릭터
covered  = obtainable(selected) = selected 카드들의 supports[].skills 합집합
rankCards(recommendationPool(own, includeLower), supports, trainable, {...}):
  카드별 hits = data.skills → ranked 스킬 중 fit.valid && !covered && score>0
  score = Σ s.score * (s.hint ∋ cardId ? 1 : 0.65)     // 이벤트 경로는 0.65 가중
  score>0 만, score desc
→ 상위 8개
```
`suggestDeck`(같은 rankCards 기반 6회 탐욕, 6번째만 전체 풀)은 export만 되고 **미사용**(구버전 추천).

### 2.7 캠페인(공략) 프로필

- `selectCampaignRunner(state, id)`: 현재 `state.recommendations`를 `state.campaignProfiles[현재 runner]`에 structuredClone 저장 → `state.recommendations = campaignProfiles[id] || {event:"cm39", style: runner.style, runner:id, pace: runner.pace, mainDeck:[""×6], bookmarks: group.recommended(id 있는 것), required: group.required(id 있는 것)}` (`group = guide.groups[runner.pace]`) → `initializeCampaignProfile`.
- `initializeCampaignProfile(profile, guide, ownedSupports)`: `profile.event === guide.event` && `!mainDeckPreset` && 본육성 덱이 비었을 때만, runner의 첫 `mainDeckPresets`로 `presetDeck` 적용.
- `presetDeck(preset, owned)`: 전부 보유면 그대로. 아니면 `[보유분..., ""×(5-보유수), 첫 미보유]`, `missing = 나머지 미보유`. `owned`로 `state.ownedSupports`(SSR id만) 사용 → R/SR이 프리셋에 있으면 미보유로 오판(아래 문제점).
- 렌더 시 guideGroup이 있으면 `event.recommendedByStyle[style] = guideGroup.recommended 이름들`로 **덮어씀**(events.json의 기존 값 대체), leaderRevision은 그 위에 합집합.
- 본육성 편성 비교: 각 프리셋 p에 대해 `acquisition(p.cards, mainCharacter)` → `compareSkills` → `eligible && valid && factorRoutes.length` 스킬 중, 현재 comparison 대비 `mainRoutes`가 생긴 것(newlyCovered) / 사라진 것(newlyMissing).

### 2.8 선행 공략 프리셋 배치 `planFactorPreset`

```
blocked = preset.cards 중 (출시 아님) || (인자작 대상과 같은 캐릭터)
if blocked → {blocked, deck:null}
missing = 보유 아님(owned = own 목록 → R/SR 포함)
rental  = preset.rental || missing[0] || preset.cards[5]
own     = cards 중 rental 제외 && 보유
deck    = [...own, ""×(5-own.length), rental]
missing = missing - rental
```

### 2.9 특수(시나리오) 획득 경로 (special-skill-routes.js)

- 큐레이션된 ID 맵(이름 추론 금지 주석):
  - 아오하루 "혼 폭발": `210012`(스피드) `210022`(스태미나) `210032`(파워) `210042`(근성) `210052`(지능) — label "아오하루배 · 혼 폭발", source 아오하루 공식 페이지.
  - URA "해피 미쿠 대결": `210091`(스피드) `210101`(스태미나) `210111`(파워) `210121`(근성) `210131`(지능) `210141`(체력) — label "URA · 해피 미쿠 대결".
- `specialRoute(skill)`: 맵에 있으면 그 route, 아니면 `skill.scenarioEvidence.length`가 있으면 `{scenario:null, label:"시나리오 경로 · 조건 미확인", source: GameTora skills}`(102개 스킬), 아니면 null.
- `isScenarioOnly(skill)`: 맵에 있음 && `hint`, `event` 배열이 모두 빈 배열 && `factorRoutes` 없음. 예: `210012 아오하루 점화・속` → true, `210091 레이스의 진수・속`은 event `["30272"]`가 있어 false.
- `specialRouteStatus(skill, {scenario="island", direct=false})`:
  - direct → "현재 대상·덱에 직접 경로 있음 · 이벤트 조건 확인"
  - route.scenario === "island" → "현재 시나리오에서 조건부 직접 획득"(현재 데이터엔 해당 없음)
  - route.scenario 있음 → "무인도 시나리오 자체 경로 아님 · 이전 세대 인자로 확보"
  - 없음 → "현재 무인도 직접 획득 여부 미확인"

### 2.10 "이벤트 기반 스킬 획득" 정리

- **서포트 카드 이벤트**: `skills.json skills[].event`(카드 id 배열) → acquisition의 `kind:"event"`, 라벨 "서포트 이벤트 · 조건부", 추가 후보 점수 0.65배.
- **캐릭터(의상) 이벤트**: `characters[].event` → `kind:"event"`, `eventRegionConfirmed`가 전부 false라 항상 " · 한섭 데이터 미확인".
- **시나리오 이벤트**: special-skill-routes (위).
- **서포트 이벤트 Pt**: `support-performance.json cards[].eventPt`는 표시용 원본일 뿐 점수 미합산.

### 2.11 실데이터 검증 결과 (node로 엔진 실행)

- cm39 · 선행, required=[201591 우마무스메 애호가]: 상위 랭크 = 애호가 1000점, 이어서 고유/진화 스킬(비한국어 포함)이 5+8×matches(최대 45)로 상위에 섞임(리스트는 localized 필터로 일부 가려짐).
- trainable(한국어·factorEligible·카드 경로 있음) 352개 중 cm39 선행 적합 142개. 상위: `더욱 높은 곳으로`, `동경을 넘어서`, `탐구심`, `확실한 발걸음`(21점=5+8×2) …
- 출시 서포트 467장 중 SSR 253장. 보유 SSR 40장 가정 시 balancedDeck → `[30242, 30226, 30232, 30248, 30256, 30175]`, 필수 1/1 확보. 1번 카드 parts {skill 100, hint 79.2, pt 72.2, training 75} total 85.1; 같은 유형 1장 이미 있을 때 multiplier 0.74.

---

## 3. 데이터 모델

### 3.1 `data/skills.json` (1.43MB)

```jsonc
{
  "source": "https://gametora.com/ko/umamusume/skills",
  "collectedAt": "2026-10-26T07:06:02.983Z",
  "comparisonSource": "Saved GameTora Korean character skills; u-tools explicit skillCategory; ...",
  "skills": [ /* 2220 */ ],
  "supports": [ /* 566 */ ],
  "characters": [ /* 272 */ ]
}
```
**skills[]** (모든 레코드가 같은 키 16개):
```json
{ "id": "200012", "name": "시계(우) 방향○", "localized": true,
  "description": "시계(우회전) 방향 코스에 다소 강해진다",
  "rarity": 1, "inherited": false,
  "versions": ["200011","200013"], "parents": [],
  "conditions": ["rotation==1"],
  "conditionGroups": [{"precondition": "", "condition": "rotation==1"}],
  "hint": ["30010","30037", "..."],      // 힌트로 주는 서포트 카드 id
  "event": ["30065","30163","20016","20058"], // 이벤트로 주는 서포트 카드 id
  "category": 0, "passive": true, "factorEligible": true, "scenarioEvidence": [] }
```
- `rarity`: 1 일반(877) / 2 레어(353) / 3·4 (각 22) / 5 고유(254) / 6 진화(692). `inherited` true 272.
- `factorEligible` true 568 (모두 rarity 1 & 비계승). `localized` false 225(이름 "한국어 명칭 미확인 · {id}").
- `conditionGroups`: 계승 스킬 272개는 `null`. precondition은 문자열 또는 없음.
- `passive`: true 235 / false 1548 / null 437. `category`: null 566 포함.
- `scenarioEvidence`: 숫자 배열(시나리오 id 추정), 102개 스킬이 비어 있지 않음.
- 조건 키 상위 빈도: order_rate, distance_type, running_style, phase, distance_rate, phase_random, corner, order, remain_distance … (대회 컨텍스트로 판정 가능한 키: ground_type, distance_type, course_distance, track_id, rotation, season, weather, ground_condition, running_style).

**supports[]**: `{ "id": "10001", "characterId": 1001, "type": "guts", "skills": [...] }` — `skills` = 해당 카드가 hint/event로 주는 스킬 id 합집합(검증: 566장 모두 일치). type 문자열(speed/stamina/power/guts/intelligence/friend/group).

**characters[]** (의상 단위):
```json
{ "id": "100101", "characterId": 1001,
  "innate": ["200512","201352","200732"], "awakening": ["200162","201351","200612","200511"],
  "event": ["200472", "..."], "unique": ["100011"], "evolution": ["100101111","100101211"],
  "awakeningRegionConfirmed": true, "evolutionRegionConfirmed": true, "eventRegionConfirmed": false }
```

### 3.2 `data/support-performance.json` (3.35MB)

```jsonc
{ "schemaVersion": 1, "checkedAt": "2026-10-26",
  "notes": ["총 육성 스킬 Pt 예측 데이터가 아님", "values[0]은 Lv1. 등급 최대 레벨 초과 값은 사용 금지",
            "0=…효과 없음 또는 해당 레벨 값 0; null=자료 없음", "SSR 보유 돌파/레벨 미입력…", "고유효과와 이벤트 Pt는 기본 효과에 합산하지 않음"],
  "metrics": [
    {"key":"skillPt","type":30,"label":"스킬 Pt 보너스","unit":"기본 보너스"},
    {"key":"hintLevel","type":17,"label":"힌트 Lv 증가","unit":"Lv"},
    {"key":"hintRate","type":18,"label":"힌트 발생률 증가","unit":"% 증가 효과"},
    {"key":"race","type":15,"label":"레이스 보너스","unit":"%"},
    {"key":"training","type":8,"label":"트레이닝 효과","unit":"%"},
    {"key":"friendship","type":1,"label":"우정 보너스","unit":"%"},
    {"key":"motivation","type":2,"label":"의욕 효과","unit":"%"},
    {"key":"specialty","type":19,"label":"특기율 증가","unit":"효과 수치 (배치 확률 아님)"},
    {"key":"bond","type":14,"label":"초기 우정도","unit":"게이지"},
    {"key":"initialPt","type":32,"label":"초기 스킬 Pt","unit":"Pt"} ],
  "audit": { "catalogCards": 563, "missing": ["30305","30221"], "invalidTables": [],
             "uniqueLevelDifferences": [/*405 ids*/], "ptEventCards": 374 },
  "cards": [ /* 563 */ ] }
```
**cards[]**:
```jsonc
{ "id": "30321", "name": "두라멘테", "title": "[“最強”なる眷属]", "rarity": 3,
  "type": 2,              // 0 스피드 1 스태미나 2 파워 3 근성 4 지능 5 친구 6 그룹 (= catalog command)
  "maxLevel": 50,         // SSR 50 / SR 45 / R 40
  "ownedLevel": null, "ownedLimitBreak": null,     // 미사용(항상 null)
  "effects": { "<metricKey>": { "type": 30, "unit": "...", "activeLevel": null|1,
                                "status": "listed|absent|missing", "values": [50개; Lv1..Lv50] } },
  "unique": { "description": "絆ゲージが80以上の時…", "effects": [{conditionText,type,text,value}],
              "sourceLevel": 1, "sourceLevelSemantics": "...", "secondaryRaw": {...},
              "comparisonSourceLevel": 0, "levelConflict": true, "aggregation": "never-auto-add", "conditionStatus": "..." },
  "eventPt": [ { "eventId": "801118002", "title": "…", "choiceId": "…", "choice": "…", "resultId": "…",
                 "pattern": 1, "probability": null, "pt": [{"value":20,"unit":"Pt","sourceType":301}],
                 "otherEffects": [{"type":201,"value":10,"skillId":null}], "conditionStatus": "…" } ],
  "sourceTables": [ {"activeLv":1, "values":[...50], "type":1, "label":"友情ボーナス"} ],   // 원본 테이블 (중복)
  "sourceEffects": [[1,10,-1,-1,...]],                                               // 원본 효과 배열 (중복)
  "provenance": { "source": "https://…tools/supports/30321", "secondary": "https://gametora…", "local": "dist/data/supports/30321.json",
                  "checkedAt": "2026-10-26", "collectedAt": "…", "region": "일본 원본 · 한섭 효과 개별 검증 미완료", "eventPtType": "301; …" } }
```
- 바이트 분포: effects 1.49MB, **sourceTables 1.29MB**, eventPt 0.44MB, unique 0.26MB, sourceEffects 0.25MB, provenance 0.22MB. 앱이 실제로 읽는 것은 `id/name/title/rarity/type/maxLevel/effects/unique.description·sourceLevel·comparisonSourceLevel/eventPt(title,choice,pattern,pt)/provenance.checkedAt·source`뿐 → sourceTables·sourceEffects·secondaryRaw 등은 런타임에 불필요.
- SR/R도 `values`는 50칸(maxLevel 초과 칸은 사용 금지 규약).
- status 분포: listed 3706, absent 1904(값 0), missing 20(값 null; 30305 등).

### 3.3 `data/events.json` (4KB)

```jsonc
{ "checkedAt": "2026-10-28",
  "events": [{
    "id": "cm39", "kind": "cm", "name": "11월 챔피언스 미팅 CLASSIC", "status": "confirmed|estimated",
    "start": "2026-11-13", "end": "2026-11-19", "trackName": "한신",
    "track": 10009, "distance": 2200, "ground": 1, "turn": 1, "season": 2, "weather": 2, "condition": 2,
    "source": "https://kakaogames.oqupie.com/…", "guide": "https://gall.dcinside.com/…", "note": "공식 확정 · 내주로 · 낮 · 디버프 금지",
    "banned": ["혜안", "전개 살피기", "… 55개"],
    "banPolicy": { "name": "디버프 없음", "source": "…", "checkedAt": "2026-10-28",
                   "inheritedOnly": ["당신을・뒤쫓아서","최상이어라","Adventure of 564","Drain for rose","Spooky-Scary-Happy"],
                   "exemptOriginalUniqueAndEvolution": true, "notice": "…" },
    "recommendedByStyle": { "3": ["뒤처지기 방지","원 찬스","추월 확정 태세"] },
    "guideNote": "…",
    "course": { "id": 10906, "length": 2200, "distance": 3, "turn": 1, "inout": 2, "terrain": 1,
                "corners": [{"number":1,"start":520,"end":710}], "straights": [{"start":0,"end":520,"frontType":1}],
                "slopes": [{"start":0,"end":290,"slope":-10000}], "phases": [{"id":0,"start":0,"end":367}],
                "laps": [...], "spurtStart": {"lap":1,"location":["corner","downhill"],"meters":1467},
                "positionKeepEnd": 917, "statThresholds": [1], "overlaps": ["02","03","13"], "noMansLand": [], "terrainChanges": [] }
  }, { "id": "loh12", "status": "estimated", "track": 10001, "trackName": "삿포로", "distance": 2600,
       "weather": null, "condition": null, "banned": [], /* banPolicy 없음 */ … }] }
```
코드상 사용 필드: id, name, status, start, end, trackName, track, distance, ground, turn, season, weather, condition, source, guide, note, banned, banPolicy, recommendedByStyle, course.spurtStart.meters, course.slopes. 그 외 course 상세는 이 범위에선 미사용.

### 3.4 `data/leader-guide-6191261.json` (63KB)

```jsonc
{ "id": "leader-6191261", "title": "한신 2200M 선행 인자작 가이드 (개정판)",
  "source": "https://gall.dcinside.com/…no=6191261", "publishedAt": "2026-10-26T14:07:55+09:00", "checkedAt": "2026-10-26",
  "access": "브라우저 본문·편성 이미지 4장·스킬표 4장 확인",
  "scope": { "event": "cm39", "style": "2", "track": 10009, "distance": 2200, "ground": 1, "scenario": "island",
             "runnerIds": [], "runnerNote": "…", "scenarioEvidence": "…" },
  "required": [],
  "recommended": [{"id":"201332","name":"교묘한 스텝"}, /* 59 */],
  "presets": [{
    "id": "leader-6191261-1", "label": "1번 · 교묘한 스텝·포지션 센스 + 직활강 + 터다지기",
    "cards": ["30065","30224","30214","30146","30208","30257"],
    "rental": "30224" /* 선택, 4번 프리셋만 */,
    "targets": [{"id":"201332","name":"교묘한 스텝"}, …],
    "obtained": [{id,name} …], "outside": [{id,name} …],
    "note": "…", "lowerRarity": [] /* SR 카드 id: 3번 ["20077"], 4번 ["20015","20077"] */,
    "routes": [{"id":"201332","name":"교묘한 스텝","routes":[{"cardId":"30065","kind":"hint"}]}] }],
  "cards": [{ "id": "30065", "name": "젠노 롭 로이", "title": "…", "rarity": 3, "type": 0, "level": 50,
              "metrics": {"skillPt":0,"hintLevel":3,"hintRate":40,"race":0,"training":5,"friendship":20,"motivation":30,"specialty":50,"bond":25,"initialPt":0},
              "unique": "友情ボーナスとトレーニング効果アップ" } /* 11장 */],
  "notes": ["기존 공략과 병행하는 선택안…", "…6개"],
  "performance": { "metrics": [/* support-performance.metrics와 동일 */], … },
  "comparison": { "previousSource": "…", "addedSkills": [{id,name}], "addedCards": ["30065",…], "retainedExistingRequired": [{name,id,status}] } }
```
`obtained`, `required`, `access`, `runnerIds`, `retainedExistingRequired` 등은 코드에서 미사용. `cards[].metrics`는 성능 DB에서 파생된 **중복 사본**.

### 3.5 `data/cm39-guide.json` (12KB, campaign.js) — deck 탭이 의존

```jsonc
{ "checkedAt": "2026-10-26", "event": "cm39", "sources": [3 URLs: 인자작/대도주/선행 공략],
  "scenario": { "id": "island", "name": "무인도에 어서 오세요", "status": "…", "source": "…" },
  "inherited": [{"name":"앵글링×스키밍","id":"900201","status":"matched","cards":["102001"]}],
  "groups": { "escape"|"leader": { "source": "…", "note": "…",
               "required": [{"name":"위험 회피","id":"201262","status":"matched"}],
               "recommended": [...16], "conditional": [...], "parentSkills": [...] } },
  "factorSupports": ["30214","30224", … 11],
  "runners": [{ "id": "113301", "name": "크로노 제네시스", "style": "2", "pace": "leader",
                "condition": "…", "conditionSource": "…",
                "mainDeckPresets": [{ "id": "guide", "label": "공략 기반 기본 편성",
                                      "cards": ["30242","30209","30256","30234","30233","30257"],
                                      "source": "…", "note": "…" }] }] }
```
`getCampaign()` 유효성 검사: runners/sources/inherited/factorSupports 배열, scenario 존재, groups.escape·leader 각각 required/recommended/conditional/parentSkills 배열.

### 3.6 `data/catalog.json` 관련 섹션

- `supports[]` (563): `{ "id": 30321 (number!), "name": "ドゥラメンテ", "title": "…", "rarity": 3, "command": 2, "publishedAt": "$D2026-09-30T03:00:00.000Z", "ev": true, "linkScenarioIds": [] }`. 한국어 이름/출시일은 `ko.json supports[id] = {name, title, release}`를 app.js가 `c.ko`로 병합. `label(c) = "{ko.name|한국어 이름 미확인} {ko.title|한국어 명칭 미확인 · ID x}"`.
- `cards[]` (271): `{ id: "110802" (string), characterId: 1108, rank, … }` — runner/factorRunner 선택과 `characterId` 충돌 검사에 사용.
- `skills[]` (990, 일본어 원본 + effectPatterns 등): **이 범위 모듈은 사용하지 않음**(skills.json 사용).
- id 타입 불일치: catalog.supports.id는 number, skills.json/support-performance의 id는 string → 코드 곳곳에 `String(c.id)`.

### 3.7 보조 데이터 (스킬 상세 다이얼로그)

- `skill-details.json` (1.4MB): `{version, checkedAt, source, sourceData, durationSource, notes[], conditionDefinitions:[{name,desc,example,…}], skills:[{id,name,japaneseName,localized,inherited,rarity,description,cost,groups:[{base_time,cd?,condition,precondition?,effects:[{type,value,target?,value_scale?}]}],source,region,status}]}` (2220)
- `skill-margins.json` (0.43MB): `{course:{id:10906,track:10009,trackName:"한신",distance:2200,ground:1,turn:1}, scope, assumptions, coverage:[{style,rows,baseline}], rows:[{skillId,courseId,style,lengths,basePointCost,lowerSkillPointMap,source}]}` (1998행) — 한 코스 전용.
- `factor-details.json`: 미러에 없음(인자 도감/인자명 정보에 필요; 404 시 다이얼로그에 오류 문구).

### 3.8 영속 상태 (IndexedDB `uma-factor-local` / store `state` / key `"profile"`)

이 범위 관련 필드:
```ts
state = {
  version: 1,
  ownedSupports: string[],          // 보유 SSR id
  deck: string[6],                  // 인자작 덱 ("" = 빈칸), index 5 = 대여
  recommendations: RecommendationProfile,
  campaignProfiles?: { [runnerCardId: string]: RecommendationProfile },
  ...
}
RecommendationProfile = {
  event: "cm39" | "loh12" | string,
  style: "1"|"2"|"3"|"4",
  pace?: "escape" | "normal" | "leader",       // 공략 주자 선택 시 runner.pace("leader") 그대로 들어감
  runner: string,                              // 최종 주자 card id
  factorRunner?: string,                       // 인자작 대상 card id
  mainDeck: string[6],
  mainDeckPreset?: string,                     // preset id | "custom"
  bookmarks: string[], required: string[],     // skill id
  useCustom?: boolean, customEvent?: Event,    // §1.4
  includeLowerRarity?: boolean,
  balanceWeights?: {skill,hint,pt,training},
  balanceReport?: { deck, rows:[{card, characterId, hits:[Skill…], comparisonLevel, performance, parts, total,
                                 performanceMultiplier, sameType, must, scarcity, reason} | null],
                    level, weights, missingRequired, requiredCovered, total, notes, signature } | null,
  factorGuidePreset?: string,                  // leader preset id
  performanceLevel: 50, fullLevelComparisonVersion: 2   // 렌더마다 강제(레거시 마이그레이션)
}
```
- 기본값(최초 진입): `{event:"cm39", style:"3", runner:"", mainDeck:[""×6], bookmarks:[], required:[]}`.
- 백업 복원 검증(app.js): `r.event ∈ ["cm39","loh12"]`, style ∈ 1~4, runner/mainDeck id 유효, bookmarks·required는 숫자 문자열. → 새 대회 id 추가나 `custom`/대도주 저장 상태에서 레거시 JSON 복원이 실패할 수 있음(통합 프로필 포맷 `inja-workshop-profile`은 이 검증을 우회).
- 메모리 전용(모듈 변수): recommendations.js `search, onlySaved, showUnknown, page, comparisonSearch, comparisonFilter`, 데이터 캐시 `bundle, events, familyMap, performanceDb, leaderRevision`; support-search `preferences` Map; deck-details `sessions/pendingFocus` WeakMap, `serial`; factor-information-view `information` Promise.
- localStorage: 이 범위에서 **사용 안 함**.

---

## 4. 문제점 / 리팩토링 포인트

### 4.1 구조·결합도
1. **God function**: `renderRecommendations` 하나가 데이터 로딩, 마이그레이션, 도메인 계산, 수십 개 패널 HTML 문자열, 이벤트 바인딩을 모두 처리(포맷 기준 ~690줄). deck/skills 두 탭이 `mode` 분기로 얽혀 있어 skills 탭도 본육성 덱 상태의 영향을 받는다.
2. **DOM 후처리 의존**: `deck-details.js`가 텍스트 내용(`title.includes("공략 기본값")`, `textContent.includes("성능 중복 보정")`, `/가중 합계 [\d.]+/`, "현재 선택: " 접두사, 120자 규칙)과 셀렉터에 의존해 DOM을 재배치한다. 문구 하나 바꾸면 레이아웃이 깨지는 취약한 결합. `support-search`도 기존 select의 parent를 `replaceWith`로 바꿔치기한다. 재작성 시 처음부터 "타일 + 다이얼로그" 컴포넌트로 선언적으로 그려야 한다.
3. **전체 리렌더**: 체크박스 하나에도 `save()` + 전체 innerHTML 재생성 + rankSkills/compareSkills/acquisition/프리셋 비교 재계산 + deck-details 재구성. 열린 다이얼로그가 닫혀 버린다(포커스만 복원). 상태 → 파생값 메모이제이션(event/style/required/bookmarks/decks 키) + 부분 렌더가 필요.
4. **상태 변이 산재**: `state.deck`을 recommendations.js, leader-guide.js가 직접 변경, `state.recommendations`를 campaign.js가 교체. 단일 store + action(예: `setFactorDeck`, `toggleRequired`, `applyLeaderPreset`)으로 모으기.
5. **이벤트 객체 변조**: `structuredClone(event)` 후 `recommendedByStyle`를 guideGroup으로 덮어쓰고 leaderRevision과 합친다. "대회 데이터"와 "공략 오버레이"를 분리한 `RecommendationContext {event, style, guideSkillNames[], sources[]}`로 만들 것.

### 4.2 하드코딩 (대회/공략 특화)
- `"cm39"`가 기본 프로필, guideGroup 활성 조건(`r.event === "cm39"`), selectCampaignRunner 기본값, 백업 검증(`["cm39","loh12"]`)에 하드코딩. 데이터 파일명도 `cm39-guide.json`, `leader-guide-6191261.json`(게시글 번호) 고정.
- UI 문구에 "11월 챔미 공략 예시", "선행 인자작 · 10월 26일 개정 공략", "11월 한신 잔디 2200m · 선행 · 무인도용", "게시 2026-10-26 14:07", "직활강…광명 내장은 크로노 제네시스 기준", "4가지 인자작 편성", "디시 선입 공략 참고"(어떤 대회든 '선입'), "인자작·본육성 시나리오: 무인도" 고정.
- `specialRouteStatus` 기본 시나리오 `"island"`, 시나리오 전용 스킬 ID 11개 코드 내 큐레이션.
- `renderPerformance` 기본 비교 카드 `30242`, `30028`; 레벨 목록 `[30,35,40,45,50]`; 자동 추천 레벨 50 고정(`assumptionLevel`), `performanceLevel`/`fullLevelComparisonVersion` 강제 마이그레이션 잔재.
- 스킬 마진(`skill-margins.json`)은 한신 2200 한 코스 전용이며 노트 문구에도 하드코딩.
- 각질/유형/등급/계절/날씨/상태 라벨 배열이 여러 파일에 중복(`["도주","선행","선입","추입"]`, `["스피드",…,"그룹"]` 등).
→ 재작성: `campaigns/{eventId}.json` 매니페스트(공략 그룹, 주자, 프리셋, 인자작 카드 후보, 개정 공략 목록, 시나리오 id, 문구)로 일반화하고 `events.json`에 `scenario`, `guides[]` 참조를 넣는다. 공략 오버레이는 `scope` 매칭(event/style/track/distance/ground)으로 0..N개 적용.

### 4.3 알고리즘상의 결함/개선점
1. `contextFor`의 `basis_distance` 키는 스킬 데이터에 존재하지 않고 실제 키는 `is_basis_distance`(12회) → 근간거리 조건은 항상 unknown 통과. 키 매핑 수정 필요.
2. `distanceTypeId`: `<1600`을 단거리로 처리(게임 기준 단거리 ≤1400, 마일 1401~1800로 알려짐; 1500m 처리 확인 필요).
3. 동적 조건을 전부 통과 처리해서 1342개 중 1305개가 "unknown". `fit.matches`는 '정적으로 일치한 항 수'일 뿐인데 점수(5+8×matches)에 직접 들어가 "조건이 많을수록 점수↑" 편향 — 예: 장거리·선행 전용 조건이 있는 스킬이 범용 스킬보다 높게 나온다. 
4. 마이너스 스킬(`여름 우마무스메×`, `한신 경기장×`, `진창길×` 등)이 조건 일치로 valid·점수 13을 받아 도감에서 "마장·각질 정적 조건 일치"로 표시된다(카드 경로가 없어 덱 추천에는 안 들어가지만 오해 소지). `category`/효과 부호로 디버프·자기 페널티 스킬을 구분해야 한다.
5. 비한국어(`localized:false`) 고유/진화 스킬이 rankSkills 상위에 섞임(도감에서 기본 숨김이라 표면화는 적음). 도감 정렬은 "적합 → 공략/북마크 → 이름" 등 사용자 선택 가능 정렬이 바람직.
6. `balancedDeck`의 `bodySkills`는 인자작 대상의 `innate`만 반영(awakening 미반영), `skillValue = min(60, score)` 캡으로 필수 1000점과 북마크 60점이 동일 가치가 됨(필수는 scarcity 사전식으로 별도 보장 — 의도된 설계지만 문서화 필요). 다중 시작은 필수 보유 카드 상위 24개만 시드.
7. `presetDeck`(본육성)은 `state.ownedSupports`(SSR만)로 보유 판정, `planFactorPreset`(인자작)은 `own`(R/SR 포함)으로 판정 → 프리셋에 SR이 있으면 두 함수가 다르게 동작. 보유 판정을 단일 `isOwned`로 통일.
8. `presetDeck`/`planFactorPreset`은 대여 1장 외 미보유 카드를 **조용히 빈칸**으로 둔다(대체 추천 없음). balancedDeck으로 빈칸 보완하는 옵션이 자연스럽다.
9. `additionalCards`와 `balancedDeck`이 서로 다른 점수 체계(Σscore×0.65 vs 정규화 가중합)를 쓴다. `suggestDeck`은 죽은 코드. 하나의 스코어링 모듈로 통합.
10. 상대 성능은 "동급·동유형 최댓값 대비 비율의 산술평균" — 의욕 효과처럼 대부분 0인 항목 하나가 평균을 크게 깎는다(아몬드 아이 motivation 0/100). 항목별 가중 또는 z-score 고려.
11. 커스텀 대회가 이전 대회의 `banPolicy`를 상속(§1.4).
12. `balanceSignature`가 `event` 객체 전체를 JSON화해 비교(무거움, 키 순서 의존).

### 4.4 성능
- **초기 로드량**: deck/skills 진입 시 skills.json 1.43MB + support-performance.json **3.35MB(skills 탭에선 불필요한데도 로드)** + events + cm39-guide + leader-guide 63KB + 프리페치 skill-details 1.4MB + skill-margins 0.43MB + factor-details. 성능 DB details를 펼치면 support-performance.json을 **또 fetch·parse**.
- support-performance.json의 약 55%(sourceTables 1.29MB, sourceEffects 0.25MB, unique.secondaryRaw, provenance.local 등)는 런타임 미사용 → 빌드 단계에서 `effects`만 `{id: {rarity,type,maxLevel, v:{key:[…maxLevel]}}}` 형태로 슬림화(수십 KB 수준 예상), 원본/감사 데이터는 별도 파일로 분리하고 상세 표시 시 카드 단위 지연 로딩.
- skills.json도 덱 추천에 필요한 인덱스(`skillId → {hint, event, family, conditions…}`, `cardId → skills`)를 빌드 시 미리 만들어 두면 런타임 `families()` 4-pass, `bundle.skills.find`(O(n) 반복 — mainSkills 목록, routeText, required 매핑 등에서 다수) 비용이 사라진다. 현재 `catalog.supports.find`, `bundle.supports.find`, `available("supports")`(매번 filter) 호출도 많다 → Map 인덱스.
- 프리셋 비교마다 `acquisition` + `compareSkills`(2220개 map+sort) 반복. 매 렌더 수행.
- `r.balanceReport.rows[].hits`에 스킬 객체 전체(hint 배열 등)가 들어가 IndexedDB 프로필과 백업 JSON이 비대해짐 → id·점수 요약만 저장.
- 무거운 계산(balancedDeck 25회 탐욕 × 6슬롯 × 풀 ~250장)은 Web Worker로 옮기는 게 안전(앱에 이미 worker 패턴 존재).

### 4.5 데이터 품질/일관성
- id 타입 혼재(number vs string), 서포트 유형 표기 혼재(`command` 숫자 / `type` 문자열 / perf `type` 숫자).
- 같은 정보 중복: leader-guide `cards[].metrics`(성능 DB 사본), `presets[].routes`(skills.json hint/event로 계산 가능), `supports[].skills`(hint/event의 역인덱스). 빌드 타임 파생으로 일원화.
- `eventRegionConfirmed`가 전부 false라 캐릭터 이벤트 경로가 항상 "미확인" 라벨.
- `recommendations.css`, `factor-details.json`이 미러에 없음(배포본에 있는지 확인 필요).

### 4.6 접근성/UX
- 장점: aria-label/aria-controls/aria-live, Escape 처리, 포커스 복원, IME 조합 고려 등 신경 쓴 부분이 많음 → 재작성 시 유지.
- 단점: 거의 모든 섹션이 "…보기" 버튼 뒤에 숨어 있어 흐름 파악이 어렵고, 토글할 때마다 다이얼로그가 닫힌다. 안내 문구가 매우 길다(deck-details가 120자 초과 문단을 자동 접는 이유).

### 4.7 재작성 시 모듈 분할 제안

```
domain/
  conditions.ts      contextFor, evaluateCondition(expr, ctx) → {pass, matched, unknownTerms}, 키 매핑 테이블
  eventRules.ts      normalizeRuleSkill, isSkillBanned(skill, event)
  skillIndex.ts      buildSkillIndex(skills.json) → byId, families, cardToSkills, characterRoutes
  acquisition.ts     routesFor(deck, character) → Map<skillId, Route[]>
  skillRanking.ts    rankSkills(ctx, prefs) / compareSkills(...)  (점수 상수 SCORE = {required:1000, bookmark:60, guide:40, base:5, perMatch:8, duplicateFactor:0.15, fixedFactor:0.25})
  supportPerf.ts     effectAt, relativePerformance(card, peers, level) (GROUPS 상수)
  deckBuilder.ts     balancedDeck (상수 SAME_TYPE_PENALTY=0.35, SKILL_CAP=60, MULTI_START=24, DEFAULT_WEIGHTS), additionalCards, presetToDeck(preset, isOwned, constraints)
  specialRoutes.ts   데이터 파일(special-routes.json)로 외부화 + 현재 시나리오 파라미터
  campaigns.ts       캠페인 매니페스트 로딩, 오버레이(scope 매칭), 주자 프로필 전환
state/
  profileStore.ts    IndexedDB 영속, 스키마 버전/마이그레이션, 백업 검증(zod 등)
  recommendationSlice.ts  actions: setEvent/Style/Runner, setDeckSlot, toggleBookmark/Required, applyPreset, runBalanced …
  selectors.ts       메모이즈된 ranked/comparison/coverage
ui/
  RaceSettings, CustomEventForm, MainDeckPanel(+PresetCompare), FactorDeckPanel(+BalanceSettings, DeckPicture, ExtraCandidates),
  LeaderGuidePanel(일반화: GuideOverlayPanel), FactorComparison, SkillEncyclopedia, SkillDetailDialog, FactorEncyclopedia,
  SupportPicker(검색/필터 콤보박스), CharacterPicker, PerformanceCompare, DetailDialog(공통)
workers/
  deckBuilder.worker.ts
build/
  slim support-performance, 인덱스 사전 생성, id 타입 정규화, 라벨 사전(labels.ko.json)
```

핵심 원칙: (1) 대회/공략/시나리오 특화 정보는 전부 데이터로, (2) 계산은 순수 함수 + 상수 export + 단위 테스트(현재 node에서 그대로 실행 가능할 정도로 순수함 — 이 점은 유지), (3) UI는 상태 구독 기반 부분 렌더, (4) 대용량 원본 데이터는 빌드에서 슬림화하고 상세는 지연 로딩.
