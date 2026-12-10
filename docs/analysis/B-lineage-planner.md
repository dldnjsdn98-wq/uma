# B. 가계도 설계(planner) · 공략 모음(guides) 분석

대상: 인자 공방 미러 소스 `(배포본 미러)/`
범위: `data-tab="planner"`(가계도 설계)와 `data-tab="guides"`(공략 모음). 재구현용 기능 명세를 목표로 함.

---

## 0. 개요와 파일 맵

### 0.1 모듈 의존 관계

```
app.js ──planner()──► basePlanner() (레거시 7칸, 결국 숨김)
        │            └► campaign.js: campaignPanel()
        │                  ├► general-planner.js: generalPlanner()     ← 실제 핵심 UI
        │                  │     ├► tree-workspace.js: mountTreeWorkspace, draftFromPlan, inspectDraft
        │                  │     │     ├► slot-recommendations.js (recommendSlot, partialAffinity) ──► tree-workspace.js(inspectDraft)  ※순환 import
        │                  │     │     ├► candidate-redesign.js ──► rental-record.js
        │                  │     │     ├► tree-state.js (copyBranch, swapBranches, moveTreeCard)
        │                  │     │     ├► lineage-edit.js (geneReference만 사용)
        │                  │     │     ├► lineage-view.js (downloadLineage)
        │                  │     │     └► Worker: candidate-batch-worker.js ──► candidate-batch.js(누락), precise-search.js(누락)
        │                  │     ├► inheritance-picker.js
        │                  │     ├► lineage-editor.js / lineage-view.js.lineageMarkup (import만 하고 미사용)
        │                  │     └► Worker: planner-worker.js ──► campaign-engine.searchPlans | precise-search.preciseSearch(누락)
        │                  ├► planner-preset.js, campaign-profiles.js
        │                  └► campaign-engine.js (makeAffinity, affinityBreakdown)
        └──renderGuides──► guides.js ──► campaign.js (getCampaign, selectCampaignRunner)

campaign-engine.js ──► lineage.js ──► engine.js, foundation-factors.js, race-conditions.js
                   ──► lineage-constraints.js, rental-record.js
```

### 0.2 미러에 없는 파일 (중요)

다음은 코드가 참조하지만 미러에 없다. 재구현할 때는 사용처를 보고 계약을 추론해야 한다(§2.15, §2.16).

| 파일 | 참조 위치 | 역할(추론) |
|---|---|---|
| `precise-search.js` | planner-worker.js, candidate-batch-worker.js | `preciseSearch(runner, guide, cards, owned, affinityData, options)`. 시간 예산 안에서 "빠른 결과 → 정밀 개선"을 진행하는 분기 한정(branch & bound) 탐색. `searchPlans`를 내부 평가기로 재사용하는 것으로 보임 |
| `candidate-batch.js` | candidate-batch-worker.js | `runCandidateBatch(ids, {budgetMs, prepare, evaluate, emit})`. 후보 여러 개를 순서대로 정밀 탐색 |
| `tree-workspace.css` | tree-workspace.js가 `<link>`로 동적 삽입 | 트리 그리드와 카드 스타일. 일부 `.tw-*`는 dialogs.css에 있음 |
| `inheritance-picker.css` | inheritance-picker.js가 동적 삽입 | 계승기 선택 슬롯 스타일 |

### 0.3 사용하지 않는 export와 죽은 코드

- `general-planner.js`는 `mountLineageEditor`(lineage-editor.js)와 `lineageMarkup`, `downloadLineage`(lineage-view.js)를 import하지만 **호출하지 않는다**. 적인자 직접 편집기(`lineage-editor.js`, `lineage-edit.js`의 `evaluateEditedLineage`, `editLineageFactor`)는 지금 UI에 나오지 않는다. tree-workspace가 같은 기능을 대체한다.
- `tree-state.js`의 `createHistory`는 미사용이다. undo/redo는 tree-workspace 안에서 따로 구현한다.
- `campaign-engine.js`의 `allocateRed`, `generationFeasibility`, `targetNeeds`(내부 사용만), `draftPlan`, `G1_RACES`/`G1_PAIRS`는 사용되지 않는다. G1 보너스 계산은 `affinityBreakdown`의 actual/planned 인자를 아무도 넘기지 않아 늘 0이다.
- `lineage.js`의 `foundationEligible`는 미사용이다.
- app.js `basePlanner()`의 7칸 `<select>` 트리, 적인자 행, `#validation`은 렌더된 뒤 `generalPlanner`가 `display:none`으로 숨긴다. `${false?...}` 필수 계승기 잠금 체크박스는 아예 렌더되지 않는다.
- general-planner의 "자가 계통 보유마" 섹션(`ownBox`)은 `ownBox.hidden=true`로 **항상 숨겨진다**. 예전 저장값 `selfPairIds`는 마운트할 때 트리 초안의 고정 모드로 옮겨지고 지워진다.

---

## 1. 기능 상세

### 1.1 탭 진입과 화면 구성 순서

사용자가 사이드바의 "가계도 설계"를 누르면 `app.js`의 `render()`가 `planner()`를 호출한다.

1. `basePlanner()`: `#content`에 레거시 안내 패널, `.tree`(7개 `.node`, 각 노드에 `<select data-slot>`), `#validation`을 그린다.
2. `campaignPanel(...)`(await 하지 않음):
   - `data/affinity.json`을 처음 한 번만 fetch해서 모듈 전역 `affinityData`에 캐시한다.
   - 빈 `section.panel`을 `#content` 맨 앞에 prepend한다(공략 프리셋 영역).
   - `generalPlanner(...)`를 호출한다(await 하지 않음). `data/inherited-skills.json`을 처음 한 번 fetch해서 `skillCatalog`에 캐시한 뒤, 자기 패널을 맨 앞에 prepend한다.
   - `renderScore()`: 7칸(`state.slots`)이 모두 차 있으면 "선택 가계도 기본 상성" 패널을 섹션 뒤에 붙인다.
   - `getCampaign()`으로 `data/cm39-guide.json`을 불러와 "11월 챔미 공략 프리셋" `<details>`를 그린다.
3. app.js `planner()`의 나머지: 레거시 노드마다 "완성 후 남길 적인자" select를 붙이고(숨겨진 상태), 최종 주자 시작 적성 문구와 안내 문구를 덧붙인다.

최종 화면(위에서 아래):

1. **범용 가계도 패널**(general-planner box)
   - 설명 문단
   - 기본 입력 툴바: 최종 육성마, 각질, 대회 마장, 거리
   - "부모·조부모가 남길 대회용 적인자" select
   - 클래식 루트 기준 설명
   - "반드시 포함할 계승기 · 최대 6개": 이미지 picker 6칸과 "부모 고정" 체크
   - (숨김) 자가 계통 보유마
   - `<details>` 대여 인자 등록·위치 고정
   - 탐색 방식, 정밀 제한 시간
   - **트리 워크스페이스**(treeHost, 생성 버튼 바로 앞에 삽입)
   - [자동 가계도 생성] [탐색 취소] 버튼
   - 결과 영역 `data-results`(aria-live)
2. **11월 챔미 공략 프리셋** `<details>`
3. (조건부) **선택 가계도 기본 상성** 패널. 아래 타이밍 버그 참조.
4. 숨겨진 레거시 트리와 검증 영역

> 타이밍 버그: `generalPlanner`는 `oldScore=root.querySelector('[data-score]')`를 찾아 숨긴다. 그런데 `skillCatalog`가 이미 캐시돼 있으면 `generalPlanner`가 동기적으로 끝나고 그 뒤에 `renderScore()`가 점수 패널을 만든다. 그래서 탭에 **두 번째 들어올 때부터는 점수 패널이 숨겨지지 않고 보인다**(7칸이 모두 찬 경우).

### 1.2 레거시 7칸 플래너 (app.js `basePlanner`, 숨김)

- 슬롯 이름: `['최종 육성마','부모 1','부모 2','조부모 1-1','조부모 1-2','조부모 2-1','조부모 2-2']`. 값은 `state.slots[0..6]`(card id 문자열)이다.
- 각 노드에 기본 적성(더트·마일 등급)과 "클래식 루트 시작 최소 보정"(`starsNeeded(c, trainingTargets(c))`)을 표시한다. 보유 여부 문구는 "보유 등록됨" 또는 "미등록 · 보유 확인 또는 대여 필요"다.
- 변경하면 `state.lineagePlan=null`로 지우고 저장한 뒤 다시 렌더한다.
- `validatePedigree(slots, cards, [])`의 오류를 보여 준다.
  - "최종 육성마를 선택하세요."
  - "부모와 조부모 6칸을 모두 선택하세요."
  - "육성 대상과 부모에 같은 캐릭터를 사용할 수 없습니다."
  - "부모 두 칸에 같은 캐릭터를 사용할 수 없습니다."
  - 통과하면 "배치 기본 조건 통과 · 적인자 배분과 상성은 별도 검증 필요"
- "필수 계승기 지정 초기화" 버튼은 `state.mandatory=[]`로 만든다.
- 적인자 행(app.js `planner()`): `state.redFactors[0..5]`(`{type:'other'|FACTORS키, stars:1..3}`)를 편집한다. 선택지는 `raceTypes(state.lineagePlan?.race || state.generalPlanner || 기본)`에 들어가는 종류뿐이다. 대회 조건 밖 종류가 저장돼 있으면 "기존 X 인자는 대회 조건 밖입니다. 자동 가계도를 다시 생성하세요."를 띄운다.
- 최종 주자 문구: "최종 주자에게만 적용되는 6칸: 더트 n★ / 마일 m★ → 최종 육성 시작: 더트 G / 마일 G". 계산은 `startGrade(apt, 합계별)`이다.

→ **재구현할 때 버려도 되는 UI**다. 다만 `state.slots`와 `state.redFactors`는 트리 저장(`onSave`)이 갱신하고, 다른 탭(덱 추천 등)이 참조할 수 있으니 데이터 동기화는 유지해야 한다.

### 1.3 범용 가계도 패널 입력 (general-planner.js)

`config = {runner: state.slots[0]||'', style:'2', dirt:4, mile:6, surface:'turf', distance:2200, mandatory:[], ...state.generalPlanner}`

| 입력 | 요소 | 값 |
|---|---|---|
| 최종 육성마 | `select[data-field=runner]` | `available('cards')`(출시분, "미출시 포함"이 켜져 있으면 전체). 바꾸면 `workspace.setRunner(id)`로 트리 #0을 교체(undo 대상)하고 저장 |
| 각질 | `select[data-field=style]` | `1` 도주, `escape` 대도주, `2` 선행, `3` 선입, `4` 추입 |
| 대회 마장 | `select[data-field=surface]` | `turf` / `dirt` |
| 거리(m) | `input[type=number] data-field=distance` | 1000~4000, step 100 |
| 남길 대회용 적인자 | `select[data-output]` | `raceTypes(config)`=[마장, 거리유형, 각질유형]. 표시 순서는 [거리, 각질, 마장], 라벨은 "X 3★". 기본값은 거리유형. 각질·마장·거리를 바꾸면 `updateOutput()`이 선택지를 다시 만든다 |
| 필수 계승기 1~6 | `select[data-required]`(숨김) → 이미지 picker | `skillCatalog` 중 현재 카드 목록에 의상이 있는 스킬. 라벨은 "스킬명 — 의상 라벨들" |
| 탐색 방식 | `select[data-search-mode]` | `precise`("빠른 결과 + 정밀 개선", 기본) / `fast`("빠른 추천만") |
| 정밀 제한 시간 | `select[data-search-budget]` | 15000 / 60000 / 180000 ms |

- `read()`는 DOM 값을 config에 반영한다. 숫자 필드는 Number로 바꾸고, `requiredSkills`를 갱신하며, `mandatory=[]`로 비우고, `selfPairIds`와 `selfPairSwap`을 읽고, `Object.assign(config, CLASSIC_TARGET)`을 적용한다. 그래서 config에 `dirt:4, mile:6, middle:6, long:6`이 항상 들어간다.
- 레거시 마이그레이션: `config.requiredSkills ??= mandatory.map(cardId → 그 카드가 들어 있는 skillCatalog 항목의 id)`.
- 안내 문구는 "더트작"(부모·조부모로 더트·마일 GI도 달려 공통 우승 상성을 쌓는 것)의 개념, 출주 적성과 남길 빨간 인자가 별개라는 점, 클래식 루트 기준을 설명한다. 고정 문구라 재구현할 때 그대로 옮기면 된다.

### 1.4 필수 계승기 picker (inheritance-picker.js)

- `inheritanceChoices(skills, cards, owned, label)`: `inherited:true`인 스킬을 `id` 기준으로 병합한다(같은 id가 originalId만 다르게 중복될 수 있음, §3.3). 각 스킬의 `candidates`는 현재 카드 목록에 있는 의상들이며 `{id, label, owned, image:'assets/cards/{id}.png'}` 형태다.
- 원래 `<select data-required>` 6개를 숨기고 각각 `div.inheritance-slot`으로 감싼다. 슬롯 구성은 다음과 같다.
  - 제목 "필수 계승기 N"
  - 열기 버튼: 선택한 스킬 이름과 의상 초상화 목록, 각 의상에 "보유 의상" 또는 "미보유 · 대여 필요" 배지
  - "부모 고정 (최대 2개)" 체크박스와 "부모 고정" 배지
  - `<dialog>`: 검색창("계승기·캐릭터·의상 검색"), 결과 수, "선택 해제" 버튼, 옵션 버튼 목록
- 검색은 NFKC 정규화, 소문자화, 공백 제거 후 `스킬명 + 의상 라벨들`에 부분 일치로 찾는다.
- 다른 칸에서 이미 고른 스킬은 비활성화하고 " · 다른 칸에서 선택됨"을 붙인다.
- 키보드: 검색창에서 ↓는 첫 결과로 포커스, Enter는 첫 결과 선택, Esc는 닫기. 결과 목록에서는 ↑/↓로 순환한다. IME 조합 중(`isComposing`)에는 무시한다.
- 부모 고정은 `config.parentRequiredSkills`(최대 2개)에 들어간다. 2개를 넘기면 status에 "부모 고정은 최대 2개입니다. 기존 고정을 해제한 뒤 선택하세요."를 띄운다. 선택을 바꾸면 이전 스킬의 고정은 풀린다.
- 바뀔 때마다 `onChange` → `read()`, `config.output`, `config.rentalRecord=readRental()` → `save()`.
- `refresh()`: undo/redo나 라이브러리 복원 때 config 값으로 select와 고정 상태를 다시 맞춘다.
- 의미: 직계 부모(#1, #2)에 있으면 "육성 시작 계승 힌트 대상(녹인자 보유 필요)", 조부모(#3~#6)에 있으면 "육성 중 확률 계승 대상 · 습득 보장 아님". 부모 고정이면 반드시 #1이나 #2에 둬야 한다.

### 1.5 대여(렌탈) 이력 등록 (general-planner `<details>` "대여 인자 등록·위치 고정")

UI 요소:

- "등록한 대여 이력" select: "새 이력 등록" 또는 `state.rentalRecords[].name`. 바꾸면 그 레코드를 `config.rentalRecord`로 복사해 저장하고 `apply('planner')`로 탭 전체를 다시 렌더한다.
- "이력 이름" input과 [대여 이력 저장] 버튼, 상태 텍스트.
- ☐ "등록한 계통을 고정해서 계산"(`data-fixed-rental`): 꺼져 있으면 `readRental()`이 `null`을 돌려준다.
- "사용 위치" select: 1 부모 1, 2 부모 2, 3 조부모 1-1, 4 조부모 1-2, 5 조부모 2-1, 6 조부모 2-2. 기본값은 2.
- ☐ "7개 개체의 실제 완성 이력·적인자를 모두 확인함"(`confirmed`).
- 7행: 대여 본체, 본체의 부모 1·2, 본체의 조부모 1-1·1-2·2-1·2-2. 행마다 의상 select, 적인자 종류(10종, 기본 middle), 별(1~3, 기본 3), "확인한 스킬 (쉼표 구분)" 텍스트.

동작:

- 저장: 체크가 꺼져 있거나 본체가 비어 있으면 "계통 고정을 체크하고 대여 본체를 선택하세요."를 띄운다. 그 외에는 `{id: 기존 id || 'rental-'+Date.now(), name: 입력값 || '대여 이력 '+(n+1), record: structuredClone(record)}`를 upsert하고 "브라우저에 저장했습니다."를 띄운다.
- 레코드는 `normalizeRental`(§2.10)로 트리 인덱스 잠금(`locks`)으로 바뀐다. 사용 위치 p의 본체는 #p에, 본체의 부모는 #2p+1과 #2p+2에, 본체의 조부모는 그 자식 인덱스에 들어간다. 조부모 위치(3~6)를 고르면 증조·현조 인덱스(최대 #30)까지 잠긴다.
- 의미: 부모 위치 대여는 "최종 주자 육성에서 부모 대여"이고, 조부모 위치 대여는 "이전 부모 육성 단계에서 조부모 개체 대여"다. 화면 문구는 "최종 육성에서 두 계통을 동시에 빌리는 것으로 처리하지 않습니다"이다.
- `confirmed`는 체크가 켜져 있고 7칸이 모두 채워졌을 때만 참이다. 확정 레코드의 개체는 "등록된 완성 개체"로 취급하며 과거 육성 시작 조건은 검증하지 않는다(`registeredIndices`).

### 1.6 자가 계통 보유마 (숨김)

- "먼저 부모로 배치할 보유마"와 "그쪽 조부모로 배치할 보유마" 두 select, ☐ "두 보유마의 부모 ↔ 조부모 역할 교환 허용".
- 지금은 숨겨져 있다. 마운트할 때 `config.selfPairIds`에 값이 있고 `treeDraft`가 없으면, 초안의 #branch와 #(branch*2+1)에 그 카드를 넣는다. branch는 대여 위치가 1이면 2, 아니면 1이다. 모드는 swap 허용이면 `branch`, 아니면 `exact`로 정하고, `selfPairIds=[]`로 지운다.
- 엔진(`searchPlans`)은 아직 `selfPairIds`와 `selfPairSwap`을 지원한다(§2.7).

### 1.7 자동 가계도 생성 (탐색) 흐름

1. [자동 가계도 생성] 클릭
   - `read()`, `config.treeDraft = workspace.read()`, `config.output`, `config.rentalRecord = readRental()`, 저장.
   - 버튼을 비활성화하고 "먼저 사용할 수 있는 빠른 가계도를 찾고 있습니다…"를 표시한다.
   - `requestSignature = searchSignature()`를 기록한다. 서명은 `JSON.stringify({draft, fields, required, pins, rental, output, owned})`이다.
   - `new Worker('./planner-worker.js', {type:'module'})`를 만들고 [탐색 취소]를 활성화한다.
   - postMessage 내용은 §2.16 참조.
2. Worker 메시지를 받을 때마다
   - 비활성이거나 box가 DOM에서 떨어졌으면 종료한다.
   - **입력 서명이 바뀌었으면** 종료하고 "탐색 중 입력이 변경되어 이전 결과를 적용하지 않았습니다. 현재 편집은 유지됩니다."를 띄운다.
   - `out.alternatives[0].score.base`가 지금까지 적용한 점수보다 높으면 `workspace.setPlan(lineage)`로 **트리에 자동 반영**하고(undo 히스토리에 commit), 서명을 갱신한다.
   - `out.progress`가 없으면 최종 메시지이므로 finish한다(worker terminate, 버튼 복구).
   - 최종 메시지인데 결과가 없고 오류만 있으면 `workspace.setErrors([out.error])`를 호출한다. 트리 상태줄에 오류가 뜨고, 자동 칸이 아닌 카드는 빨간 테두리로 바뀐다.
   - `show(out, ended)`로 결과 영역을 갱신한다.
3. 결과 영역(`show`)
   - 1행: `<strong>단계 문구</strong> · 시간`.
     - 정밀 모드 진행 중: "빠른 결과 표시 · 정밀 개선 중"(phase==='initial') 또는 "정밀 개선 중".
     - 정밀 모드 종료: 완료이면서 결과 있음은 "범위 내 개선 검사 완료", 완료인데 결과 없음은 "설계 결과 없음 · 원인 확인", 미완료는 "제한 시간 종료 · 현재 최고 결과 유지".
     - 빠른 모드: "빠른 추천 완료".
     - 시간: 정밀은 "첫 결과 x.xx초 · 경과 y.yy초"(`scope.firstResultMs`, `scope.elapsedMs`), 빠른은 "경과 y.yy초".
   - "현재 최고 N점 · 최초 M점 대비 +k점"(`scope.initialScore`). 결과가 없으면 `out.error` 또는 "성립 후보 탐색 중".
   - 정밀 모드 통계: "부분 배치 검사 {expanded}건 · 윗세대 추가 검증 {validated}회 · 상한으로 제외 {scorePruned} · 조건으로 제외 {constraintPruned} · {optimalWithinScope ? '현재 윗세대 검증 범위 내 최고점 확인' : '최적성 미확정'}"과 `scope.description`.
   - 빠른 모드: "빠른 제한 탐색 · 전체 최적 보장 없음".
   - 결과가 없고 `out.diagnostics`가 있으면 "검사에서 확인된 탈락 사유" 목록(`message (count회 기록)`)과 "모든 배치가 불가능하다는 뜻은 아닙니다."를 표시한다.
   - `ownershipWarning`: "최종 주자 의상이 미보유입니다. 설계는 제공하지만 실제 육성 전에 확보해야 합니다."
   - 후보마다 "후보 n · 기본 상성 N점 [이 후보를 가계도에 표시] {rentalRequests의 stage (#parent)} / …". 버튼을 누르면 탐색을 끝내고 해당 lineage를 `setPlan`한 뒤 "후보 선택으로 탐색 종료 · 선택한 가계도 유지"를 띄운다.
4. [탐색 취소]: finish. 마지막 결과가 있으면 "탐색 중단 · 마지막 최고 결과 유지", 없으면 "탐색을 중단했습니다. 기존 가계도는 유지됩니다."
5. `worker.onerror`: "계산 오류가 발생했습니다. 다시 시도하세요."

엔진 실패 메시지는 `searchPlans`와 `buildLineage`의 `fail(...)`에서 나온다. 주요 메시지는 아래와 같고, 재구현할 때 오류 코드로 바꾸는 것을 권장한다.

- '최종 주자가 출시 목록에 없습니다.'
- '대회와 다른 적인자는 부모·조부모에 배치할 수 없습니다.'
- '필수 계승기는 최대 6개입니다.' / '계승 버전 또는 의상 매핑을 확인할 수 없는 스킬: {id}' / '현재 출시 목록에 해당 계승기 의상이 없습니다: {name}' / '부모 고정은 최대 2개입니다.' / '부모 고정 계승기가 필수 계승기 목록에 없습니다'
- '#i 기반마는 기본 잔디 A 이상이어야 합니다. 위치 고정은 유지됩니다.'
- '필수 계승기의 동일 캐릭터 충돌 또는 클래식 루트 시작 적성/적인자 슬롯 부족: {name}'
- '부모 고정 충돌: 동일 캐릭터 의상 2개, 주자와 같은 캐릭터, 등록 대여 위치 또는 보유·대여/시작 적성 조건을 확인하세요. 고정은 유지됩니다.'
- '부모 고정·등록 대여 위치·필수 계승기 포함·자가 부모와 조부모 최소 1명 보유·동일 캐릭터·클래식 루트 적인자 용량 조건을 동시에 충족하는 후보가 없습니다.' (빔이 비었을 때)
- '자가 계통에 사용할 서로 다른 보유 의상 2명을 선택하세요.'
- '탐색 예산 또는 중단 요청으로 검사를 마치지 못했습니다.' (interrupted)
- '현재 제한 탐색에서 세대별 적성 보정이 가능한 후보를 찾지 못했습니다.' (기본 실패)
- buildLineage 실패:
  - '자가 부모와 그쪽 조부모 최소 1명의 보유 의상이 필요합니다.'
  - '#b 직접 육성에는 자체 조부모 인자 1명 이상이 필요합니다.'
  - '같은 육성 단계에서는 대여 1명만 사용할 수 있습니다.'
  - '최종 주자의 대회 적성을 시작 A로 맞출 수 없습니다…'
  - '부모의 인자작 최소 적성과 목표 적인자 A를 증조부 4칸으로 보정할 수 없습니다.'
  - '조부모 #g의 증조부·현조부 준비 불가: …'
  - '세대별 적성 검증 실패'

### 1.8 트리 워크스페이스 (tree-workspace.js `mountTreeWorkspace`)

#### 1.8.1 구조와 툴바

- 제목 "가계도에서 바로 설계". 안내 문구는 "왼쪽이 육성 대상, 오른쪽이 그 말의 계승원…자동 설계는 잠금만 보존하고 자동 칸은 교체할 수 있습니다."
- ☐ "증조부·현조부까지 보기": 표시 깊이를 2(7칸)에서 4(31칸)로 바꾸고 fitView를 켠다.
- 툴바 버튼:
  - [되돌리기] [다시 실행]: 히스토리가 없으면 비활성
  - [처음 입력으로 복귀]: 마운트 시점 스냅샷
  - [빈 가계도로 시작]: draft와 base를 비우고 #0을 ''로
  - [전체 상세표]
  - [현재 가계도 저장]
  - [그림 저장]
  - [저장 슬롯·임시 스톡]
  - [기능 대응표]
- 상태줄 `data-tree-status`: 오류가 있으면 오류들을 " / "로 잇고, 없으면 "기반마: 기본 잔디 A · 자체 인자 1명 이상 + 대여 최대 1명/육성 · 빈칸은 미검증".
- 점수줄 `data-tree-score`: "현재 전체 기본 상성: N점 (GⅠ 보정 제외)" 또는 "미완성 · 확정 k/7항 부분 점수: N점 (GⅠ 보정 제외)". `partialAffinity(draft, root=0)`으로 계산한다.
- `<details>` "상성 점수와 윗세대 배치 범위": 윗세대는 최적화하지 않는다는 고지.
- 줌 컨트롤: − / range 5~150% / 출력값 / ＋ / [전체 맞추기] [너비 맞추기] [100%].
  - −와 ＋는 ×1.25 단계다.
  - fit은 `min(1, (vw-38)/treeW, (vh-38)/treeH)`이고, width는 높이 제약 없이 같은 식을 쓴다. 최소 0.05다.
  - 줌을 바꿀 때 화면 중심을 유지한다. ResizeObserver로 fit 상태를 계속 맞춘다.
- 드래그 안내 `p.tw-drag-notice`(role=status).
- 공용 `<dialog class="tw-dialog">`: 헤더 제목은 내용의 첫 h2/h3로 자동 설정하고 닫기 버튼이 있다. 닫으면 연 버튼으로 포커스를 돌려준다.

#### 1.8.2 레이아웃

- CSS grid를 쓴다. 행 수는 `rows = 2**depth`, 열 수는 `depth+1`(각 250px), 행 최소 높이는 265px다.
- 노드 i의 깊이는 `d=floor(log2(i+1))`, `span=rows/2**d`, `row=(i-(2**d-1))*span+1`이다. 카드는 `grid-column:d+1; grid-row:row / span span`에 놓는다.
- 렌더 다음 프레임에 SVG(`svg.tw-links`)로 부모 카드 오른쪽 중앙에서 자식 카드 왼쪽 중앙까지 꺾은선(`M x,y H mid V yy H xx`)을 그린다.
- 화면의 왼쪽이 자식, 오른쪽이 계승원(부모)이다.

#### 1.8.3 카드(`article.tw-card[data-card=i]`) 내용

1. "최종 주자/부모/조부모/증조부/현조부 #i"
2. (#1 이상) [⠿ 이동] 핸들
3. 보정 불가이면 "보정 불가 · 시작 상승 한계 초과" 라벨과 `.tw-correction-impossible` 클래스. 조건은 metrics 중 target이 있는데 needed가 null인 항목이 있거나, **preparation advice의 needed가 null**인 경우다.
4. 선택 버튼 `data-pick`: 초상화(44×50)와 라벨, 빈칸이면 "＋ 캐릭터 선택"
5. "{모드 라벨} · {보유 의상 | 미보유 · 본육성 전 확보 | 미보유 · 대여 필요 | 빈칸}". 모드 라벨: auto는 '자동 · 변경 가능', exact는 '정확 위치 고정', branch는 '같은 계통 부모↔조부모 교환', include는 '반드시 포함 · 부모/조부모 6칸 자동'
6. 획득 방법(`acquisition`): '본육성 전 주자 의상 확보 필요' / '대여 계통 · 이력 확인 필요' / '직접 육성 목표' / '입력 대기'
7. 검사 상태: '현재 배치 불가' / '추가 준비 필요' / '미완성 · 계승원 미입력' / '조건 충족 · 계획상' / '미완성'
8. 배지(있으면)
9. (#1 이상) "남길 적인자" select(10종), "별" 1~3, ☐ "적인자 잠금"
10. "시작 보정 · 필요/현재/부족": target이 있고 needed가 0이 아니거나 null인 종류만 "더트 4/3/1★" 또는 "도달 불가"로 적는다. 없으면 "추가 보정 0★"
11. "보정 후 시작 적성": 더트/마일/중거리/장거리 등급
12. (깊이 3 이상) "플레이어 준비 안내 · 필수 배치 조건 아님": 클래식 기준 대비 필요/반영/부족
13. [상세·고정 설정] [이 칸 추천]
14. 경고 목록 `.tw-error`

카드 안의 select나 체크박스를 바꾸면 `commit()`으로 factor.type/stars/factorLocked를 갱신한다.

#### 1.8.4 칸 이동·교환 (드래그)

- 핸들 클릭 방식
  - 첫 클릭으로 source를 선택한다. 버튼 문구가 "이동 취소", "이 칸과 교환"(채워진 칸), "여기로 이동"(빈칸)으로 바뀌고, 안내에 "#i 이동 대상 칸을 선택하세요. Escape로 취소할 수 있습니다…"가 뜬다.
  - 두 번째 클릭으로 `performMove`를 실행한다.
- 포인터 드래그
  - pointerdown에서 capture하고, 5px 이상 움직이면 활성화한다.
  - 이동 중에는 `moveTreeCard`를 시험 실행해서 대상 카드에 `.tw-drop-allowed` 또는 `.tw-drop-blocked`를 붙이고 이유를 안내한다.
  - pointerup하면 대상 카드에서 실행하고, 밖에서 놓으면 취소한다("가계도 밖에 놓아 이동을 취소했습니다.").
  - 네이티브 HTML drag는 막는다. Esc, pointercancel, lostpointercapture는 취소로 처리한다.
  - 드래그 직후 250ms 동안 클릭은 무시한다.
- 시작할 때 `editSignature`(draft+base)를 기록한다. 실행 시점에 다르면 "가계도가 변경되어 이동을 취소했습니다. 다시 선택하세요."
- 성공 메시지: "#a → #b 한 칸 교환|이동 완료 · 계승원은 원래 칸에 유지됩니다…". **개체만 움직이고 그 아래 조상은 그 자리에 남는다.**
- 규칙(`moveTreeCard`)은 §2.17 참조.

#### 1.8.5 캐릭터 선택 다이얼로그 (`picker`)

- "#i 캐릭터 선택": 검색창(이름·의상, NFKC 정규화), ☐ "보유 의상만", [이 칸 비우기], 후보 버튼 그리드(초상화 46×54, 라벨, "보유" 또는 "미보유 · 대여").
- 선택하면 `n.cardId=id`, `n.instanceId='individual-'+i+'-'+Date.now()`이고, #0이면 `onRunner` 콜백으로 상단 runner select를 동기화한다.
- 비우기는 cardId='', mode='auto', factorLocked=false.
- 후보는 `cards`(= available cards) 전체다. 중복 캐릭터를 걸러내지 않으며, 충돌은 경고로만 표시한다.

#### 1.8.6 상세·고정 설정 다이얼로그 (`detail`)

- "#i 개체 설정"
- 도움말(details) "고정 방식 안내": 같은 의상이라도 칸마다 개체·인자 이력은 독립이다. 교환 범위는 현재 계통의 부모·조부모 3칸, 포함 범위는 6칸 전체다.
- (#1 이상) "캐릭터 위치 조건" select. #1~#6은 4가지 모드를 모두 고를 수 있고 #7 이상은 auto와 exact만 고를 수 있다. 빈칸에 auto가 아닌 모드를 고르면 원래 값으로 되돌린다.
- "적인자 잠금 안내" 도움말
- 적성 표(`table`)
  - "이 육성의 7칸 기본 상성: N점 · 7항 확정|미완성 k/7항 (최종 점수에 합산하지 않음)". `partialAffinity(root=i)`로 계산한다.
  - 상태 문구
  - 10종 적성 행: 기본→시작, 목표, 필요, 현재, 부족, 직접 2세대 출처(#a + #b), 유전자 참고 확률(`geneReference(applied).label`)
  - "유전자 확률 기준" 도움말: 같은 종류 합계 6~11★는 40%, 12★ 이상은 100%. design.u-ma.org 기준이며 한섭 미검증이다.
- 준비 안내(깊이 3 이상)
- #7 이상 안내: "윗세대 배치: 보유 의상 우선 후 육성 대상과의 쌍 상성으로 후보를 정렬…최적화는 아닙니다."
- "이 육성의 대여: #p, … | 없음 또는 계승원 미입력"
- (base.rentalLocks[i]가 있으면) "등록 대여 원본: {라벨} · {종류} n★. 원본은 변경되지 않습니다."
- "메모·배지" 섹션: textarea(최대 2000자), input(최대 40자), [메모·배지 적용](commit)
- "계통 복사·교환" 섹션: 대상 칸 select(자기 자신 제외 전체), [한 칸 복사] [하위 계통 포함 복사] [계통 교환] [이 계통을 임시 스톡에 보관]. 오류는 `role=alert`으로 표시한다(예: '서로 포함되는 가지는 교환할 수 없습니다.').

#### 1.8.7 전체 상세표, 저장, 그림, 라이브러리, 기능 대응표

- [전체 상세표]: "가계도 상세표". 기본 상성 7항 목록("#0 ↔ #1: N점 | 미확정")과 노드별 `<details>`(표와 준비 안내)를 보여 준다.
- [현재 가계도 저장]: `onSave(inspectDraft(...), draft)`. general-planner가 아래 값을 저장한다.
  - `config.treeDraft = draft`
  - `state.slots = draft #0~#6 cardId`
  - `state.lineagePlan = {...plan, target: CLASSIC_TARGET}`
  - `state.redFactors = #1~#6 factor`
  - 저장 후 "현재 입력을 저장했습니다. 빈칸과 경고도 그대로 유지됩니다."
  - 참고로 draft 자체는 **모든 commit 때 `onChange`로 자동 저장**된다(`config.treeDraft`, `config.treeBase`). "저장" 버튼은 레거시 `state.slots/lineagePlan/redFactors`를 동기화하는 역할이다.
- [그림 저장]: 범위(최종 주자·부모·조부모 / 증조부·현조부 포함), 형식(SVG/PNG), ☐ 메모·배지 포함, [그림 내려받기]. 처리는 `downloadLineage`(§2.18)다. 실패하면 "그림 출력 실패: …"를 띄운다.
- [저장 슬롯·임시 스톡]
  - "이름 있는 로컬 저장 슬롯": 이름(최대 80자), [현재 가계도 새로 저장]. `library.slots.push({name, state: snapshot(), created})`이고 snapshot은 draft, base, race, settings를 담는다. 목록마다 [불러오기](commit으로 restoreSnapshot. race와 settings도 콜백으로 상단 UI에 반영)와 [삭제]가 있다.
  - "임시 후보 스톡"(완성 인자 보관함이 아닌 편집용 계통 초안): 붙여넣을 칸 select. 목록마다 [계통 붙여넣기]가 있으며, `copyBranch(entry.draft, entry.root, target)` 결과로 target 하위 인덱스를 교체한다. [삭제]도 있다.
  - 라이브러리는 `onLibrary` → `config.treeLibrary`에 저장된다.
- [기능 대응표]: `data/lineage-feature-audit.json`을 fetch해서 표(기능 링크, 상태, 위치, 검증·남은 작업)로 보여 준다. 참조 사이트(design.u-ma.org) 기능과 대비한 자체 체크리스트다.
- 단축키: Ctrl/⌘+Z는 undo, Ctrl/⌘+Shift+Z와 Ctrl/⌘+Y는 redo. INPUT, TEXTAREA, SELECT에 포커스가 있을 때는 무시한다.

### 1.9 한 칸 추천 / 후보 재설계 (`recommend` 다이얼로그)

[이 칸 추천]을 누르면 "#i 한 칸 추천" 다이얼로그가 열린다.

- 모드 토글: [다른 칸 유지](keep, 기본) / [이 후보 기준 재설계](rebuild)
- "추천 방식 안내" 도움말
  - keep: "최종 주자 상성 높은 순 · 다른 칸과 인자는 유지…". #7 이상이면 "이 윗세대 칸만 교체하면 최종 주자 직접 상성은 바뀌지 않습니다."가 붙는다.
  - rebuild: "모든 후보를 이 칸에 하나씩 고정하여 자동 재설계…후보당 약 1.5초의 개선 예산…최고점 보장은 아닙니다."
- 하단 footer: "선택: {라벨}"과 [이 칸에 적용] 또는 [재설계 결과 적용]
- rebuild 도구: "전체 자동 계산 시간"(전체 후보 완료까지 / 1분 / 3분 / 10분), [후보 자동 계산](또는 "남은 후보 이어서 계산", "전체 다시 계산"), [계산 중단]
- 상태줄, "후보 검색" input(표시만 좁힌다), 후보 radiogroup

**keep 모드** (`recommendSlot`, §2.13)

- 후보는 사용 가능한 모든 카드(`available cards`)다. 각 후보를 그 칸에 넣었을 때의 root 기준 7항 부분 상성으로 내림차순 정렬한다.
- 행 구성: 순위, 초상화, 이름과 의상(라벨을 `이름 [의상]`으로 분해), 태그("보유" 또는 "대여 필요", "배치 가능", "보정 불가", "조건 확인"), 점수와 "현재 대비 ±Δ", "조건 n개 확인" details(reasons). #7 이상이면 "중간 육성 #r · N점"(local root 점수)을 보여 주고, 미완성이면 "미완성 · k/7항 부분 점수"를 보여 준다.
- valid 후보는 "추천 후보 (n명)"에, invalid 후보는 접힌 "조건 위반 후보 보기 (n명 · 점수 높은 순)"에 넣는다.
- 적용하면 commit으로 그 칸의 cardId를 바꾸고 instanceId를 새로 만든다(#0이면 onRunner).

**rebuild 모드** (candidate-batch-worker)

- 모드에 들어가면 `startBatch()`가 자동으로 시작된다. `candidates`의 cardId 중 아직 시도하지 않은 것을 Worker에 넘긴다.
- 메시지 처리
  - `candidate-start`: "자동 계산 중 · k/N명 검사 · 결과 m명 · t초 · {라벨}"
  - `candidate-result`: 같은 후보는 더 높은 점수만 유지한다. finished면 attempted에 추가한다. 다시 그리기는 250ms 단위로 묶는다.
  - 그 밖의 메시지(최종): "전체 후보 검사 완료" / "시간 제한 · 남은 후보 이어서 계산 가능" / "계산 오류: …"
- 시간 제한은 main thread의 setTimeout으로 강제 중단한다.
- 다이얼로그가 닫히거나 서명(draft+base+race+settings)이 바뀌면 중단하고 "입력이 변경되어 계산을 중단했습니다…"를 띄운다.
- 정렬: 결과가 있는 후보를 점수 내림차순으로 "재설계 순위"에 넣고, 나머지는 "미계산·결과 미확인 후보" details에 넣는다(열림 상태 유지). 상태 태그는 계산 중 / 검사 완료(`scope.completed`) / 잠정 결과 / 결과 없음 / 대기 중이다.
- 적용 조건
  - `prepareCandidateRedesign`가 예외 없이 통과해야 한다. 예외가 나면 버튼을 비활성화하고 메시지를 띄운다.
  - rebuild는 계산 결과가 있어야 하고, 결과의 서명이 현재와 같아야 한다. 다르면 "입력이 바뀌었습니다. 이 후보를 다시 계산하세요."
  - 적용하면 commit으로 `draft = draftFromPlan(plan, prepared.treeDraft)`, `base = plan`.

### 1.10 11월 챔미 공략 프리셋 (campaign.js)

- `<details><summary>11월 챔미 공략 프리셋</summary>`
  - "가계도를 미리 확정하지 않고 주자·각질·필수 부모 조건을 입력합니다…"
  - 주자마다 "{이름} · {대도주|선행} [가계도 조건 입력] [스킬·덱 추천]"
  - 출처 링크 3개(라벨 배열 `['인자작 공략','대도주 공략','선행 공략']`이 sources 인덱스에 하드코딩)
- [가계도 조건 입력]: `state.generalPlanner = plannerPreset(state.generalPlanner, runner, guide)`, 저장, `apply('planner')`(nav 버튼 click으로 다시 렌더).
  - `plannerPreset`: `runner`, `style`(pace가 escape면 'escape', 아니면 runner.style), `surface:'turf'`, `distance:2200`, `dirt:4`, `mile:6`, `output:'middle'`을 고정값으로 넣는다. 그리고 `requiredSkills`나 `mandatory` 배열이 **아직 없을 때만** escape 주자에게 `mandatory = groups.escape.parentSkills → inherited[].cards[0]`(예: 102001, 106802)을 넣는다.
  - 버그: generalPlanner를 한 번이라도 저장하면 `requiredSkills`가 생기므로 이 기본 계승기는 실제로 적용되지 않는다. 또 treeDraft의 #0은 generalPlanner 마운트 때 `config.runner`로 덮어쓰기 때문에 주자는 바뀐다.
- [스킬·덱 추천]: `selectCampaignRunner(state, id)`, 저장, `apply('deck')`(덱 탭으로 이동, §4.3).
- 가이드 로드에 실패하면 "공략 프리셋을 불러오지 못했습니다. 범용 가계도 생성은 그대로 사용할 수 있습니다."

### 1.11 "선택 가계도 기본 상성" 패널 (campaign.js `renderScore`)

- `state.slots` 7칸이 모두 카드일 때만 나온다.
- "기본 상성(GⅠ 보정 제외): N점" 또는 "관계 데이터 부족"과 GI 보정을 넣지 않는 이유 설명.
- details "기본 상성 7항 계산 근거": "{이름} ↔ {이름} (↔ {이름}): N | 자료 없음"
- 링크: "기본 상성 산식"(ウマ娘.tools announcements/4), "관계 데이터 출처"(gametora compatibility).
- 원래는 generalPlanner가 숨기도록 의도했다(§1.1 버그 참조).

### 1.12 "가계도는 제한 탐색 후보안입니다"의 의미

푸터 고지 "ⓘ 가계도는 제한 탐색 후보안입니다."는 자동 생성 결과가 **유한한 탐색 한도 안에서 찾은 후보**일 뿐 전역 최적해가 아니라는 뜻이다. 구체적인 한도는 다음과 같다.

- 부모·조부모 6칸: 필수 계승기 커버리지 마스크마다 빔 40개(버킷이 80개를 넘으면 40개로 자름)를 유지하는 빔 서치(`beamPerCoverage:40`).
- 정렬된 빔 상위 300개만 윗세대(증조·현조) 성립을 검증하고(`lineageLimit:300`), 성립한 3개에서 멈춘다.
- 증조·현조 후보 쌍은 위치마다 최대 40쌍(`pairLimit:40`)만 본다. 보유 우선, 그다음 육성 대상과의 쌍 상성 순이다. 윗세대 상성은 최적화하지 않는다.
- 정밀 모드는 시간 예산(15초/60초/3분) 안에서 개선한다. "현재 윗세대 검증 범위 내 최고점 확인"은 그 범위 안에서의 최적일 뿐이다.
- 결과 `scope`: `{ownedPool, parentPool, combinations, beamPerCoverage:40, lineageLimit:300}`, `evidence`: '공략 없이 로컬 기본 상성·계승기 포함·계통 보유·적성으로 계산'.

---

## 2. 알고리즘

### 2.1 등급과 별 수 공식 (engine.js)

- 등급 인덱스: `grades=['','G','F','E','D','C','B','A','S']`이므로 1=G … 7=A, 8=S.
- `requiredStars(from, to)`: `steps = max(0, to-from)`. steps가 4보다 크면 `null`(시작 보정으로 도달 불가), 0이면 0, 그 외에는 `1 + (steps-1)*3`.
  - 1단계는 1★, 2단계는 4★, 3단계는 7★, 4단계는 10★.
- `boost(stars)`: 10 이상이면 +4, 7 이상이면 +3, 4 이상이면 +2, 1 이상이면 +1, 그 외 0. 같은 종류 적인자 별의 합계로 계산한다.
- `startGrade(base, stars) = min(7, base + boost(stars))`. 시작 적성 상한은 A다.
- 각 육성의 계승원은 **그 말의 부모 2명과 조부모 4명, 합계 6명**이다(`sixSources(i) = [2i+1, 2i+2, 4i+3, 4i+4, 4i+5, 4i+6]` 중 존재하는 것). 증조 이상은 합산하지 않는다.
- `actualStart(card, factors)`: FACTORS 10종 각각에 `startGrade(apt, Σ같은종류 stars)`를 적용한다.

### 2.2 대회 조건 (race-conditions.js, lineage.js)

- `distanceType(d)`: 1600 미만은 short, 1800 이하는 mile, 2400 이하는 middle, 그 외는 long.
- `raceTypes(race) = [race.surface||'turf', distanceType(race.distance), styleMap[race.style]||'leader']`.
  - styleMap은 `'1'→runner, 'escape'→runner, '2'→leader, '3'→betweener, '4'→chaser`.
- `FACTORS = {turf:잔디, dirt:더트, short:단거리, mile:마일, middle:중거리, long:장거리, runner:도주, leader:선행, betweener:선입, chaser:추입}`.
- 카드 적성 필드 이름은 `'aptitude' + Capitalize(type)`이다(예: aptitudeTurf, aptitudeBetweener).

### 2.3 클래식 루트 시작 기준 (lineage.js)

- `CLASSIC_TARGET = {dirt:4(D), mile:6(B), middle:6(B), long:6(B)}`
- `trainingTargets(card)`
  - aptitudeDirt == aptitudeTurf이면 `{...CLASSIC, turf:7, dirt:7}`(양쪽 A).
  - 그렇지 않으면 높은 쪽이 주력이다. 주력은 7(A), 반대쪽은 4(D).
- `farmingTargets(target, output) = {...target, [output]: max(target[output]||0, 7)}`. 남길 빨간 인자 종류는 시작 A를 목표로 한다. 빨간 인자는 종료 적성 A 이상에서 추첨되므로 시작 A로 근사하는 설계다.
- `starsNeeded(card, targets) = {type: requiredStars(apt(type), target)}`
- 세대별 목표
  - #0 최종 주자: `raceTypes` 3종 모두 시작 A(7). 클래식 루트 기준은 적용하지 않는다.
  - #1~#6 부모·조부모: `farmingTargets(trainingTargets(c), 자기 적인자 종류)`. 레지스터(확정 대여) 개체는 목표가 없다.
  - #7~#30 증조·현조("씨앗/기반마"): 기본 잔디 A(aptitudeTurf ≥ 7) 필수, 그리고 자기 적인자 종류 시작 A.
- `preparationAdvice(card, factors)`: 깊이 3 이상에서 CLASSIC_TARGET 대비 needed/applied/shortage를 계산한다. **조언용**이며 탐색 필터가 아니다.

### 2.4 적인자 배분 (allocateFactors)

```
allocateFactors(need, count, fixed=[], filler='middle'):
  need의 값 중 null이 있으면 null
  result=[]
  for (type, stars) in need:
     left = stars - Σ fixed[type].stars
     while left>0: (result.length>=count → null) ; push {type,3}; left-=3
  result.length < count 인 동안 {type:filler, stars:3} 추가
  return result
```

- 생성되는 인자는 **모두 3★** 가정이다. 고정(fixed)분을 빼고 남은 필요량을 3★ 단위로 채운다.
- filler가 `null`이면 `{type:null,3}`가 "아무 유용 종류"를 뜻하는 와일드카드로 쓰인다(buildLineage가 확장).

### 2.5 상성(기본 상성) 계산 (campaign-engine.js `makeAffinity`, `affinityBreakdown`)

데이터: `affinity.json.groups[] = {id, point, members:[characterId…]}`. gametora 계승 관계(relation) 그룹이며 3037개다.

```
makeAffinity(data):
  byChar: characterId → Set(groupId)
  points: groupId → point
  return ids(characterId 배열) =>
     ids 중 하나라도 byChar에 없으면 null      // 관계 데이터 없음
     ids에 중복이 있으면 0                      // 같은 캐릭터끼리는 0
     key = sort(ids).join(',') 로 메모이즈
     value = Σ_{g ∈ byChar[ids[0]] , 모든 id가 g의 멤버} points[g]
```

- 2인 상성 aff(a,b)는 a와 b가 **함께 속한 모든 그룹**의 point 합이다. 3인 상성 aff(a,b,c)는 세 명이 모두 속한 그룹의 합이다.
- **7항 기본 상성**: 슬롯 인덱스 기준 `terms = [[0,1],[0,2],[1,2],[0,1,3],[0,1,4],[0,2,5],[0,2,6]]`.
  - `base = aff(주자,부모1) + aff(주자,부모2) + aff(부모1,부모2) + aff(주자,부모1,조부모1-1) + aff(주자,부모1,조부모1-2) + aff(주자,부모2,조부모2-1) + aff(주자,부모2,조부모2-2)`
  - 한 항이라도 null이면 `complete:false`(관계 데이터 부족)다.
- `partialAffinity(draft, cards, affinity, root=0)`: 루트 r에 대해 인덱스 `[r, 2r+1, 2r+2, 4r+3, 4r+4, 4r+5, 4r+6]`로 같은 7항을 계산한다. 빈칸이 있는 항은 `points:null`(합산 0)이고 `knownTerms`는 확정된 항 수다. root를 바꾸면 "중간 육성(예: #1 육성)의 상성"을 계산할 수 있다(상세창과 #7 이상 추천에서 사용).
- **G1 보너스**(미사용): `G1_RACES` 5개(오사카배, 타카라즈카 기념, 텐노상(가을), 재팬컵, 아리마 기념), `G1_PAIRS=[[1,2],[1,3],[1,4],[2,5],[2,6]]`. 쌍마다 공통 우승 G1 수에 3점을 곱한다. actual/planned를 입력하지 않으므로 늘 0이며, UI에서도 "GⅠ 보정 제외"로 명시한다.
- **◎ ○ △ 같은 등급 기호나 임계값은 이 앱에 없다.** 상성은 숫자 점수로만 표시한다. 재구현에서 기호가 필요하면 임계값을 외부 근거로 새로 정해야 한다. 이 코드와 데이터에는 근거가 없다.
- 데이터 통계(직접 계산): point 분포는 1점 2849개, 2점 150개, 7점 10개, 8점 28개다. 멤버 수 0인 빈 그룹이 225개 있다.
  - 7점 그룹은 catalog.relations의 거리·각질·마장 적성 그룹에 대응한다(예: 中距離グループ 7점, 先行グループ 7점, 芝グループ 7점). 8점은 2인 전용 특별 관계로 보인다.
  - 전체 125캐릭터 쌍의 2인 상성은 최소 0, 최대 45, 평균 약 17.7이다.
- 예시(직접 계산): 주자 크로노 제네시스(1133), 부모 스페셜 위크(1001)·토카이 테이오(1003), 조부모 메지로 맥퀸(1013)·세이운 스카이(1020)·사일런스 스즈카(1002)·트윈 터보(1066).
  - 항별 점수: [0,1]=20, [0,2]=26, [1,2]=25, [0,1,3]=19, [0,1,4]=16, [0,2,5]=16, [0,2,6]=15
  - base=137
- 주의: catalog 카드 캐릭터 135명 중 10명(1112, 1118, 1130, 1134, 1136, 1141, 1143, 1144, 1145, 1149)이 affinity.json에 없다. 이 캐릭터는 `affinity([c])===null`이라 자동 탐색 풀에서 **제외**되고, 수동 배치하면 해당 항이 null(미완성)이 된다.
- `catalog.json.relations`(6개 카테고리, 21개 relation)는 planner에서 **쓰지 않는다**. 상성은 전부 affinity.json으로 계산한다.

### 2.6 유전자 참고 확률 (lineage-edit.js `geneReference`, 표시 전용)

- 같은 종류 적인자 별 합계(직접 2세대 6명)가 12★ 이상이면 `{percent:100, label:'확정 (참고값)'}`, 6★ 이상이면 `{40, '40% (참고값)'}`, 그 외는 `{null, '기준 미달 · 확률 미제공'}`.
- 출처는 design.u-ma.org/guide/factors이고 한섭 미검증이다. 점수나 제약에는 쓰지 않는다.
- "적인자(인자) 확률/스코어링"으로 쓰는 것은 이것뿐이다. 엔진은 확률 모델 없이 **모든 생성 인자를 3★로 가정하는 결정론적 용량 계산**을 한다.

### 2.7 빠른 탐색: `searchPlans` (campaign-engine.js) — 빔 서치

입력: `runner{id, style}`, `guide`(worker에서는 null), `cards`(available), `owned`(card id 배열), `affinityData`, `options`.

**(a) 분기 반복**

- `searchBranch`가 없고 `rentalRecord`도 없으면 searchBranch 1(자가 계통 = 부모1 쪽)과 2(부모2 쪽)를 각각 실행한다. 결과를 합쳐 `score.base` 내림차순, slots 키 중복 제거 후 상위 3개를 돌려준다.
- `selfPairIds`가 있으면(보유 2명, 서로 다름) 순서 [a,b]와(swap 허용 시) [b,a]를 각각 `selfPairOrder`로 실행하고 `selfPairComparison`(라벨 '선택한 순서'/'역할 교환', 점수, 오류)을 함께 돌려준다.

**(b) 준비**

- `main`은 runner 카드다. `target = CLASSIC_TARGET`.
- `race`는 기본 `{turf, 2200, runner.style||'2'}`이고 `output`은 기본 `raceTypes(race)[1]`(거리)이다. output이 raceTypes 밖이면 실패한다.
- `resolveRequired`: requiredSkills(최대 6개)를 skillCatalog에서 `id` 또는 `originalId`로 찾는다. `inherited`와 cards가 있어야 하며 출시 카드만 남긴다. 결과는 `groups[{id, name, cards[], originalId, parentFixed?}]`다. 레거시 mandatory(card id)는 `'card:'+id` 그룹으로 만든다. parentRequiredSkills(최대 2개)는 groups 안에 있어야 하며 `parentFixed=true`가 된다.
- `normalizeRental(rentalRecord)`, `normalizeConstraints(treeDraft)`(§2.11).
- `fixedDesign = designLocks(mode가 auto나 exact인 제약)`. `rentalConflict`가 있으면 실패한다.
- #7 이상 고정 카드가 aptitudeTurf < 7이면 실패한다.
- `mixedFactors`: 어떤 노드라도 factorLocked면 true. 이때 부모 적인자 종류를 output 하나로 강제하지 않는다.
- **eligible(c)**: `(mixedFactors ? raceTypes : [output])` 중 하나라도 `allocateFactors(starsNeeded(c, {...trainingTargets(c), [t]:7}), 6, [], t)`가 성립해야 하고(6명의 3★로 클래식 기준과 t 종류 A를 맞출 수 있음), `affinity([c.characterId]) !== null`이어야 한다.
- **pool**: 주자와 같은 캐릭터를 뺀 eligible 카드, 그리고 확정 대여 lock 카드. id 순으로 정렬한다.
- 각 필수 그룹의 카드가 pool에 하나도 없으면 실패한다.
- `selfSlots`: 자가 계통이 2면 [2,5,6], 1이면 [1,3,4]. 자가 계통은 rental.selfBranch가 있으면 그것, 없으면 searchBranch다.
- `fixed[i]`: rental locks(#≤6), design locks(#≤6, cardId), `exactSlots`(정밀 탐색이 주입) 순으로 채운다. 서로 충돌하면 '정밀 탐색 위치와 고정 조건 충돌'.
- `stageOwned`: 대여가 조부모 위치(>2)이면 그 부모(branch)와 형제 조부모 칸도 보유여야 한다.
- `selfPairOrder`가 있으면 selfSlots[0](부모)과 조부모 칸 하나에 고정한다.
- 부모 슬롯(1,2) 추가 조건(`parentAllowed`):
  - selfSlots[0]이면 보유여야 한다.
  - fixed와 일치해야 한다.
  - `allocateFactors(starsNeeded(c, {...trainingTargets(c), [output]:7}), 4, [output3★, output3★], output)`가 성립해야 한다. 부모의 조부모 2명(트리상 #3,#4 등)이 output 3★를 주고, 나머지 4명(증조)이 부족분을 채울 수 있어야 한다는 뜻이다.
  - mixedFactors이거나 확정 대여면 이 검사를 면제한다.
- parentFixed 그룹이 있는데 `(a, b)` 부모 쌍으로 모두 커버할 수 없으면 "부모 고정 충돌…"로 실패한다.

**(c) 빔 확장**

```
beams = [{nodes:[main], mask:0, score:0, key:''}]
for step, slot in enumerate([1,2,3,4,5,6]):
  candidates = pool.filter(
     (slot == selfSlots[0] || slot ∈ stageOwned) ⇒ 보유
     fixed[slot] ⇒ 일치
     eligible 또는 확정 대여 고정
     slot∈{1,2} ⇒ 부모 용량 검사 (위)
  )
  buckets: Map(mask → items)
  for beam in beams, c in candidates:
     combinations++ ; 256회마다 _shouldStop 확인
     parent = slot<3?0 : slot<5?1 : 2 ; sibling = {2:1, 4:3, 6:5}[slot]
     c.characterId == nodes[parent].characterId 또는 == nodes[sibling].characterId → skip
     mask = beam.mask | cardMask(c)        // c가 커버하는 필수 계승기 그룹 비트
     popcount(fullMask ^ mask) > 5-step → skip   // 남은 칸으로 필수 계승기를 다 못 채움
     matchConstraints(nodes, constraints) (부분 매칭) 실패 → skip
     slot∈{4,6}: 그 부모가 자가/stageOwned이면서 보유(대여 위치 아님)인데,
                 형제 조부모 2명 중 보유(대여 위치 아님)가 없으면 skip
     slot<=2: 아직 미배치 parentFixed 그룹 수 > 2-slot → skip
     selfSlots 조부모 2칸이 다 찼는데 둘 다 미보유 → skip
     score = Σ_{완성된 term} affinity(term) (null→0)
     bucket[mask].push(item); 버킷 길이>80이면 정렬 후 40개로 자름
  beams = 버킷별 (score desc, key asc) 상위 40 의 합집합
  beams 비면 실패
```

- 다양성 확보: 필수 계승기 커버리지 마스크별로 빔을 나눠 유지한다. 최대 2^6 = 64버킷 × 40개다.
- 점수는 7항 기본 상성의 **부분합**이다. 휴리스틱 상한(bound)은 쓰지 않는다.
- 정렬 타이브레이커는 key(선택된 카드 id 열)의 사전순이며, 결과는 결정론적이다.

**(d) 윗세대 검증**

- 빔을 정렬한 뒤 상위 300개를 돈다.
  - `validatePedigree`를 통과하고 `mask==fullMask`여야 한다.
  - `matchConstraints(complete=true)`로 제약 개체가 실제 배치된 위치(`matches[instanceId]=slot`)를 구한다.
  - `designLocks(constraints, matches)`(개체를 따라가는 잠금)를 만들고 `rentalConflict`를 검사한다.
  - `buildLineage(...)`(§2.8)를 실행한다. pairLimit는 `_expandedFoundations`가 있으면 Infinity, 없으면 40이다.
  - 성공하면 `lineage.nodes[*].instanceId`를 원래 제약의 instanceId 또는 `'generated-'+index`로 매핑한다.
  - alternative 객체(§3.6.4)를 만들고, 3개가 모이면 멈춘다.
- 결과: `{alternatives, interrupted, error, scope, evidence, rentalStatus}`.

### 2.8 윗세대(증조·현조) 구성: `buildLineage` (lineage.js)

입력은 `top`(7칸 카드), cards, owned, target, race, output, affinity, rentalRecord, designLocks, preferredBranch, searchControl{pairLimit, expandFactors, shouldStop}이다.

1. `allowed = raceTypes(race)`. output이 그 안에 있어야 한다.
2. `selfBranch = rental.selfBranch || preferredBranch`. locks는 designLocks와 rental.locks를 인덱스별로 병합한다.
3. 보유 검사: 자가 부모가 보유이고, 자가 조부모(2·selfBranch+1, +2) 중 1명 이상이 보유여야 한다.
4. **대여 단계(rentalStages) 결정**: branch 1과 2 각각에 대해
   - 부모가 미보유이거나, 대여 위치가 그 부모이거나, (자가 계통이 아니고, 대여 branch도 아니고, 조부모 보유자가 없음)이면 → `addRental(branch)`. 부모를 빌리는 경우다.
   - 그 외에는 조부모 중 "보유이면서 대여 위치가 아닌" 사람이 1명 이상 있어야 하고, 미보유이거나 대여 위치인 조부모는 각각 `addRental(gp)`.
   - `addRental(position) = {position, trainingIndex: floor((position-1)/2), stage, status}`. stage 문구는 position<3이면 '최종 주자 육성에서 부모 대여', <7이면 '이전 부모 육성 단계에서 조부모 개체 대여', 그 외는 '#k 육성에서 기반 인자 대여'. status는 등록 위치면 rental.status, 아니면 '탐색 목표 · 미확보'.
   - trainingIndex가 중복되면(한 육성에서 2명 대여) 실패한다.
5. `topRed`: #1~#6 적인자는 output 3★이고, lock factor가 있으면 그 값으로 바꾼다. 모두 allowed 안이어야 한다.
6. `actualStart(main, topRed)`로 allowed 3종이 모두 A여야 한다(주자 시작 A 보장).
7. 부모 p ∈ {1,2}마다
   - `gpIndices=[2p+1, 2p+2]`, `farIndices` = 증조 4칸(예: p=1이면 7,8,9,10).
   - `free = allocateFactors(부모 need, 4 - 잠긴 증조 수, [조부모 2명의 factor, 잠긴 증조 factor], filler=null)`. 부모 need는 `farmingTargets(trainingTargets, 자기 적인자)`이고, 등록 개체면 `{}`다.
   - useful 종류 = output과, 조부모 need>0인 종류.
   - null 슬롯을 useful 종류로 확장하고, 모든 순열을 만든 뒤 잠긴 위치에 lock factor를 끼운다. 종류열 기준으로 중복을 제거한 것이 `variants`다.
   - variant마다 조부모 g ∈ {0,1}에 대해:
     - `two` = 그 조부모의 부모(증조) 2명에게 배정된 인자. `ggpIndices`와 `finalIndices`(현조 4칸)를 정한다.
     - `foundationPairs(types, child=gp, ggpIndices, …, inRental, canCorrect=true)`로 증조 후보 쌍을 차례로 시도한다.
       - 위치별 후보: lock 카드, 또는 aptitudeTurf ≥ 7이고 child와 다른 캐릭터이면서 (등록 개체이거나, canCorrect일 때는 `requiredStars(apt(type),7) ≤ 6`, 아닐 때는 `apt(type) ≥ 7`)인 카드.
       - 정렬: 보유 먼저, child와의 2인 상성 내림차순, id 순.
       - 두 후보는 캐릭터가 달라야 하고, 대여 계통이 아니면 둘 중 1명 이상 보유여야 한다. 최대 pairLimit쌍까지 yield하며 결과는 캐시한다.
     - `needsGGP[k] = {two[k].type: requiredStars(apt(ggp_k, type), 7)}`. 증조 자신이 자기 적인자 A를 맞추는 데 필요한 별이다.
     - `needsFarther`(현조가 필요한지): 조부모 need가 `two`만으로 충족되지 않거나, 증조 need가 0보다 크거나, 현조 칸에 lock이 있으면 true.
     - 현조 인자 배분:
       - 증조별 현조 2칸에 `allocateFactors(needsGGP[k], 2-known, known, null)`(baseFar)를 적용한다.
       - 남은 null 칸에 `allocateFactors(gpNeed, nullCount, [two, fixedFar], output)`(freeFar)를 적용한다.
       - 순열로 배치하고, `expandFactors`가 false가 아니면 `foundationFactorAssignments`(§2.9)로 추가 배치를 생성한다.
     - 배치마다 현조 쌍을 `foundationPairs(..., canCorrect=false)`의 **첫 쌍**으로 고른다. 현조는 기본 적성만으로 A여야 한다(바깥 경계이므로 보이지 않는 조상을 가정하지 않음). 미보유이면서 대여 계통이 아니면 `farLoans`에 넣는다.
     - 성공하면 증조와 현조 노드를 추가한다: `{index, depth:3|4, cardId, characterId, factor, phase:'seed', skills}`.
   - 두 조부모 모두 성공하면 변형을 채택하고 pendingLoans를 addRental한다. 실패하면 다음 variant로 넘어간다.
8. acquisition 문구를 정한다: 대여 계통은 '{stage} · {status}', 깊이 3 이상은 '보유 기반마 · 직접 육성 목표', 그 외는 '보유 의상 · 직접 육성 목표'.
9. `validateTrainingOwnership(nodes, owned, rentalStages, {allowUnownedRunner:true})`(§2.10).
10. `checks`: 노드마다 sources, start, targets, passed, boundary, phase('registered'|'seed'|'classic'|'final'), method를 계산한다. 하나라도 실패하면 '세대별 적성 검증 실패'.
11. 반환값: `{version:3, nodes, checks, red, output, allowed, target, race, selfBranch, rentalStages, ownership, rentalSide, rentalRecord:boolean, rentalLocks, registeredIndices, rentalStage, boundary:'…긴 설명…'}`.

### 2.9 `foundationFactorAssignments` (foundation-factors.js)

현조 4칸 인자 배치를 백트래킹으로 열거하는 generator다.

- 요구사항 3개:
  - 조부모 전체 need: 위치 [0..3]과 고정 소스 `two`(증조 인자)
  - 증조 1 need: 위치 [0,1]
  - 증조 2 need: 위치 [2,3]
- 도메인: 잠긴 칸은 그 factor, 아니면 `useful`(child need>0 종류, global need>0 종류, output, 'turf')을 `allowedTypes(i)`(lock 카드가 A인 종류)로 거른 것이다. 별은 모두 3★.
- `possible()`로 가지치기한다. 미배정 칸은 그 종류의 최대 별을 낙관적으로 더해서 요구를 충족할 수 있는지 본다. `shouldStop`이면 중단한다.
- 참고: 요구 객체에 null 값이 하나라도 있으면 즉시 return한다.

### 2.10 보유와 대여 모델 (validateTrainingOwnership, normalizeRental)

규칙: **각 육성(트리 노드 하나를 키우는 행위)은 "자체 인자 1명 이상 + 대여 최대 1명"의 부모 2명으로 해야 하고, 미보유 의상은 직접 육성할 수 없다.**

`validateTrainingOwnership(nodes, owned, rentals, {allowUnownedRunner})`

- 각 rental은 실제 노드여야 하고, position ≥ 1, `trainingIndex == floor((pos-1)/2)`이며, trainingIndex가 서로 겹치지 않아야 한다. 어기면 '같은 육성 단계에서 대여는 최대 1명이며…'.
- 대여된 노드의 조상 쪽(대여 개체의 계승원)은 검사하지 않는다(`borrowed`: 자기나 상위 경로에 대여 위치가 있음).
- 그 외 노드는 보유여야 한다(#0은 allowUnownedRunner면 예외). 어기면 '#i 육성 대상 의상이 미보유입니다…'.
- 부모가 없으면 경계(boundary)로 보고 '초기 인자 이력 미등록 · 보유 의상만 확인'.
- 부모가 2명이 아니거나, 자체 부모가 1명 미만이거나, 대여가 1명을 넘으면 '#i 육성은 자체 인자 1명 이상과 대여 최대 1명으로…'.
- stage status는 '자체 1명 + 대여 1명 · 대여 이력 확인 필요' 또는 '자체 2명 · 인자 준비 필요'.
- 반환값 `{passed, error?, stages[{index, own[], rental[], boundary, status}]}`.

`normalizeRental(record, cards)`

- position은 1~6. `ids = record.cards || [parentId, ...grandparentIds]`(레거시 호환).
- `indices = [p, 2p+1, 2p+2, (2p+1)*2+1, (2p+1)*2+2, (2p+2)*2+1, (2p+2)*2+2]`
- 칸마다 카드와 factor 유효성을 검사하고 `locks[idx] = {cardId, factor:{type, stars}, skills[]}`를 만든다.
- 레코드 안에서 같은 캐릭터가 자식-부모나 부모-부모로 겹치면 예외다.
- `branch` = p ≤ 2면 p, p ≤ 4면 1, 그 외 2.
- `selfBranch` = p > 2면 branch(조부모를 빌리면 그 계통의 부모는 직접 육성), p ≤ 2면 반대 계통.
- `confirmed` = record.confirmed && ids 7개가 다 있음 && locks 7개.
- 반환값 `{position, branch, selfBranch, locks, confirmed, stage, status:'완성 이력 고정'|'등록 계획 · 상세 미확인'}`.

### 2.11 위치 제약 (lineage-constraints.js)

- 모드: `auto`, `exact`(그 칸 고정), `branch`(같은 계통 3칸 [1,3,4] 또는 [2,5,6] 안에서 이동 가능), `include`(부모·조부모 6칸 어디든).
- `factorLocked`는 별도 플래그이며 factor 유지를 뜻한다.
- `normalizeConstraints(draft, cards)`의 검증:
  - 31칸 이하, 인덱스 0~30, 중복 없음
  - instanceId 고유, 모드 유효
  - cardId가 존재
  - auto가 아니면 cardId 필수
  - branch와 include는 #1~#6에서만
  - factorLocked면 factor 유효
- `constraintDomains(n)`: include는 [1..6], branch는 계통 3칸, 그 외는 [n.index].
- `matchConstraints(nodes, constraints, complete)`
  - 대상은 #1~#6의 auto가 아닌 제약이다. 각 제약의 후보 칸은 도메인 중 그 칸의 카드 id가 제약 cardId와 같은 칸이다. complete가 아니면 아직 빈 칸도 후보로 넣는다.
  - 후보가 적은 순으로 정렬해 백트래킹하고, 서로 다른 칸에 매칭한다(같은 의상이라도 개체를 구분).
  - 반환값은 `{instanceId: slot}` 또는 null.
- `designLocks(constraints, matches)`
  - 제약마다 매칭된 칸(없으면 원래 칸)에 `{cardId?(auto 아니면), factor?(factorLocked면)}`를 둔다.
  - 같은 칸에서 값이 충돌하면 예외 '#i 개체/적인자 잠금 충돌'.
  - 자동 칸의 factor 잠금은 위치에 남고, 고정 개체의 factor 잠금은 개체를 따라간다.
- `rentalConflict(locks, rental)`: 잠금의 card나 factor가 등록 대여 lock과 다르면 오류 문자열을 돌려준다.

### 2.12 수동 편집 평가: `inspectDraft` (tree-workspace.js)

트리 워크스페이스의 모든 렌더, 추천, 저장 때 실행된다. 반환값은 lineage plan 형태(`manualEdited:true`)다.

- nodes: cardId가 있고 카탈로그에 존재하는 draft 노드에 depth와 characterId를 붙인 것.
- 노드마다:
  - targets: #0은 race 3종 A, 깊이 3 이상은 {자기 factor 종류: A}, 그 외는 `farmingTargets(trainingTargets(c), factor.type)`.
  - metrics[i][type] = `{native, start, target, needed, applied, shortage, contributors}`. applied는 직접 2세대 중 같은 종류 별의 합이고, needed는 target이 있을 때만 계산한다.
  - 경고:
    - target이 있는데 needed가 null이면 '{종류} 시작 보정 불가', 부족분이 있으면 '{종류} n★ 부족'
    - 깊이 3 이상인데 aptitudeTurf < 7이면 '기반마 기본 잔디 A 미달'
    - #1~#6의 factor가 raceTypes 밖이면 '부모·조부모는 대회 거리/각질/마장 적인자만 허용'
    - 자기와 직계 부모, 또는 부모끼리 같은 캐릭터면 '자신·직계 부모 또는 부모끼리 같은 캐릭터 충돌'
- 대여 추론(buildLineage와 **별개의 로직**): 인덱스 순으로 보면서, #0과 대여 하위는 건너뛴다. 다음 중 하나면 대여로 표시한다.
  - 미보유
  - base.rentalStages에 같은 위치와 같은 카드로 등록돼 있음
  - `ownParentRental`: 부모 #1 또는 #2의 조부모 2명이 모두 미보유이고, 반대 부모는 보유이며, 반대 조부모 1명 이상이 보유인 경우. 이 부모는 직접 육성이 불가하므로 대여로 본다.
- 추가 경고: '직접 육성 의상 미보유', '한 육성에서 부모 두 명을 모두 대여할 수 없습니다.', '등록 대여 원본과 다름 · 자동 설계 시 충돌'(base.rentalLocks와 다를 때).
- 필수 계승기 미배치 경고는 #0 노드에 '필수 계승기 X 미배치' 또는 '필수 부모 X 미배치'로 붙인다.
- check.status
  - 보정 불가이거나 '★ 부족'이 아닌 경고가 있으면 '현재 배치 불가'
  - 경고가 있거나 preparation 부족이면 '추가 준비 필요'
  - 계승원 6명 미만이면 '미완성 · 계승원 미입력'
  - 그 외 '조건 충족 · 계획상'
- 반환값은 `{...base, version:3, manualEdited:true, nodes, checks, metrics, preparation, warnings, race, red, rentalStages, ownership, boundary}`.

### 2.13 한 칸 추천: `recommendSlot` (slot-recommendations.js)

후보 카드마다(사용 가능한 카드 전체, 보통 수백 개) 다음을 계산한다.

1. draft를 복제하고 그 칸에 후보를 넣는다.
2. `inspectDraft`를 실행한다. reasons = **트리 전체 노드의 경고**를 "#i 메시지"로 만든 것.
3. #0~#6 카드로 `matchConstraints(complete=7칸이 다 찼을 때)`. 실패하면 '다른 개체의 위치/포함 조건 충돌'.
4. 필수 계승기: 허용 위치(부모 고정이면 [1,2], 아니면 1~6)가 모두 찼는데 그 스킬 의상이 없으면 '필수 계승기|필수 부모 X 누락'.
5. 그 칸이 auto가 아니고 다른 카드면 '이 칸의 기존 캐릭터 고정과 충돌 · 고정 해제 필요'.
6. `score = partialAffinity(root 0)`. index > 6이면 `localScore = partialAffinity(root=floor((i-1)/2))`.
7. `correctionImpossible` 여부를 정한다.
8. 반환 항목 `{cardId, correctionImpossible, localRoot, localScore, scoreRoot, score, delta, complete, valid: reasons 없음, reasons, knownOnly}`. 정렬은 score.base 내림차순, cardId 순.

문제점: reasons가 트리 전체 경고를 포함하므로, 다른 칸에 이미 경고가 있으면 **모든 후보가 invalid**로 분류된다.

### 2.14 후보 재설계 준비: `prepareCandidateRedesign` (candidate-redesign.js)

1. draft를 복제한다. 대상 칸이 auto가 아니면서 다른 카드면 예외('이 칸의 기존 캐릭터 고정과 충돌합니다…').
2. rentalRecord = settings.rentalRecord. 없고 `base.rentalLocks`가 있으면 가장 작은 lock 위치를 p로 잡아 7칸 레코드를 재구성한다. confirmed는 모든 칸이 registeredIndices에 있을 때만 true다.
3. 각 lock 칸을 `{cardId, factor, mode:'exact', factorLocked:true}`로 강제한다. 기존 base 원본과 다르거나 기존 잠금과 충돌하면 예외다.
4. 대상 칸에 `cardId`와 `mode='exact'`를 넣는다(#0이면 auto).
5. 반환값 `{treeDraft, rentalRecord, runnerId: #0 cardId}`.

원칙: 후보 선택은 exact 잠금을 하나 더할 뿐이고, 다른 잠금이나 대여 원본을 완화하지 않는다.

### 2.15 정밀 탐색 `preciseSearch` (파일 누락, 사용처로 추론)

- 시그니처는 `searchPlans`와 같다: `(runner, guide, cards, owned, affinityData, options)`. options에 `onProgress(out)`, `budgetMs`가 추가된다.
- `searchPlans`가 노출하는 내부 훅을 보면 preciseSearch가 searchPlans를 서브루틴으로 부르는 것으로 보인다.
  - `exactSlots`: 부분 배치를 고정한 채 평가(분기)
  - `_shouldStop`: 시간 예산과 중단
  - `_affinity`: 메모이즈된 affinity 공유
  - `_expandedFoundations`: pairLimit=∞와 expandFactors=true로 윗세대를 더 넓게 검증
  - `searchBranch`
- 반환과 진행 객체(UI가 읽는 필드):
  - `searchMode:'precise'`, `phase:'initial'|…`, `progress:true`(중간, worker가 덧붙임)
  - `alternatives`, `error`, `diagnostics:[{message, count}]`
  - `scope:{firstResultMs, elapsedMs, completed, initialScore, expanded, validated, scorePruned, constraintPruned, optimalWithinScope, description}`
- 동작 추정:
  1. 빠른 결과로 `searchPlans`를 실행하고 `phase:'initial'`로 onProgress.
  2. 부분 배치를 확장하면서 **점수 상한으로 가지치기**(scorePruned)와 **조건 가지치기**(constraintPruned)를 하는 branch & bound. 각 완성 후보에 대해 윗세대 검증(validated)을 하고, 더 좋은 해가 나오면 onProgress.
  3. 예산을 다 쓰면 `completed:false`, 탐색을 끝내면 `completed:true`이고 `optimalWithinScope`를 정한다.
- 재설계 배치에서는 후보당 약 1.5초 예산이다(UI 문구 기준).
- **재구현할 때는 이 부분을 새로 설계해야 한다.** 권장안: 7항 점수는 칸별 기여로 분해할 수 있으므로, 남은 칸의 최대 가능 기여(쌍·삼중 상성의 사전 계산 최대값)를 상한으로 하는 DFS/BnB를 쓰고, 윗세대 검증은 지연 평가한다.

### 2.16 Worker 프로토콜

**planner-worker.js** (모듈 워커, 요청 1회에 응답 여러 번)

- in:
  ```js
  {searchMode:'precise'|'fast', budgetMs, treeDraft, selfPairIds, selfPairSwap,
   runner:{id, style}, cards /*available card 객체 전체*/, owned /*card id[]*/,
   affinity /*affinity.json 전체*/, requiredSkills, parentRequiredSkills,
   skillCatalog /*inherited-skills.skills*/, rentalRecord, target: CLASSIC_TARGET,
   race:{surface, distance, style}, output}
  ```
  `mandatory`는 general-planner가 보내지 않는다(undefined).
- out:
  - 진행: `{...out, progress:true}`(onProgress, precise 전용)
  - 최종: `out`(searchPlans 또는 preciseSearch 반환값, progress 없음)
  - 예외: `{error: e.message, alternatives: []}`
- 메인은 progress가 없는 메시지를 받으면 worker를 terminate한다. 취소도 terminate다(협력적 중단 메시지는 없음).

**candidate-batch-worker.js**

- in:
  ```js
  {ids /*후보 cardId[]*/, index, draft, base, settings, allCards /*catalog.cards 전체*/,
   cards /*available*/, owned, affinity, budgetMs /*Infinity 가능*/, race, output,
   requiredSkills, parentRequiredSkills, skillCatalog}
  ```
- 내부: `runCandidateBatch(ids, {budgetMs, prepare: id→prepareCandidateRedesign(...), evaluate: (prepared, limits)→preciseSearch({id: prepared.runnerId, style: race.style}, null, cards, owned, affinity, {...limits, treeDraft: prepared.treeDraft, rentalRecord: prepared.rentalRecord, race, output, requiredSkills, parentRequiredSkills, skillCatalog}), emit: postMessage})`
- out:
  - `{kind:'candidate-start', id}`
  - `{kind:'candidate-result', id, out, prepared, finished:boolean}`(같은 id로 여러 번 올 수 있음, 잠정 결과에서 최종 결과로)
  - 최종: runCandidateBatch 반환값. `{complete:boolean, …}`이며 kind는 'batch-error'가 아니다.
  - 예외: `{kind:'batch-error', error}`

### 2.17 트리 상태 모델과 편집 연산

**인덱스 체계**: 이진 힙 0..30이다. 자식(=부모 말) 인덱스는 `2i+1`, `2i+2`이고, 깊이는 `floor(log2(i+1))`이다.

| 인덱스 | 깊이 | 이름 |
|---|---|---|
| 0 | 0 | 최종 주자 |
| 1, 2 | 1 | 부모 |
| 3~6 | 2 | 조부모 (1-1=3, 1-2=4, 2-1=5, 2-2=6) |
| 7~14 | 3 | 증조부 ("시작 보정"/기반마) |
| 15~30 | 4 | 현조부 ("기반 육성"/씨앗) |

- 계통(branch): 1 = {1,3,4}, 2 = {2,5,6}.
- `branchIndices(root)`: root의 하위 서브트리 인덱스 목록(≤30).

**draft 노드**:

```js
{index, instanceId, cardId:''|id, mode:'auto'|'exact'|'branch'|'include',
 factor:{type, stars}|null /*#0만 null*/, factorLocked:boolean, note?, badge?}
```

- `fill()`이 31칸을 항상 채운다. 빈 칸의 factor는 `{type: raceTypes(race)[1], stars:3}`이다.
- instanceId 규칙: `'slot-'+i`(초기), `'individual-'+i+'-'+timestamp`(수동 선택), `'copy-'+token+'-'+i`(복사), `'empty-'+i`(이동 시 빈칸), `'generated-'+i`(자동 생성).

**base**: 마지막으로 적용된 자동 생성 plan(또는 저장된 lineagePlan)이다. `rentalLocks`, `rentalStages`, `registeredIndices` 같은 "대여 원본"을 들고 있다.

**draftFromPlan(plan, previous)**: plan 노드마다 previous에서 같은 instanceId(또는 같은 index이면서 auto)를 찾아, 모드·잠금·메모를 보존하고 cardId와 factor는 plan 값으로 덮는다.

**undo/redo** (mountTreeWorkspace 내부)

- `history[]`, `future[]`에 스냅샷 `structuredClone({draft, base, race: getRace(), settings: getSettings()})`을 쌓는다. 세션 메모리에만 있고 영속하지 않는다. 크기 제한도 없다.
- `commit(action)`: history에 push하고 future를 비운 뒤 action → fill → errors 초기화 → publish(`onRunner`, `onChange` 저장) → render.
- undo/redo는 `restoreSnapshot`이다. race와 settings도 복원하는데 `onRace`/`onSettings` 콜백으로 상단 입력(마장·거리·각질, 대여 UI, 필수 계승기, output)을 되돌린다.
- `original`: 마운트 시점 스냅샷. "처음 입력으로 복귀"도 commit이라 undo할 수 있다.
- 탭을 다시 렌더할 때마다 워크스페이스가 새로 마운트되므로 히스토리가 사라진다.

**moveTreeCard(draft, s, d, {base})** (한 칸 이동·교환, 조상은 이동하지 않음)

- s와 d는 1~30이어야 한다. #0은 이동할 수 없다.
- 둘 중 하나라도 대여 위치(base.rentalLocks 키, 또는 rentalStages 위치의 하위)이면 '#p 등록 대여 계통은 이동할 수 없습니다…'.
- 개체별 규칙:
  - exact면 '정확 위치 고정을 먼저 해제하세요.'
  - branch면 대상이 같은 계통 3칸이어야 한다.
  - include면 대상이 6 이하여야 한다.
- 결과: source 개체(모드, 잠금, 메모 포함)를 d로 옮기고, 원래 d의 개체(또는 빈 노드 `{factor: middle 3★}`)를 s로 옮긴다.

**copyBranch(draft, src, dst, {single})**

- 대상 서브트리의 각 인덱스를 상대 경로로 원본에 매핑해서 복사한다. 원본이 없으면 빈 노드다.
- #0으로 복사하면 factor는 null, 모드는 auto다. #7 이상으로 복사하면 branch와 include는 exact로 바뀐다.

**swapBranches(a, b)**: 서로 포함 관계면 예외다. 그 외에는 a를 b로, b를 a로 복사해서 교환한다.

### 2.18 그림 출력 (lineage-view.js)

- `lineageSVG(plan, label, catalog, full, annotations)`
  - 깊이 2 또는 4. 카드 크기 245×160, 열 간격 275, 행 높이 184.
  - 열 제목: '최종 주자', '부모 · 대회용', '조부모 · 대회용', '증조부 · 시작 보정', '현조부 · 기반 육성'.
  - 카드 내용: 이미지(51×60), 이름(17자 넘으면 자름), "종류 n★ 목표", "시작 잔디 · 더트 · 마/중/장", "필요: …", 상태, 배지와 메모(선택).
  - 테두리 색: 실패면 빨강(#bf3030), 깊이 3 미만이면 초록, 그 외는 금색.
  - `<title>` 툴팁을 붙인다.
- `lineageDisplayIndex(plan, n)`: **표시용 재배치**. 자가 계통을 위쪽에 두고, 자가 계통 안에서도 보유 조부모를 위쪽에 둔다. 비트 경로를 뒤집는 방식이며 논리 인덱스는 그대로다.
- `downloadLineage`
  - 사용된 카드 이미지를 fetch해서 dataURL로 인라인한다.
  - PNG는 Image → canvas → toBlob으로 만든다.
  - 파일명은 `인자작-(전체|조부모까지)-가계도.(svg|png)`.

---

## 3. 데이터 모델

### 3.1 data/affinity.json (138KB)

```json
{
  "source": "https://gametora.com/ko/umamusume/compatibility",
  "checkedAt": "2026-10-26",
  "server": "ko",
  "groups": [
    {"id": 101, "point": 2, "members": [1024, 1044, 1051, 1054, 1067, 1068, 1089, 1088, 1091, 1131, 1132, 1133]},
    ...
  ],
  "validation": {"relationRows": 3037, "membershipRows": 6883, "orphanMemberships": 0, "nonemptyGroups": 2812, "characters": 125}
}
```

- members는 characterId(숫자)이고 card id가 아니다. id 범위는 101 ~ 10580이다.

### 3.2 data/catalog.json 중 planner가 쓰는 부분

- `cards[]`(271개):
  ```json
  {"id": "110802", "characterId": 1108, "rank": 3, "title": "[Claret Nosferatu]",
   "aptitudeTurf": 7, "aptitudeDirt": 1, "aptitudeShort": 1, "aptitudeMile": 7,
   "aptitudeMiddle": 7, "aptitudeLong": 5, "aptitudeRunner": 1, "aptitudeLeader": 5,
   "aptitudeBetweener": 7, "aptitudeChaser": 7, "character": {...}, ...}
  ```
  - planner는 `id`(문자열), `characterId`, `aptitude*` 10개만 쓴다.
  - app.js가 `c.ko = ko.cards[id]`(`{name, title, release}`)를 붙인다. 라벨은 `"{ko.name} {ko.title}"`이다(예: "스페셜 위크 [스페셜 드리머]").
  - 출시 필터: `ko.release <= 오늘(Asia/Seoul)`.
- `relations[]`(6개 카테고리: 距離適性, 脚質適正, コース適性, 学年, 寮, 元性別; successionRelations 21개)는 **planner에서 미사용**이다.
- 이미지: `assets/cards/{id}.png`, `assets/supports/{id}.png`.

### 3.3 data/inherited-skills.json (75KB)

```json
{
  "source": "https://gametora.com/ko/umamusume/skills",
  "skills": [
    {"id": "910031", "originalId": "110031", "name": "절대는, 나야", "cards": ["100302"],
     "inherited": true, "description": "최종 코너 이후에 …"}
  ]
}
```

- 294행이고 고유 id는 272개다. 같은 계승 스킬 id가 originalId만 다르게 두 번 나오는 경우가 있다(예: `900071`이 originalId `10071`과 `100071`로 두 번). picker는 id로 병합하고, 엔진은 `id || originalId`로 찾는다.
- 모든 행이 `inherited:true`이고 cards는 1개다.

### 3.4 data/cm39-guide.json (12KB)

```json
{
  "checkedAt": "2026-10-26",
  "event": "cm39",
  "sources": ["…no=6084768", "…no=6084769", "…no=6084770"],
  "scenario": {"id": "island", "name": "무인도에 어서 오세요", "status": "…", "source": "https://kakaogames.oqupie.com/…/92367"},
  "inherited": [{"name": "앵글링×스키밍", "id": "900201", "status": "matched", "cards": ["102001"]},
                {"name": "반짝이는 별의 보드빌", "id": null, "status": "unresolved", "cards": []}, "… 11개"],
  "groups": {
    "escape": {"source": "…6084769",
               "required": [{"name": "위험 회피", "id": "201262", "status": "matched"}, "… 4개"],
               "recommended": ["… 16개"], "conditional": ["… 2개"],
               "parentSkills": ["앵글링×스키밍", "훌륭한 진수성찬!"], "note": "…"},
    "leader": {"required": ["우마무스메 애호가 1개"], "recommended": ["… 16개"], "conditional": ["단서"],
               "parentSkills": ["훌륭한 진수성찬!", "Joy to the World"], "note": "…"}
  },
  "factorSupports": ["30214", "30224", "… 11개"],
  "runners": [
    {"id": "100202", "name": "수영복 사일런스 스즈카", "style": "1", "pace": "escape",
     "condition": "…", "conditionSource": "…",
     "mainDeckPresets": [{"id": "guide", "label": "공략 기반 기본 편성",
                          "cards": ["30242", "30215", "30173", "30256", "30227", "30257"],
                          "source": "…", "note": "…"}]},
    {"id": "106601", "name": "트윈 터보", "...": "..."},
    {"id": "113301", "name": "크로노 제네시스", "style": "2", "pace": "leader",
     "mainDeckPresets": ["guide", "fine(사용자 선호 비교안 · 근성 파인)"]}
  ]
}
```

`getCampaign()`은 runners, sources, inherited, factorSupports가 배열인지, scenario가 있는지, `groups.escape`와 `groups.leader`에 required, recommended, conditional, parentSkills 배열이 모두 있는지 검사한다. 실패하면 null을 돌려준다.

### 3.5 data/lineage-feature-audit.json (8KB)

```json
{
  "checkedAt": "2026-10-28",
  "scope": "공개 가이드와 페이지에서 확인한 기능 목록…",
  "sources": {"editor": "https://design.u-ma.org/guide/blueprint", "factors": "…", "save": "…",
              "probability": "…/hamster", "events": "…", "ranking": "…"},
  "features": [{"kind": "reference|addition|excluded|unverified", "feature": "7칸 배치·이름/의상 검색",
                "status": "완료|미구현|로컬 파일 대안|…", "location": "…", "verification": "…", "sourceKey": "editor"}]
}
```

25개 항목이 있다. 미구현으로 명시된 항목: 온천 시나리오 청인자·보너스, 스킬 인자화 확률·재추첨·평균 주회, 챔미/LoH 출전 기록. "편집 가능한 공유 URL"은 JSON 백업으로 대체했고, 온라인 순위는 범위 밖이다. → 재구현 로드맵 참고 자료로 쓸 수 있다.

### 3.6 영속화 (localStorage 아님, IndexedDB)

- planner와 guides는 **localStorage를 쓰지 않는다**.
- 저장소: IndexedDB DB `uma-factor-local` v1, objectStore `state`(out-of-line key). planner 상태는 모두 key `'profile'` 객체 하나 안에 있다. `save()`가 매번 profile 전체를 put한다.

#### 3.6.1 profile 중 관련 필드

```js
{
  version: 1,
  ownedCards: ['100101', ...],          // 보유 의상 (planner의 owned)
  ownedSupports: [...],
  slots: ['',..7],                      // 레거시 7칸 (트리 저장 시 동기화)
  mandatory: [],                        // 레거시 필수 계승기 card id
  redFactors: [{type:'other'|FACTORS키, stars:1..3} ×6],
  lineageRulesVersion: 3,               // 3이 아니면 앱 시작 시 lineagePlan=null로 초기화
  lineagePlan: <LineagePlan v3>|null,   // "현재 가계도 저장" 결과 + target
  plannerTarget: {dirt, mile}?,         // 레거시 (복원 검증만)
  affinityRecord: {signature, actual:{slot:[raceId]}, planned:{…}}?, // 레거시 G1 기록 (복원 검증만)
  generalPlanner: <GeneralPlannerConfig>,
  rentalRecords: [{id:'rental-<ts>', name, record:<RentalRecord>}],
  campaignProfiles: {runnerId: <RecommendationProfile>},
  recommendations: <RecommendationProfile>,  // 덱/스킬 탭 공용, selectCampaignRunner가 씀
  campaignRevision?: ...
}
```

#### 3.6.2 GeneralPlannerConfig (`state.generalPlanner`)

```js
{
  runner:'113301', style:'1'|'escape'|'2'|'3'|'4', surface:'turf'|'dirt', distance:2200,
  dirt:4, mile:6, middle:6, long:6,     // CLASSIC_TARGET이 늘 덮어씀
  output:'middle',                      // 부모·조부모 적인자 종류
  mandatory:[],                         // 레거시, read() 때 비움
  requiredSkills:['910681', ...],       // ≤6, inherited-skills id
  parentRequiredSkills:['910681'],      // ≤2, requiredSkills의 부분집합
  selfPairIds:['',''], selfPairSwap:true,  // 숨김 UI, 마운트 시 draft로 이관
  rentalRecord: <RentalRecord>|null,
  rentalRecordId:'rental-1730000000000'|undefined,
  treeDraft: [<DraftNode> ×31],
  treeBase: <LineagePlan>|null,         // 워크스페이스 base(대여 원본 포함)
  treeLibrary: {slots:[{name, state:{draft, base, race, settings}, created}],
                stock:[{name, root, draft, created}]}
}
```

#### 3.6.3 RentalRecord

```js
{
  position: 1..6,
  confirmed: boolean,
  cards: [cardId×7],                     // [본체, 본체부모1, 본체부모2, 본체조부모1-1, 1-2, 2-1, 2-2]
  factors: [{type, stars}×7],
  skills: [[스킬명…]×7]
}
// 레거시 호환: {parentId, grandparentIds[]}
```

#### 3.6.4 LineagePlan v3 (buildLineage, inspectDraft 결과)

```js
{
  version:3,
  nodes:[{index, depth, cardId, characterId, factor:{type, stars}|null, skills:[],
          acquisition:'…', phase?:'seed', instanceId?, mode?, factorLocked?, note?, badge?}],
  checks:[{index, sources:[…], start:{turf:7,…}, targets:{…}, passed, boundary, phase, method, status?, missingSources?}],
  red:[factor×6], output, allowed:[surface, distance, style], target:CLASSIC_TARGET,
  race:{surface, distance, style}, selfBranch:1|2,
  rentalStages:[{position, trainingIndex, stage, status}],
  ownership:{passed, error?, stages[]}, rentalSide, rentalRecord:boolean,
  rentalLocks:{idx:{cardId, factor, skills}}, registeredIndices:[…], rentalStage,
  boundary:'설명문',
  // 수동 편집 결과일 때:
  manualEdited:true, metrics, preparation, warnings,
  // 탐색 결과일 때:
  constraintPlacements:{instanceId:slot}, treeConstraints:[…],
  // lineage-edit 계열:
  originalRegisteredIndices, recordEdits, editWarnings, feasible
}
```

`restoreLineage(saved, cards, owned)`가 백업을 복원할 때 다시 검증한다.

- version 3, 노드 수 7~31(manualEdited면 0 이상), target.dirt와 mile이 1~7, race 필드가 유효해야 한다.
- 노드 인덱스와 factor가 유효해야 하고, manualEdited가 아니면 기반마 잔디 A, 대회 적인자, 핵심 7칸 존재, 부모 존재, 캐릭터 중복 금지, 시작 조건 충족, 보유 검증도 통과해야 한다.
- 실패하면 throw하고, 백업 복원 전체가 "지원하지 않거나 손상된 백업 파일입니다."로 실패한다.

#### 3.6.5 alternative (searchPlans 결과 후보 1개)

```js
{slots:[cardId×7], needs:[starsNeeded×7], red, mandatory:[], requiredSkills, parentRequiredSkills,
 skillPlacements:[{id, name, cards, slot, delivery:'직계 부모: …'|'조부모: …'}],
 rental:[cardId…], rentalRequests:[{position, trainingIndex, stage, status, parent, grandparents[], factors[]}],
 rentalRequest, score: affinityBreakdown(...), lineage: <LineagePlan>, feasibility:[…7], target,
 ownershipWarning, selfPairOrder?}
```

#### 3.6.6 백업과 복원 (app.js)

- 통합 프로필(`kind:'inja-workshop-profile'`): IndexedDB 전체 레코드를 타입 태그로 pack한다(profile-backup.js).
- 레거시 JSON(version 1) 복원 시 planner 관련 검증:
  - `generalPlanner.treeDraft`는 normalizeConstraints를 통과해야 한다.
  - selfPairIds는 2개여야 하고, parentRequiredSkills는 2개 이하이면서 requiredSkills의 부분집합이어야 한다.
  - runner와 mandatory가 유효하고, style은 ['1','2','3','4','escape'], surface는 ['turf','dirt'], dirt와 mile은 1~7 정수여야 한다.
  - rentalRecords 형식, campaignProfiles 형식, `recommendations.event ∈ ['cm39','loh12']`도 검사한다.

---

## 4. 공략 모음 탭 (guides.js)

### 4.1 데이터 소스

- `data/cm39-guide.json` 하나다(`getCampaign()`, 모듈 전역 캐시). 지원 카드 라벨과 이미지는 `catalog.supports`에서 가져온다.
- 페이지 설명: "대회별 공략과 주자별 편성을 한곳에서 확인하세요." 사용 설명서(page-help)는 3단계 안내다.

### 4.2 화면

1. "공략 모음을 불러오는 중입니다…"를 띄운다. 로드가 끝난 뒤 `document.body.dataset.view !== 'guides'`면(다른 탭으로 이동) 아무것도 하지 않는다. 실패하면 "공략을 불러오지 못했습니다. 다른 탭으로 이동한 뒤 다시 열어주세요."
2. 헤더 패널 "11월 챔피언스 미팅 CLASSIC"(**하드코딩**): 검색 input("주자 · 스킬 이름 검색"), 각질 select(전체/대도주/선행), "저장된 공략 · 세부 내용은 각 공략을 눌러 확인하세요."
   - **버그**: 마크업이 `<option value="">전체</option value="escape">대도주</option>`로 깨져 있어서 "대도주" 옵션이 생기지 않는다. 사실상 전체/선행만 고를 수 있다.
3. `#guide-list`(guide-library): 주자 카드 버튼(`guide-cover`).
   - 내용: 초상화 `assets/cards/{runner.id}.png`, 각질명(escape는 대도주, leader는 선행), 이름, "필수 스킬 · 계승기 · 본육성 편성", ›.
   - 필터: pace가 일치하고, `[이름, 각질명, group.note, required 이름들, recommended 이름들]`을 이어 붙인 문자열(소문자)에 검색어가 포함돼야 한다. 결과가 없으면 "일치하는 공략이 없습니다."
4. "공통 참고 자료" 패널: sources 링크 버튼('인자작 공략', '대도주 공략', '선행 공략', 그 외 '참고 공략')과 "무인도 도움말 ↗"(scenario.source).
5. 주자 카드 클릭 → `<dialog class="guide-dialog">`를 body에 동적으로 추가한다(닫으면 remove).
   - 헤더: "{이름} · {각질}" [닫기]
   - 본문:
     - group.note, runner.condition
     - "필수 스킬"(required), "추천 스킬"(recommended), "조건부 후보"(conditional), "계승기"(parentSkills). 객체면 name, 문자열이면 그대로이며 " · "로 잇는다.
     - mainDeckPresets마다 label, 지원 카드 6장 figure(이미지와 라벨), note
     - "공략 원문 ↗"(group.source)
   - 푸터: [이 주자로 인자작 덱 열기] → `selectCampaignRunner(state, id)`, `save()`, 닫기, `navigate('deck')`

### 4.3 selectCampaignRunner (campaign.js)

1. `state.campaignProfiles ??= {}`. 현재 `state.recommendations.runner`가 있으면 그 프로필을 `campaignProfiles[runner]`에 structuredClone으로 보관한다.
2. `state.recommendations = campaignProfiles[id]`가 있으면 그것을 쓰고, 없으면 새로 만든다.
   ```js
   {event:'cm39', style: runner.style, runner:id, pace, mainDeck: Array(6).fill(''),
    bookmarks: group.recommended 중 id 있는 것, required: group.required 중 id 있는 것}
   ```
3. `initializeCampaignProfile(profile, guide, ownedSupports)`: event가 같고 덱이 비어 있으며 preset 미적용일 때, 첫 mainDeckPreset으로 `presetDeck`을 계산한다.
   - 6장 모두 보유면 그대로 쓴다.
   - 아니면 `[보유분…, ''로 5칸까지 채움, 첫 미보유(6번=대여 칸)]`. 나머지 미보유는 missing으로 돌려준다.
   - `mainDeckPreset = preset.id`.

---

## 5. 문제점과 리팩토링 포인트

### 5.1 발견한 버그와 이상 동작 (재구현 때 고칠 것)

1. guides 각질 필터 마크업이 깨져서 "대도주" 옵션이 없다.
2. campaign.js 점수 패널은 skillCatalog 캐시 여부(비동기 타이밍)에 따라 숨겨지기도 하고 보이기도 한다.
3. `plannerPreset`의 대도주 기본 계승기는 `requiredSkills`가 이미 있으면 적용되지 않는다. generalPlanner를 한 번이라도 저장하면 늘 있으므로, 사실상 첫 사용자에게만 동작한다. 또 "2200 잔디 중거리" 값이 하드코딩돼 있다.
4. `recommendSlot`의 `valid`는 트리 **전체** 경고를 포함하므로, 다른 칸에 경고가 하나라도 있으면 모든 후보가 "조건 위반"이 된다.
5. 카드의 "보정 불가" 표시가 **조언용** preparation(needed===null)에도 켜진다. "필수 배치 조건 아님" 문구와 모순된다.
6. 자동 탐색 중 점수가 오를 때마다 `setPlan`이 commit해서 undo 히스토리에 중간 결과가 여러 개 쌓인다.
7. `moveTreeCard`와 `copyBranch`의 빈 노드 factor가 `'middle'`로 하드코딩돼 있다. fill()은 `raceTypes(race)[1]`을 쓰므로 둘이 일관되지 않다.
8. 10캐릭터가 affinity 데이터에 없어서 자동 탐색에서 조용히 빠진다. UI에 이유를 표시하지 않는다.
9. 자가 계통 보유마 UI는 숨겨져 있는데 엔진, 복원 검증, 마이그레이션 코드는 남아 있다.
10. 레거시 basePlanner와 redFactors UI를 매번 렌더하고 숨긴다. 이벤트 핸들러가 살아 있어 불필요하게 일한다.
11. `tree-workspace.css`와 `inheritance-picker.css`를 `<link>`로 동적 주입한다. 파일이 없으면 스타일이 깨지고(미러에서 누락), 초기 렌더 때 FOUC가 생긴다.
12. `slot-recommendations.js`와 `tree-workspace.js`가 서로 import한다(순환). 호출 시점에만 써서 동작은 하지만 취약하다.

### 5.2 tree-workspace.js(51KB)에 얽혀 있는 것

한 파일, 거의 한 함수(`mountTreeWorkspace`) 안에 아래가 클로저로 섞여 있다.

| 관심사 | 내용 | 분리 대상 |
|---|---|---|
| 도메인 평가 | `inspectDraft`(metrics, warnings, 대여 추론, 필수 계승기 검사, status) | `domain/evaluate.ts` |
| 상태와 히스토리 | draft/base/history/future/original, commit, snapshot, restore | `state/treeStore`(tree-state.createHistory 재사용) |
| 영속 콜백 | onChange, onSave, onLibrary, onRunner, onRace, onSettings | store 구독으로 대체 |
| 다이얼로그 인프라 | 단일 `<dialog>`, open, 제목 추출, 포커스 복원 | `ui/Dialog` |
| 드래그 앤 드롭 | 포인터 캡처, 클릭 대체, 키보드 Esc, 안내문 | `ui/useTreeDrag` |
| 줌과 뷰포트 | applyZoom, fit/width, ResizeObserver | `ui/ZoomViewport` |
| 그리드 렌더와 연결선 | innerHTML 전체 재생성, rAF SVG 경로 | `ui/TreeGrid`, `ui/TreeCard` |
| 캐릭터 선택 | picker 다이얼로그 | `ui/CharacterPicker` |
| 개체 상세 | 모드, 표, 준비, 대여 정보, 메모, 배지, 복사, 교환, 스톡 | `ui/NodeDetail` |
| 한 칸 추천 | recommendSlot 호출, keep/rebuild UI, **Worker 배치 오케스트레이션**, 타이머, 서명 검사 | `ui/SlotRecommend` + `workers/batchClient` |
| 상세표, 저장, 그림, 라이브러리, 기능 대응표 | 모달 각각 | 개별 컴포넌트 |
| CSS 주입, 단축키 | | 앱 셸 |

### 5.3 중복

- **세대별 적성 검사 로직 4벌**: `buildLineage.checks`, `restoreLineage.checks`, `inspectDraft`, `evaluateEditedLineage`(미사용). targets 규칙(#0은 race A, 깊이 3 이상은 factor A와 잔디, 그 외는 farming), metrics, contributors 계산이 거의 같다. → `evaluateNode(card, sources, role, race)` 하나로 통일한다.
- **대여 판정 2벌**: `buildLineage`의 rentalStages 결정과 `inspectDraft`의 rental 추론이 서로 다른 규칙이다. → `deriveRentalPlan(tree, owned, rentalRecord)` 하나로 통일한다.
- `esc`를 8개 이상의 파일에 복사했다. `normalize`(NFKC 검색)도 3벌이다.
- 7항 terms 정의가 campaign-engine(두 곳)과 slot-recommendations에 따로 있다.
- 슬롯 이름 배열('최종 주자/부모/…', '부모 1/부모 2/조부모 1-1…')이 여러 파일에 흩어져 있다.

### 5.4 전역과 결합

- 모듈 전역 캐시: campaign.js의 `guide`, `affinityData`, general-planner의 `skillCatalog`, recommendations.js의 `leaderRevision`. 로딩 상태 관리가 없고 await 타이밍에 따라 UI 순서가 바뀐다.
- `state` 객체를 모든 모듈이 직접 변경하고 `save()`가 전체를 저장한다. 스키마 경계나 버전 마이그레이션이 흩어져 있다(app.js 복원 검증, lineageRulesVersion, requiredSkills 마이그레이션, selfPairIds 이관).
- 네비게이션은 `document.querySelector('[data-tab=…]').click()`으로 DOM에 결합돼 있다. `apply('planner')`는 탭 전체 재렌더(워크스페이스 재마운트, undo 소실)다.
- general-planner가 DOM 입력에서 직접 설정을 읽는다(`readRental()`이 `box.querySelector` 수십 번). 워크스페이스는 `getSettings`와 `onSettings`로 상단 DOM을 역으로 조작한다(양방향 결합).
- 엔진 함수가 사용자에게 보여 줄 한국어 메시지 문자열을 직접 돌려준다. 오류 코드가 없어서 i18n이나 테스트가 어렵다.

### 5.5 하드코딩된 이벤트 특화 요소

- `cm39`(11월 챔피언스 미팅 CLASSIC, 한신 잔디 2200)
  - campaign.js의 "11월 챔미 공략 프리셋" 문구와 sources 라벨 배열
  - guides.js 제목 "11월 챔피언스 미팅 CLASSIC"
  - planner-preset.js의 `surface:'turf', distance:2200, output:'middle'`
  - campaign.js `selectCampaignRunner`의 `event:'cm39'`
  - recommendations.js와 app.js 복원 검증의 `['cm39','loh12']`
  - groups 키가 `escape`와 `leader` 두 개뿐이고 getCampaign 검증도 그 둘만 요구한다
- `data/leader-guide-6191261.json`: dcinside 글 번호를 파일명으로 쓴다. 덱 탭(recommendations.js, leader-guide.js)이 scope(event cm39, style '2', track 10009, 2200, ground 1)가 맞을 때만 "선행 인자작 · 10월 26일 개정 공략" 패널로 쓴다. planner와 guides 범위 밖이지만 같은 패턴의 하드코딩이다.
- `G1_RACES`(중장거리 잔디 G1 5개): 잔디 중장거리 전제.
- 외부 링크 URL(산식 announcements/4, gametora, design.u-ma.org)이 문자열로 박혀 있다.

### 5.6 성능

- `cards.find(c => String(c.id) === id)`와 `owned.includes`(배열) O(n) 조회가 모든 핫 루프에 있다. 빔 확장 최대 64버킷 × 40 × 6단계 × 후보 ~260 ≈ 400만 회이고 회당 `matchConstraints`, `nodes.slice()`, 문자열 key를 만든다. → `Map`, `Set`, 정수 인덱스를 쓴다.
- `partialAffinity` 호출마다 `makeAffinity(data)`를 새로 만든다(3037그룹 인덱싱과 캐시 초기화). 트리 render, recommend, 상세표마다 반복된다. → 앱 수명 동안 싱글턴으로 둔다.
- `recommendSlot`은 메인 스레드에서 후보 수(~270)만큼 `inspectDraft`(내부 `nodes.find` 다수)를 동기 실행한다.
- 트리 렌더는 innerHTML 전체를 교체하고 핸들러를 다시 붙인다. 편집 1회마다 inspectDraft를 2번 이상 실행한다(render, 상세). 31칸 × 이미지 재로드도 생긴다.
- Worker에 `cards`(전체 카드 객체, `character`/`ko` 포함), affinity 전체, skillCatalog를 **매 요청 structuredClone**으로 보낸다. 배치 워커는 `allCards`까지 보낸다. → 워커 초기화 때 한 번만 보내거나 워커가 직접 fetch하게 한다.
- `buildLineage`의 variants: useful 종류^k × 4! 순열과 pair 40×40 탐색이다. 캐시는 pairCache 하나뿐이다.
- undo 스냅샷이 매번 draft 31칸, base(plan 전체), settings를 structuredClone한다. 상한이 없다.

### 5.7 재작성 시 모듈화 제안

```
core/
  grades.ts          requiredStars, boost, startGrade, grades
  race.ts            distanceType, raceTypes, FACTORS
  targets.ts         CLASSIC_TARGET, trainingTargets, farmingTargets, roleTargets(role)
  tree.ts            인덱스 유틸(children, depth, branchOf, sixSources, branchIndices)
  affinity.ts        createAffinityIndex(data) 싱글턴, termsFor(root), score7(tree, root)
  evaluate.ts        evaluateNode / evaluateTree (inspectDraft·checks 통합, 경고는 코드+파라미터)
  ownership.ts       deriveRentalPlan, validateTrainingOwnership (단일 규칙)
  constraints.ts     normalize, domains, match, designLocks, rentalConflict
  rental.ts          normalizeRental
  edits.ts           moveNode, copyBranch, swapBranches (순수 함수)
search/
  pool.ts            eligibility, requiredSkill groups(resolveRequired)
  beam.ts            searchPlans (빔 서치, 파라미터화: beamWidth, lineageLimit)
  foundations.ts     buildLineage + foundationFactorAssignments
  precise.ts         BnB 개선 탐색 (상한 사전계산)
  batch.ts           후보별 재설계
workers/
  planner.worker.ts  {type:'init', data} 1회 + {type:'search', req, id} / {type:'cancel', id}
                     진행·결과·오류 메시지에 요청 id 부여 (현재는 terminate로만 취소)
state/
  schema.ts          버전드 스키마 + 마이그레이션 (lineageRulesVersion, selfPair 이관 등)
  plannerStore.ts    config, draft, base, library, history (undo 상한, 탐색 결과는 1회 commit)
  persistence.ts     IndexedDB 어댑터
content/
  guides/            이벤트별 가이드 JSON (event id로 로드, groups 키 제한 제거)
  presets.ts         가이드 → planner 설정 매핑 (race는 events.json에서 파생, 2200 하드코딩 제거)
ui/
  PlannerPage, PlannerSettings, RequiredSkillPicker, RentalEditor, SearchPanel,
  TreeWorkspace{Grid, Card, Zoom, Drag}, dialogs{CharacterPicker, NodeDetail, SlotRecommend,
  Inspector, Export, Library, FeatureAudit}, GuidesPage, GuideDialog
```

핵심 원칙:

1. 엔진은 DOM과 문자열에서 독립된 순수 함수로 만들고 오류는 코드로 돌려준다.
2. 평가와 대여 규칙은 한 벌만 둔다.
3. 이벤트와 가이드 데이터는 event id 기반으로 만들어 cm39 하드코딩을 없앤다.
4. 레거시(basePlanner, redFactors UI, lineage-editor, selfPair UI)는 데이터 마이그레이션만 남기고 제거한다.
5. 워커는 초기 데이터를 한 번만 받고, 요청 id와 협력적 취소를 지원한다.
6. 탐색 한도(빔 40, 300, pairLimit 40, 시간 예산)를 설정값으로 노출하고, 결과 scope를 UI에 일관되게 표시한다. "제한 탐색 후보안" 고지를 유지한다.
