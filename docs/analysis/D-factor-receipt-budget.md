# D. 스크린샷 보관함 · 인자 영수증 · 스킬 포인트 구입장 · 인자 자동평가 — 상세 분석

대상: "인자 공방" 배포본 미러 (`site/`). 분석 대상 탭은 `data-tab="screens" | "receipts" | "skillBudget" | "factors"` 네 개입니다.
소스는 minify에 가깝게 압축되어 있어 prettier로 포맷한 사본(`scratchpad/fmt/`)을 기준으로 줄 단위로 읽었습니다. 원본은 수정하지 않았습니다.

> 미러에 없는 파일 (배포본에서 404일 수도 있고, 미러에서 빠졌을 수도 있음)
> - `data/factor-catalog.json`, `data/factor-details.json`: 인자 자동평가와 인자 도감이 필수로 fetch하는 파일입니다. 미러 상태로는 factors 탭이 "로컬 데이터 로드 실패"로 멈춥니다. 아래 §3.6에서 코드가 기대하는 스키마를 역추론했습니다.
> - `skill-budget.css`: `skill-budget.js`가 `<link id="skill-budget-css">`로 동적 주입합니다.
> - `vendor/factor-ocr/*` (tesseract.js 본체 `tesseract.min.js`, `worker.min.js`, wasm core, `kor.traineddata` — `gzip:false`이므로 압축되지 않은 traineddata), `vendor/opencv.js`.
>
> OpenCV는 이 범위의 기능(영수증·인자·스킬 OCR)에서는 **쓰지 않습니다**. `ownership-worker.js`(사진으로 보유 등록, ORB+BFMatcher+RANSAC homography, `data/vision-templates.json` 21.9MB)에서만 씁니다. 스크린샷 보관함의 "이 사진으로 보유 등록" 버튼이 이 경로로 진입합니다.

---

## 0. 전체 구조와 배선 (app.js)

### 0.1 공통 저장소
- IndexedDB `uma-factor-local` v1, objectStore `state` (out-of-line key, `put(value, key)`). `app.js`가 열고 `read(key)` / `write(key, value)` 헬퍼를 각 탭 렌더러에 주입합니다.
- 각 탭의 키:

| 키 | 값 | 사용처 |
|---|---|---|
| `profile` | 앱 전체 상태 객체(`state`). `state.factorEvaluation`에 인자 평가 모델이 들어 있음 | app.js, factors |
| `screens` | `Array<File\|Blob>` (원본 이미지 바이너리 그대로) | screens |
| `receipt-workspaces` | 영수증 작업공간 스냅샷 (§3.4) | receipts (**통합 프로필 내보내기를 할 때만 기록**) |
| `skill-budget-v1` | 스킬 구입장 draft (§3.5) | skillBudget |
| `factor-current-draft` (`DRAFT_KEY`) | 인자 개체 임시 입력 스냅샷 | factors, receipts→factors |
| `factor-open-draft` (`OPEN_DRAFT_KEY`) | boolean. factors 탭 진입 시 임시 입력을 자동으로 열지 여부 | receipts→factors |
| `factor-images:<individualId>` | `File[]` (개체별 원본 사진, 최대 10장) | factors |
| `factor-composite:<individualId>` | `{file: File, crop, sourceCount} \| null` (영수증 합성본) | factors |

- localStorage: `receiptNumber` (영수증 PNG 파일명 일련번호)만 씁니다.

### 0.2 탭 라우팅
`render()` 분기:
- `skillBudget` → `renderSkillBudget({root, state, read, write, say})`
- `factors` → `renderFactorEvaluation({root, state, save, say, read, write, navigate})`. `navigate(view)`는 `document.querySelector('[data-tab=view]').click()`입니다.
- `receipts` → `renderReceipts(root, say, {onEvaluate})`. `onEvaluate(payload)`는 `returnFromReceipt(payload)`로 스냅샷을 만들어 `DRAFT_KEY`에 쓰고, `OPEN_DRAFT_KEY=true`로 둔 뒤 factors 탭을 클릭합니다.
- 그 밖(`screens`) → `app.js` 안의 `screens()` 함수
- 탭 설명(`#page-description`):
  - screens "나의 육성 기록을 이미지로 차곡차곡 모아두세요."
  - receipts "연속 스크롤 사진을 공통 부분의 중복 없이 이어보세요."
  - skillBudget "사진 속 구입 후보와 실제 비용을 확인하고, 남은 포인트를 배분하세요."
  - factors "개체별로 등록하고 대회 조건에 맞춰 평가·비교하세요."
- `document.body.dataset.view = tab`. 각 모듈은 비동기 작업 뒤 `dataset.view`를 확인해 다른 탭으로 이동했으면 그리기를 중단합니다(취소 토큰 역할).

### 0.3 앱 시작 시
`await restoreReceiptSnapshot(await read('receipt-workspaces'))`를 **top-level await**로 실행합니다. 영수증 작업 사진을 전부 `createImageBitmap`으로 디코드하므로 첫 로딩이 느려질 수 있습니다.

### 0.4 전역 paste 핸들러 (app.js)
`tab`이 `screens`나 `receipts`일 때만 동작합니다. 클립보드의 image file을 모아:
- receipts: `addReceiptFiles(images)`
- screens: 기존 배열에 붙여 `write('screens')` 후 다시 렌더 → "N장 붙여넣어 저장했습니다." / 실패 시 "이미지를 저장하지 못했습니다. 저장 공간을 확인해주세요."

factors 탭은 자체 paste 리스너를 등록합니다(§1.4).

### 0.5 통합 프로필 백업 (모든 탭 공통)
- 내보내기(`#export`, 라벨 "통합 프로필 내보내기"):
  1. `save()`
  2. `write('receipt-workspaces', receiptSnapshot())`
  3. `exportProfile(db)`: state store의 모든 key/value를 typed envelope로 직렬화
  4. 파일명 `인자공방-통합프로필-YYYY-MM-DD.json`
- 직렬화 포맷 (`profile-backup.js`):
  ```json
  {"kind":"inja-workshop-profile","version":1,"createdAt":"ISO",
   "records":["array",[["array",[["value","profile"],["object",[...]]]], ...]]}
  ```
  노드 종류는 `["value", v]`, `["undefined"]`, `["array",[...]]`, `["object",[[k,node],...]]`, `["blob", type, name, lastModified, base64]` 다섯 가지입니다. File/Blob은 base64로 인라인됩니다. `__proto__/constructor/prototype` 키는 거부하고, 깊이 100까지, records는 10000개까지 받습니다.
- 복원: `kind==='inja-workshop-profile'`이면 `decodeProfile`과 `validateFactorState(profile.factorEvaluation)`로 검증합니다. confirm 뒤 `replaceProfile`(store를 clear하고 전부 put)하고 `location.reload()`합니다.
- 구버전 단일 JSON 복원 경로에서도 `validateFactorState(next.factorEvaluation)`를 검사하고 `state.factorEvaluation`을 가져옵니다(사진은 제외).

---

## 1. 기능 상세 (탭별)

### 1.1 스크린샷 보관함 (`screens`, app.js `screens()`)

**목적**: 개인 스크린샷을 브라우저(IndexedDB)에 보관하고, 원하면 그 사진으로 "보유 등록"(OpenCV 이미지 대조)을 실행합니다.

**UI** (`#content`에 innerHTML):
- 패널 문구:
  - "개인 보유 스크린샷"
  - "이미지는 이 브라우저에만 저장됩니다. 상단 사진으로 등록에서 이미지 대조 후 보유목록에 추가할 수 있습니다. 이미지 원본도 상단 통합 프로필 백업에 포함됩니다."
  - "**Ctrl+V로 스크린샷 붙여넣기** · 이미지를 복사한 뒤 이 화면에서 붙여넣으세요."
- `<input id="upload" type="file" accept="image/*" multiple>`
- `<div class="screens" id="screens">`: 썸네일 그리드

**흐름**
1. 업로드: `read('screens') || []`에 `type.startsWith('image/')`인 파일을 push하고 `write('screens', images)` → `show()` → 토스트 "이 브라우저에 저장했습니다." (예외 시 "저장 공간을 확인해주세요.")
2. 붙여넣기: §0.4
3. `show()`: 배열을 순회하며 각 항목마다
   - `<img>`: `URL.createObjectURL(blob)`, onload에서 revoke
   - 버튼 "이 사진으로 보유 등록" → `openOwnershipImport({catalog, label, files:[b], onApply: applyPhotoOwnership})`. OpenCV worker로 카드·서포트 대조 → 선택 항목을 `state.ownedCards/ownedSupports`에 합집합으로 반영 → "N개 항목을 보유목록에 반영했습니다."
   - 버튼 "삭제" → `images.splice(i,1)` → write → show (확인창 없음)

**태깅·메타데이터·정렬·검색·확대 보기는 없습니다.** 메타데이터 없이 Blob 배열 하나만 저장합니다. 추가와 삭제 때마다 배열 전체를 다시 씁니다. 이미지가 커질수록 트랜잭션이 무거워지고, 쿼터를 초과하면 실패합니다.

**재작성 시 권장**: 이미지별 레코드(`{id, blob, createdAt, name, tags[], width, height, thumbnailBlob}`)를 별도 objectStore에 두고, 태그·메모·라이트박스를 추가하고, 삭제 전에 확인을 받습니다.

---

### 1.2 인자 영수증 합치기 (`receipts`, receipts.js + receipt-matcher.js)

**목적**: 게임의 인자(또는 스킬) 목록을 아래로 스크롤하며 찍은 연속 스크린샷 여러 장을, 겹치는 부분을 한 번만 남기고 한 장의 긴 "영수증" PNG로 이어 붙입니다. 결과는 PNG로 저장하거나 인자 자동평가로 보낼 수 있습니다. 화면에 "이 기능은 글자를 읽는 OCR이 아니며"라고 명시되어 있고, 순수 픽셀 매칭만 사용합니다.

**모듈 상태 (모듈 전역 변수)**
- `entries: Array<{bitmap: ImageBitmap, file: File, name, top, bottom, left, right}>`: 현재 작업공간의 사진. crop 값은 % 단위입니다.
- `workspaces: Map<key, {entries, context}>`, `workspaceKey`: `"standalone"`이거나, 인자 평가에서 넘어왔다면 그 draft id
- `transferContext`: `{snapshot}` (factors에서 넘어온 경우)
- `activeRoot`, `notify(say)`, `handlers({onEvaluate})`

**사진 추가 `addReceiptFiles(files)`**
- 이미지만 받아 `createImageBitmap`으로 디코드합니다. 실패하면 "읽을 수 없는 이미지입니다."
- **자동 영역 preset**: 1×1 canvas로 (0.5w, 0.14h) 픽셀을 샘플링합니다. 다음 조건을 모두 만족하면 원본 1080×2340 화면(초록 헤더)으로 판정합니다.
  - `|h/w − 2340/1080| < 0.01`
  - `G > R·1.15`
  - `G > B·1.5`
  
  이 경우 crop을 `top=1140/2340`, `bottom=422/2340`, `left=30/1080`, `right=45/1080`(%)로 둡니다. 이 값은 "상세 스킬 목록" preset과 같습니다.
- 추가가 끝나면 receipts 탭일 때 `paint()`를 호출합니다.

**UI (`paint()`)**
- 제목 "영수증 이어붙이기"
- 컨텍스트 표시: "평가 개체: **이름** · 원본 연결 유지" 또는 "독립 영수증 작업 · 평가로 보내면 새 개체로 작성합니다."
- `#receipt-new` "새 영수증 작업": 현재 작업공간을 Map에 보관하고 standalone 빈 작업으로 전환
- 안내 문구: 순서와 상관없이 추가 / **20~60% 겹치도록** 촬영 / 목록 크기·배율 동일 / 고정 UI 제외 / 새로고침 시 초기화 / Ctrl+V 가능
- `#receipt-factor-preset` "원본 계승 인자 목록 영역 적용" → 모든 entry에 `originalFactorCrop()` 적용: top 1080/2340(46.15%), bottom 465/2340(19.87%), left 195/1080(18.06%), right 65/1080(6.02%)
- `#receipt-skill-preset` "상세 스킬 목록 영역 적용 (1080×2340 기준)" → top 1140/2340, bottom (2340−1918)/2340, left 30/1080, right 45/1080
- "습득 스킬 목록과 계승 인자 목록을 구분하세요. 연결 결과는 보유 인자로 자동 등록하지 않습니다."
- `#receipt-files` (multiple)
- 사진별 행 `.receipt-item`:
  - 150px 폭 썸네일 canvas. 잘라낼 영역을 `rgba(220,30,30,.5)`로 덮어 표시
  - top/bottom/left/right number input (0~90, left/right는 step 0.01)
  - 버튼 "앞으로", "뒤로"(수동 순서 변경), "목록에서 빼기"(bitmap.close)
- `#receipt-region-confirm` "모든 사진에서 고정 UI를 제외하고 스크롤 목록만 남겼습니다." (체크해야 실행 가능)
- 버튼:
  - `#receipt-preview` "겹침 검사 후 이어붙이기"
  - `#receipt-save` "PNG 저장" (처음에는 disabled)
  - `#receipt-to-factor` "합친 사진을 자동평가로 보내기" (disabled)
  - 컨텍스트가 있으면 `#receipt-back-factor` "합치기 전 평가로 돌아가기"
- `#receipt-status`(role=status), `#receipt-output` canvas
- crop 입력·체크박스·순서를 바꾸면 `invalidate()`: 결과를 지우고 버튼을 비활성화한 뒤 "영역 또는 순서를 바꾸면 다시 검사하세요."라고 표시합니다. crop 입력을 바꾸면 확인 체크도 해제됩니다.

**"겹침 검사 후 이어붙이기" 처리 단계**
1. 검증:
   - 2장 미만 → "연속 스크롤 사진을 2장 이상 추가하세요."
   - 미체크 → "먼저 고정 UI를 제외하고 목록 영역 확인에 체크하세요."
2. `sample(e, 640)`: crop 영역을 폭 640으로 리샘플한 grayscale(`0.299R+0.587G+0.114B`) `Uint8Array`를 만듭니다. 반환값은 `{width, height, data, sy, sh, sx, sw}`(원본 픽셀 좌표 포함)입니다.
   - crop 높이 < 100px → "목록 영역이 너무 작습니다. 자르기 비율을 조절하세요."
   - 폭 < 100px → "목록 너비가 너무 작습니다."
3. `orderScreens(samples)` (§2.2)로 중복을 제거하고 순서를 자동 결정합니다. 실패하면 사유와 "연결 확인 필요: 파일명들"을 표시합니다.
4. 순서가 정해진 인접 쌍마다 `checkSequencePair(prev, next)`로 재검증합니다(정방향 OK, 역방향 NOT OK). 실패 메시지:
   - reverse → "촬영 순서가 반대인 것으로 보입니다."
   - ambiguous → "반복 무늬 때문에 연결 위치를 확정할 수 없습니다."
   - 그 외 → "충분한 공통 내용을 찾지 못했습니다."
   
   형식은 "`i`번 → `i+1`번: … 저장하지 않았습니다."입니다.
5. **정밀 매칭**: 이전 사진의 원본 crop 폭(`sw`)으로 두 사진을 다시 샘플링하고, `center = shift·sw/640` ± 5px 범위에서 `matchOverlap`을 다시 돌립니다. 실패 시 "원본 해상도에서 겹침을 확정하지 못했습니다."
   - `sourceCut = precise.overlap / nb.height · nb.sh`: 다음 사진에서 잘라낼 원본 픽셀 높이
6. 합성:
   - `preserve` = 모든 사진의 원본 폭이 같은지 여부
   - 출력 폭 = `min(1080, preserve ? 원본폭 : min(sw))`
   - preserve일 때는 **첫 사진의 crop 위쪽(헤더)과 마지막 사진의 crop 아래쪽(푸터)을 한 번씩 유지하고, 좌우 crop을 무시하고 전체 폭을 그립니다**. preserve가 아니면 crop 영역만 사용합니다.
   - 각 strip: `sy = s.sy + cut`, `sh = s.sh − cut`
   - 축소 비율 `scale = min(1, 16000/height, sqrt(24e6/(w·h)))`: 최대 높이 16000px, 최대 2400만 화소
7. 상태 메시지: "자동 순서: a → b → c · Npx 중복 제거 / … · 동일 사진 k장 제외 · W×Hpx. 상단·하단은 한 번씩 유지합니다. 경계의 누락·반복을 확인하세요."
8. `resultCrop`(합성본 안에서 목록이 차지하는 영역 %): preserve면 `top=top/height`, `bottom=bottom/height`, `left/right`는 첫 사진 crop 기준이고, 아니면 0입니다. 자동평가로 넘길 때 composite.crop으로 씁니다.

**PNG 저장**: `output.toBlob(png)` → localStorage `receiptNumber`를 +1 → `영수증{N}.png`로 다운로드합니다.

**자동평가로 보내기**: canvas → `File("인자-합성.png")`으로 만든 뒤 `handlers.onEvaluate({context, files: entries.map(file), crops: entries의 crop, composite:{file, crop: resultCrop, sourceCount}})`를 호출합니다. app.js가 이를 받아 `returnFromReceipt` → `DRAFT_KEY`, `OPEN_DRAFT_KEY` → factors 탭으로 전환합니다.

**factors → receipts 진입 (`setReceiptTransfer(context)`)**
1. 현재 작업공간을 Map에 저장하고, `workspaceKey = snapshot.draft.id`로 바꿉니다. 같은 키의 이전 작업이 있으면 그 bitmap을 close합니다.
2. `entries=[]`로 비우고 `addReceiptFiles(snapshot.files)`를 호출합니다. 일부만 디코드되면 "영수증으로 전달할 사진을 일부 읽지 못했습니다. 평가 원본은 저장되어 있습니다."
3. entry마다 `snapshot.receiptCrops[i] || snapshot.crop`를 덮어씁니다. 인자 편집기의 crop을 그대로 가져오는 것입니다.

**영속성**: 화면 문구는 "새로고침하면 초기화됩니다"라고 하지만 실제로는 `receiptSnapshot()`이 통합 프로필 내보내기 때 `receipt-workspaces`에 기록되고, 앱 시작 시 복원됩니다. 그 결과 **마지막 내보내기 시점의 작업공간이 새로고침 후 되살아나는** 불일치가 있습니다(§4).

---

### 1.3 스킬 포인트 구입장 (`skillBudget`, skill-budget.js / -engine.js / -ocr.js)

**목적**: 스킬 구입 화면 스크린샷을 OCR해 구입 후보(이름·힌트 레벨·비용)를 만들고, 보유 SP 안에서 "마신차(바신) 참고값"의 합을 최대화하는 조합을 고릅니다. 같은 계열에서는 최종 단계 하나만 고르는 multiple-choice knapsack입니다.

**로딩**: `Promise.all`로 다음을 동시에 불러옵니다. 그 뒤 `<link href="skill-budget.css">`를 주입합니다.
- `data/skills.json`
- `data/skill-margins.json`
- `data/events.json`
- `read('skill-budget-v1')`
- `data/skill-details.json`

파생 데이터:
- `recoveryIds`: skill-details에서 effect `type===9 && value>0`(지구력 회복)인 스킬 id 집합. 회복 아이콘에 씁니다.
- `costs: Map<id, cost>`: skill-details의 단독 기본 SP

**draft 초기값**: `{version:1, budget:0, event: state.recommendations?.event||'cm39', style: state.recommendations?.style||'2', rows:[]}`

**UI (`paint()`)**
- 헤더 "SKILL NOTE / 스킬 습득 / 보유 포인트에 맞춰 구입할 스킬을 골라보세요." 와 스탬프 "SKILL"
- 툴바:
  - 대회 select (events.json)
  - 각질 select: 1 도주 / 2 선행 / 3 선입 / 4 추입 / `escape` "대도주 · 마신차 미수집"
  - 보유 Pt (0~20000)
- `<details>` "마신차와 추천 기준 확인":
  - scope 문구
  - 수집 범위: "한신 잔디 2,200m, 도주·선행·선입·추입"
  - 공식: "마신차/Pt = 개별 마신차 참고값 ÷ 실제 총 구입 비용, 이미 습득한 같은 계열이 있으면 그 참고값을 뺍니다"
  - 외부 링크: 힌트·상태 할인 계산기, u-tools 출처
- **1. 구입 화면 모으기**:
  - `#sp-files` (multiple; 메모리에만 두고 저장하지 않음)
  - `#sp-ocr` "사진에서 후보 읽기" (busy일 때 "인식 중…")
  - `#sp-progress` "N장 선택 · 모든 사진을 같은 주자로 처리"
  - 사진별 `<details>` 미리보기
  - "인식 원문 / 텍스트로 넣기": `#sp-text` textarea(`draft.raw`), `#sp-parse` "텍스트에서 후보 추가"
- **스킬 목록**:
  - 안내 "금딱·계승기는 기본 필수 구매입니다. 필수 비용부터 확보하고 남은 Pt를 배분합니다."
  - 상태 할인 select: 0 없음 / 4 "추가 할인 4%" / 10 "수완가 10%"
  - 정렬 select: hint 힌트 레벨 / cost 구입 포인트 / ratio 마신 효율(기본), 방향 desc/asc
  - 직접 추가: `#sp-search` 검색어 → `#sp-add-id`(localized이고 이름에 검색어를 포함하는 스킬 최대 100개) → `#sp-add`. 중복이면 "이미 들어 있는 스킬입니다."
  - 카드 그리드 `.sp-skill-card` (클래스 `sp-passive` / `sp-gold`(rarity 2) / `sp-inherited`):
    - 이름 버튼(상세 열기)
    - 아이콘: 회복=하트, 패시브=마름모, 그 외=쉐브론
    - 분류 라벨: 계승 스킬 / 레어 스킬 / 패시브 스킬 / 회복 스킬 / 일반 스킬
    - 필요 Pt(owned이면 disabled), 힌트 Lv(—, 0~5)
    - 효율 `ratio.toFixed(4)` "마신 / Pt"
    - 체크박스 "계산 포함"(=`reviewed`), "필수 구매"(`required`), "습득"(`owned`), 삭제 ×
- 상세 다이얼로그 `#sp-detail`:
  - 설명, 구입 비용, 마신차 참고(value), 참고 효율(referenceRatio), 힌트
  - `conditionValid===false`면 "현재 조건에서는 계산 제외 · 위 수치는 참고용입니다."
  - "확인 사항 / 인식 수정":
    - reason이나 conditionNote
    - "기본 X Pt · 해당 단계 예상 Y Pt · costCheck.status"
    - `#sp-detail-cost` "사진에서 읽은 Pt"(`screenCost`)
    - 스킬 이름 검색 → `#sp-detail-choice` → "이름 적용"(id 교체, `required`를 기본값으로 재설정)
    - 인식 원문
- 액션:
  - `#sp-calculate` "3. 포인트 배분 계산"
  - `#sp-export` "구입장 백업" → `인자공방-스킬구입장.json` = `{kind:'skill-budget-v1', ...draft}`
  - `#sp-restore` "백업 불러오기"
  - `#sp-reset` "구입장 초기화" (confirm, event/style 유지)
  - 안내 "입력 내용 자동 저장 · 원본 사진은 백업 제외"
- 결과 `#sp-result`:
  - "추천 구입 목록 / X Pt 사용 **Y Pt 남음**"
  - 각 항목 "이름 · cost Pt · 참고 v 마신 | 마신차 미확인 · 필수"
  - "계산 제외 N개" (이름(사유))
  - 면책 문구

**상호작용 규칙**
- select/budget을 바꾸면 `refresh()`: 결과를 지우고 다시 그린 뒤 `write('skill-budget-v1')`합니다. 실패 시 "구입장 저장 실패 · 저장 공간을 확인하세요."
- `budget`의 oninput은 결과만 지우고 persist합니다.
- `hintLevel`이나 `screenCost`를 바꾸면 `reviewed=false`가 됩니다. 이때 `cost===null`이고 margin row의 `lowerSkillPointMap`이 비어 있으면(하위 스킬이 없으면) `cost = screenCost ?? hintCost(base, hint, discount)`로 자동으로 채웁니다.
- paint할 때 `requiredDefaultVersion !== 1`인 row는 `defaultPurchaseRequired(skill)`(rarity 2 금스킬 또는 inherited 계승)이면 `required=true`로 바꾸는 1회성 마이그레이션을 거칩니다.
- OCR 버튼:
  - 사진이 없으면 "구입 화면 사진을 먼저 선택하세요."
  - 실행: `readPurchasePhotos` → `draft.raw = texts.join('\n')` → 텍스트마다 `append()` → "N개 후보를 읽었습니다. 누락된 스킬은 직접 추가하세요."
  - 실패: "사진 인식 실패: …"
- `append(text)` (OCR과 텍스트 공통):
  - `parsePurchaseText`의 결과를 순회합니다.
  - 같은 id가 이미 있고 미확인(reviewed=false)이면:
    - hint가 다를 때 → `hintLevel=null`, raw에 " / 힌트 충돌" 추가
    - cost가 다를 때 → `cost=null`, raw에 " / 비용 충돌: …" 추가
  - 새 row는 cost가 null이고 하위 스킬이 없으면 `hintCost`로 예상 비용을 채웁니다.
  - "N개 후보 추가 · 이름과 총비용을 확인하세요."
- 복원 검증:
  - `kind`, `version 1`
  - `budget` 정수 0~20000
  - `event`가 events.json에 존재
  - `style`이 1~4 또는 `escape`
  - `rows` 2000개 이하. 각 row는 `id`가 string이면서 빈 문자열이거나 skills에 존재, `name`은 string, `cost`는 null 또는 정수 0~20000, `reviewed/owned/required`는 boolean
  - 실패 시 "지원하지 않는 구입장 백업입니다."

---

### 1.4 인자 자동평가 (`factors`, factor-evaluation.js 외)

**목적**: 육성 완료 개체(부모 후보)의 계승 인자 목록을 스크린샷 OCR이나 텍스트로 등록합니다. 각 인자를 청/적/녹/스킬/경기장/시나리오/각성/유전자/히든/기타/미분류로 분류하고, 선택한 대회(마장·거리·각질·계절·날씨·금지 스킬) 조건과 맞는지 판정합니다. 사용자 기준(최소 유효 스킬 수, 최소 히든 수, 필수 인자)에 따라 개체를 **통과 / 미달 / 확인 필요**로 평가하고, 여러 개체를 나란히 비교합니다. **수치 점수는 없습니다**. 상태 판정과 종류·별 합계 집계만 있습니다.

**로딩**: 모듈 캐시 `resources`에 `data/skills.json`, `events.json`, `factor-catalog.json`, `factor-details.json`을 담습니다. 실패하면 캐시를 리셋하고 "로컬 데이터 로드 실패"를 표시합니다.
- 렌더 토큰 `root.factorToken`과 `dataset.view`로 중복이나 이탈을 확인합니다.
- `validateFactorState(state.factorEvaluation)` 실패 → "저장된 인자 평가 데이터가 손상되었습니다. 백업을 보존한 뒤 복원하세요."
- 기본 모델: `{version:1, individuals:[], criteria:{minSkills:0,minHidden:0,required:[]}, eventId: state.recommendations?.event || events[0].id, style: state.recommendations?.style || "2"}`
- 카탈로그: `makeCatalog(skills.skills, [...factorDetails.entries(localized!==false), ...extra.entries, ...extra.raceNames → {category:'경기장', evidence: extra.raceEvidence, verified:false, note}])` (§2.4)

**메인 화면 (`paint()`)**: 세 섹션과 안내로 구성됩니다.
1. **"1. 개체 등록"**
   - `#factor-add` "사진·텍스트로 등록" → 새 개체 편집기
   - `#factor-batch-files` "원본 사진 묶음 등록": 여러 장을 한 개체로 묶어 편집기 열기
   - `#factor-dictionary` "인자 도감"
   - `#factor-resume` "임시 입력 불러오기" (`DRAFT_KEY`가 없으면 "저장한 임시 입력이 없습니다.")
   - `#factor-export-data` "평가 데이터 JSON 저장"
   - `#factor-import-data` "평가 데이터 JSON 불러오기"
   - `#factor-backup-photos` "JSON에 원본·합성 사진 포함"(기본 체크)
2. **"2. 기준으로 평가"**
   - `#factor-criteria` "평가 기준 수정"
   - 대회 select ("· 예상" 표기)
   - 각질 select (`data-field="style"`)
   - `#factor-context` "마장 조건 확인·수정"
   - 조건 요약 줄: "경기장 거리m · 잔디/더트 · 계절 · 날씨 · 사용자 조건 · 예상 조건"
   - 기준 요약 "유효 스킬 ≥ N종 · 확인한 히든 ≥ M종 · 필수 K종"
   - banPolicy가 있으면 `<details class="factor-rule-notice">` "특수 규칙 · 이름 · 발동 금지 N종" + 공지 + 금지 계승형 목록 + 공식 링크
   - "통과 개체만" 체크, "shown/all개체"
   - 표: 비교 체크 | 개체/결과(상태 배지 `data-status`) | 카테고리 11개 열 "N종 / S★"(+ "별 미확인 k종") | 마장 판정 "유효 a / 제외 b / 확인 c" | "불러오기·수정"
3. **"3. 나란히 비교"**
   - `#factor-compare` 토글
   - 선택한 개체가 2개 이상이면 `compareIndividuals` 표를 그립니다. 열은 개체, 행은 인자이고, 행 머리에 그룹(모두 공통 / 일부 공통 / 개체 단독)을 표시합니다. 셀은 "S★ status · 별 충돌" 또는 "—"입니다.
   - 2개 미만이면 "표시된 개체를 2개 이상 선택하세요."
4. `<details>` "분류 근거·저장 안내": `extra.notes`와 저장 안내

**평가 기준 모달 (`criteriaEditor`)**
- 입력: 최소 유효 스킬 종류 수(0~999), 최소 확인한 히든 종류 수, textarea "필수 인자 · 한 줄에 이름과 최소 별 수"(예: "가을 우마무스메○ 2")
- `parseText`로 파싱합니다. 별이 없는 줄이 있거나 100개를 넘으면 "필수 항목마다 이름과 1~3의 최소 별 수를 입력하세요 (최대 100종)."

**대회 조건 모달 (`contextEditor`)**
- 입력: 경기장 이름(maxlength 50), ID, 거리(100~10000), 마장, 계절(봄/여름/가을/겨울/봄(5)), 날씨, 경기장 상태, 방향(우/좌/직선), "이 조건을 평가 기준으로 확인했습니다"(`status=confirmed|estimated`)
- 저장하면 `model.customEvent`가 됩니다. "대회 원래 조건"을 누르면 삭제됩니다.
- 대회 select를 바꾸면 customEvent가 삭제됩니다.
- 적용은 `applyEventOverrides(event, customEvent)`로 하며, 이때 `banned`와 `banPolicy`는 원래 대회 값을 유지합니다.

**개체 편집기 (`editor(id, {snapshot, incoming})`)**: 모달 하나에 모든 기능이 들어 있습니다.
- 헤더: 개체 이름, 미디어 상태 "N장 원본 · 합성본 1장으로 인식합니다(원본과 중복 집계하지 않음). | 원본 묶음으로 인식합니다."
- `<details>` "사진·개체 관리":
  - 개체 이름(maxlength 200)
  - `#factor-save-draft` "현재 입력 임시저장" → `DRAFT_KEY = snapshotNow()` → "사진·수정값을 임시저장했습니다."
  - `#factor-reset-input` "현재 입력 초기화" (confirm) → 새 UUID의 빈 draft를 `DRAFT_KEY`에 저장하고 편집기를 다시 엽니다.
  - `#factor-send-receipt` "등록 사진을 영수증에서 합치기" → 사진이 없으면 "원본 사진을 먼저 추가하세요." 있으면 `DRAFT_KEY` 저장 → `setReceiptTransfer({snapshot})` → `navigate('receipts')`
  - `<details>` "사진 추가·로컬 인식":
    - `#factor-files` (최대 10장)
    - crop 4방향 %(0~90)
    - 목록 열 수(1/2, 기본 2)
    - 미리보기(`cropImage(bmp, crop, 240)` + "이 사진을 다른 개체로 분리")
    - `#factor-region` "같은 개체의 인자 목록만 남겼으며 고정 제목·버튼을 제외했습니다" (인식 전 필수 체크)
    - 버튼: `#factor-recognize` 사진 인식 / `#factor-cancel` 인식 취소 / `#factor-clear-images` 사진 목록 비우기 / `#factor-original-preset` 원본 계승 목록 영역 적용 / `#factor-use-originals` 원본으로 다시 인식(composite=null)
    - `#factor-progress`, `#factor-joined`(연결 경계 미리보기 canvas)
  - `<details>` "텍스트로 추가": textarea(예: "가을 우마무스메○ 2\n터다지기 ★★★") + "목록에 추가"
- `#factor-rows`: **인자 영수증 뷰** `mountFactorReceipt` (§1.4.1)
- `<details>` "평가 상태 · {status}": 사유를 " / "로 연결해 표시하고, `#factor-confirm-all` "현재 목록 이름·별 수 모두 확인"을 둡니다. 이 버튼은 이름이 있고 별이 유효하며 충돌이 없는 row를 모두 `reviewed=true`로 만듭니다.
- 푸터:
  - `#factor-complete` "이 개체의 전체 인자 목록이며, 누락과 소속을 확인했습니다"
  - `#factor-save` 개체 저장, (기존 개체면) `#factor-delete` 개체 삭제
- `<datalist id="factor-names">`: 카탈로그의 모든 이름(자동완성)

**편집기 규칙**
- 사진 추가 `addFiles`:
  - 이미지만 받습니다. 합계 10장 초과 → "개체당 사진은 최대 10장입니다."
  - 각 사진을 `createImageBitmap`으로 디코드합니다. 2400만 화소 초과 → "사진당 최대 2400만 화소입니다."
  - **첫 사진이고 crop이 모두 0이면** `isOriginalDetailScreen`(비율 허용오차 0.03, (0.5w, 0.14h) 픽셀이 초록)을 검사해, 맞으면 `originalFactorCrop()`을 자동 적용합니다.
  - 추가하면 composite를 무효화하고, region·complete 체크를 해제합니다.
- crop·preset·파일을 바꾸면 `receiptCrops = undefined`가 되어 영수증 crop 연결이 끊깁니다.
- 내용(인자) 변경 시 `complete` 체크를 해제합니다(재확인 강제).
- busy 동안 모든 입력을 disabled로 둡니다. 취소 버튼만 활성입니다.
- paste: 열린 dialog에서 이미지를 붙여넣으면 `addFiles`. 메인 화면에서는(열린 dialog가 없을 때) 붙여넣은 이미지로 새 편집기를 엽니다. 루트 paste 리스너는 MutationObserver로 탭 이탈을 감지해 해제합니다.
- 사진 분리: 해당 사진 1장으로 새 개체(`"원래이름 · 분리 i"`)를 즉시 `model.individuals`에 저장하고(`factor-images:newId`), 현재 draft에서는 사진을 빼고 모든 factor를 `reviewed=false`, `complete=false`로 바꾼 뒤 `DRAFT_KEY`에 저장합니다. 메시지 "사진 1장을 새 개체로 저장했습니다. 현재 개체는 다시 확인하고 저장하세요."
- **사진 인식** (`#factor-recognize`):
  1. 사진이 없거나 region 미체크 → "사진을 추가하고 자른 목록 영역을 확인하세요."
  2. `AbortController`를 생성합니다.
  3. composite가 있으면 `[cropImage(compositeBitmap, composite.crop)]`, 없으면 각 bitmap을 `cropImage(bmp, crop)`(폭 1000)로 자릅니다.
  4. `joinFactorScreens(canvases)`로 여러 장이면 자동으로 이어 붙입니다(§2.1.3). 메시지를 progress에 표시하고 연결 미리보기를 붙입니다.
  5. `recognizeFactorImages(joined ? [joined] : canvases, {columns, signal, onProgress})`
  6. 기존 draft row 가운데 **OCR이 아닌 것**(`origin!=='ocr'`이면서 sources가 "사진 "으로 시작하지 않음)만 남깁니다. 여기에 새 OCR row(`suggestRecognizedName` 적용, `origin:'ocr'`)를 더해 `mergeFactors`합니다.
  7. 메시지 "… · 인식 후보 N종 / 이름 중복 D건. 말미 기호는 로컬 명칭 후보로 보정하며 확정하지 않습니다. 인식 누락·별 수를 원본과 대조하세요."
  8. 취소 시 "인식을 취소했습니다. 기존 목록은 유지됩니다."
- **저장** (`#factor-save`):
  - name과 complete를 반영하고 `imageSettings={crop, columns, receiptCrops}`를 기록합니다.
  - `factors`를 `mergeFactors`로 정규화합니다.
  - 이름이 비었으면 "개체 이름을 입력하세요."
  - 갱신된 model 전체를 `validateFactorState`로 검사합니다. 실패 시 "입력 길이·개수, 별 수와 사진 자르기 영역을 확인하세요."
  - `mediaLoaded`이면 `factor-images:id`, `factor-composite:id`를 씁니다.
  - upsert → `persist()`(`state.factorEvaluation=model`; `save()`가 `profile` 키에 기록) → `DRAFT_KEY=null` → 비교 선택에 추가 → "개체와 평가 기준을 로컬 저장했습니다."
- **삭제**: confirm "이 개체와 사진을 삭제할까요?" → `factor-images:id=[]`, `factor-composite:id=null`로 덮어씁니다. 키를 지우지 않습니다.
- 기존 개체를 열면 `read('factor-images:id')`, `read('factor-composite:id')`를 불러와 `addFiles` 합니다. 실패 시 "원본 사진을 불러오지 못했습니다. 인자 텍스트는 보존됩니다."
- factors 탭이 렌더될 때 `OPEN_DRAFT_KEY`가 true면 false로 되돌리고 `DRAFT_KEY` 스냅샷으로 편집기를 엽니다(영수증에서 복귀하는 흐름).

#### 1.4.1 인자 영수증 뷰 (factor-receipt-view.js)
- 툴바: "인자 검색"(search), "분류" 필터(전체 + categories 11종), "+ 인자" 버튼
- 캡션: "shown / total개" · "인자를 누르면 수정할 수 있습니다"
- 그리드 `.factor-receipt-grid`: **2열**로 게임의 인자 카드를 흉내 냅니다(CSS 그라디언트 카드, 하단 중앙에 금별 ★/빈별 ☆).
  - `data-tone`: 청인자 blue / 적인자 red / 녹인자 green / 그 외 white
  - 배지 `courseBadge`:
    - `courseFit.banned` → "금지"
    - 청·녹이 아니면서 `courseFit.valid===false` → "비유효"
  - 미확인이거나 충돌이면 우하단에 "?" 마크
  - title 속성에 `classified.reason`
- 정렬 `receiptRows`:
  1. 색 분류 순위(청 0, 적 1, 녹 2, 그 외 3)
  2. `position(image, row, column)` 순. OCR이 열 단위로 읽은 것을 좌→우 읽기 순서로 복원합니다.
  - position이 없으면 sources의 "사진 N · M열"에서 열별 카운터로 row를 추정합니다.
- 칩을 클릭하면 수정 다이얼로그가 열립니다:
  - 인자명(datalist), 별 수(미확인/1~3), 분류(자동(현재 분류)/수동), "이름·별 수 확인" 체크
  - 분류 사유, `mountFactorInformation`(도감 정보), 충돌이면 "별 수 충돌 a/b · 별 수를 다시 선택하세요.", 인식 원문
  - "수정 적용"과 "이 인자 삭제"
- 적용 규칙:
  - `reviewed = 체크 && validStars(stars)`
  - name·stars·category가 바뀌었거나 별 select를 건드렸으면 `conflict`와 `variants`를 삭제합니다.
  - conflict가 남아 있으면 `reviewed=false`
  - 적용 후 `onChange()`가 complete 체크를 해제합니다.

#### 1.4.2 인자/스킬 도감 (factor-information-view.js + skill-information.js)
- `loadFactorInformation()`: `factor-details`, `skill-details`, `skill-margins`를 불러와 `makeInformationIndex`로 `{factors: Map(name→entry), skills: Map(id→skill), definitions: Map(condName→def)}`를 만들고 캐시합니다.
- `openFactorEncyclopedia({event, style})`:
  - 검색(이름+힌트스킬+효과 문장), 분류 select(factor-details에 있는 category 목록)
  - "한국어 미제공 포함" 체크
  - 60개 단위 페이지 "이전/다음"
  - 개수 "N개 인자 · 자료 확인 {checkedAt}"
  - 항목 버튼 → `openInformationDialog`
- `informationMarkup`:
  - 인자 항목이 있으면: "인자 부여 효과" 목록(`factorEffectLines`), 획득 참고(`conditionHint`), 출처. 이어서 `hintSkillIds`의 스킬별 `skillMarkup`. 없으면 "스킬 힌트를 부여하는 인자가 아닙니다…"
  - 인자 항목이 없으면 같은 이름의 스킬을 찾습니다(inherited 우선 → rarity 1 → 첫 항목).
- `skillMarkup`:
  - 이름과 종류(계승형/진화형/본체 고유/일반 스킬), 설명
  - 필요 포인트: cost가 있으면 "N Pt (단독 기본 비용)". 없으면 rarity 3~6 비계승은 "직접 구입 대상 아님", 그 외 "미수집"
  - u-tools 마신차(`marginForSkill`): reference면 "X.XX마신 [일본판 참고값]" + 전제 문구(한신 잔디 2200m · 각질 · u-tools 기본 가정 · 합산 금지)
  - 분기(group)별 효과 줄, 지속시간, 재발동 간격(cd), 발동 조건, 사전 조건(자연어), 원문 조건 code
  - 금지 스킬이면 "이번 대회에서 해당 스킬 발동 무효"
  - 출처 링크(GameTora, 지속시간 근거)
- `installSkillInformation(root, {event, style})`는 다른 탭(recommendations.js)에서도 씁니다. `[data-skill-info]`나 `[data-factor-dictionary]`를 클릭하면 위 다이얼로그를 엽니다.

#### 1.4.3 평가 데이터 JSON (인자평가-백업.json)
- 내보내기: `exportFactorData(model, read, {includePhotos})` → Blob이 150MB를 넘으면 "사진 포함 백업이 150MB를 넘습니다. 사진 포함을 해제하고 JSON을 저장하세요." → 파일명 **`인자평가-백업.json`**
- 가져오기:
  - 파일 150MB 초과 → "평가 백업은 150MB 이내로 나누어 저장하세요."
  - `importFactorData`가 **모든 개체 ID를 새 UUID로 재발급**합니다. 기존 개체에 append합니다(합계 200 초과면 "개체는 최대 200개입니다.").
  - 미디어를 새 id 키로 기록합니다.
  - `criteria / eventId / style / customEvent`는 **백업 값으로 덮어씁니다**.
  - "기존 개체를 보존하고 새 ID로 가져왔습니다. 평가 기준은 백업 기준을 적용했습니다."

---

## 2. 알고리즘

### 2.1 OCR · 이미지 처리 파이프라인

#### 2.1.1 공통: tesseract.js 로딩
- 동적 `<script src="./vendor/factor-ocr/tesseract.min.js">`로 `globalThis.Tesseract`를 씁니다. 로더 코드가 `factor-recognition.js`(`loadOCR`)와 `skill-budget-ocr.js`에 **중복**되어 있습니다. 로딩 promise도 따로 캐시하므로 같은 스크립트가 두 번 주입될 수 있습니다(globalThis 검사로 일부 방어).
- `T.createWorker("kor", 1 /*OEM LSTM*/, {workerPath: base+"worker.min.js", corePath: base, langPath: base, gzip:false, workerBlobURL:false, logger})`
- logger → `onProgress("{status} {pct}%")`
- **인식 1회마다 worker를 만들고 terminate**합니다. 매번 traineddata를 로드하고 초기화하는 비용이 듭니다.
- 기본 파라미터: `tessedit_pageseg_mode: "11"`(sparse text), `preserve_interword_spaces: "1"`

#### 2.1.2 스킬 구입장 OCR (`readPurchasePhotos`)
- **전처리가 없습니다.** 원본 File을 그대로 `worker.recognize(file)`에 넘깁니다(PSM 11). 결과 `data.text`를 사진별로 배열에 담습니다.
- 진행 표시 "사진 i/N 인식 중"
- 텍스트 해석은 `parsePurchaseText` (§2.5.1)

#### 2.1.3 인자 OCR (`factor-recognition.js`)
**(a) 영역 자르기 `cropImage(bitmap, crop, width=1000)`**
- crop %로 원본 사각형을 계산합니다. 60px 미만 → "자르기 후 목록 영역이 너무 작습니다."
- `scale = min(width/w, 2, 12000/h)`: 폭 1000 기준, 최대 2배 업스케일, 최대 높이 12000
- canvas에 drawImage 합니다.

**(b) 원본 화면 자동 감지 `isOriginalDetailScreen(w, h, rgb)`**
- `|h/w − 2340/1080| < 0.03`, `G > 1.15R`, `G > 1.5B`. (0.5w, 0.14h) 픽셀이 초록 헤더인지 봅니다.
- 맞으면 `originalFactorCrop()`을 씁니다: top 1080/2340, bottom 465/2340, left 195/1080, right 65/1080.

**(c) 여러 장 이어 붙이기 `joinFactorScreens(canvases)`**
- 1장이면 "단일 사진 · 겹침 검사 없음"
- 각 canvas를 폭 320 grayscale로 만든 뒤 `orderScreens`(§2.2)
- 실패하면 `canvas:null`과 메시지를 돌려줍니다. 이 경우 "사진별로 인식하며 같은 개체 안에서 이름 중복을 검사합니다."
- 성공하면 폭 1000으로 세로 연결합니다. 두 번째 사진부터 `cut = overlap · c.height / sample.height`만큼 위를 잘라냅니다. 총 높이가 16000을 넘으면 연결하지 않습니다.
- 메시지 "기존 겹침 검사 사용 · N장 연결 · 동일 사진 k장 제외. 경계 확인 필요"
- receipts.js와 달리 정밀 재매칭(원본 해상도)이 **없습니다**. 320px 샘플의 shift를 비례 환산하므로 1000px 기준으로 약 ±3px 오차가 납니다.

**(d) `recognizeFactorImages(canvases, {columns, onProgress, signal, strictPanels})`**
- `strictPanels`이면 `detectIndividualPanels`로 가로로 나뉜 다중 개체를 감지해 거부합니다. **현재 호출부에서 strictPanels를 쓰지 않으므로 사실상 dead code입니다.**
  - 판정 기준: 열 단위로 흰색(≥250) 비율 97% 이상이고 폭이 ≥max(6, 0.7%w)이면 gap입니다. gap 사이 패널 폭은 ≥max(90, 12%w)여야 합니다. 각 패널의 16%와 66% 위치에서 18% 폭 띠에 금색 band가 3개 이상이면 2열 패널로 봅니다.
- 이미지 × 열(columns) 루프. canvas를 `width/columns`로 세로 분할합니다.
- **금색 픽셀 판정 (별 strip)**: `r>180 && g>100 && r>g+10 && r−b>70 && g−b>35`
- `factorStarBands(col)`: x 32%~68% 구간에서 행마다 금색 픽셀이 3개 이상이면 band입니다. 2px 넘게 끊기면 band를 종료합니다. 높이가 `max(5, 1.8%·w)` 이상이고 `14%·w` 미만인 band만 인정합니다. 인자 카드 이름 아래 중앙의 별 줄을 찾는 것입니다.
- **모드 A — 카드 단위 (columns==2이고 band≥3)**: PSM 7(single line)로 바꿉니다. band마다:
  1. 이름 영역: `y = band.top − 13%·colW`부터 `band.top − 3`까지(높이 8 미만이면 skip), `x = 12%~95%`(w=83%)
  2. 배경색 샘플: (90% x, 이름 영역 중간 y) 1픽셀. `max−min > 65`(채도 높음 = 청/적/녹 카드)이면 `whiteText=true`
  3. 이진화 `factorNamePixels`:
     - whiteText: `r,g,b > 225` → 검정 잉크
     - 그 외(흰/회색 카드의 갈색 글씨): `r<205 && g<155 && b<145 && r>1.15g` → 잉크
     - 나머지는 흰색
  4. 2배 확대하고 10px 흰 여백을 붙여 recognize → `text.trim()`
  5. 별 수 `countStripStars(band ±3px)`: x 25%~80% 구간에서 열마다 금색 픽셀이 2개 이상인 run을 셉니다. run 폭은 4 이상, run 수는 1~3, 각 run 폭은 17%·w 미만이어야 합니다. 조건을 벗어나면 null입니다.
  6. `colorCategory = detectFactorColor(bg)`:
     - `b>r+25 && g>r+10` → 청인자
     - `r>g+25 && b>g+5` → 적인자
     - `g>r+10 && g>b+35` → 녹인자
  7. row `{id: uuid, name: text||"이름 미인식", stars, reviewed:false, confidence, raw, sources:["사진 i · c열"], position:{image, column, row}, colorCategory, starMethod:"카드 별 영역 색상 후보"}`
  
  끝나면 PSM 11로 복원합니다.
- columns==2인데 band가 0개면 raw에 "별 영역 없음 · 습득 스킬 또는 영역 확인 필요"를 남기고 skip합니다(습득 스킬 화면 오인 방지).
- **모드 B — 블록 OCR (1열 또는 band 1~2)**:
  1. 금별 마스킹: `r>160 && g>100 && r>1.3b && g>1.2b && r−g<135`인 픽셀을 흰색으로 칠합니다. 별 아이콘이 글자로 읽히는 것을 막습니다.
  2. PSM 11로 `recognize(canvas, {}, {text:true, blocks:true})`. blocks → paragraphs → lines를 평탄화하고 y0로 정렬합니다.
  3. 한글이나 라틴 문자가 있는 line마다 `parseText(line)`(말미 별 표기 파싱)
  4. 별 영역: `y0−3`부터 다음 텍스트 line의 y0까지(없으면 `y1 + max(35, 2·lineH)`), 높이 최대 140
  5. `countGoldStars(region)`:
     - 같은 금색 판정으로 mask를 만들고, 4-연결 flood fill(스택)로 컴포넌트를 찾습니다.
     - 컴포넌트 조건: w,h ≥ 6, `w ≤ 1.1·regionH`, `h ≤ 0.9·regionH`, `0.55 < w/h < 1.8`, fill ratio > 0.2
     - 후보 1~3개, 첫 후보와 y 차이와 h 차이가 각각 0.4h 이내여야 합니다. 아니면 null입니다.
  6. 텍스트 별과 색상 별이 모두 있고 다르면 `conflict:true, variants:[text, gold], stars:null`. 아니면 `stars = textStars || gold`
  7. `starMethod`: gold가 있으면 "색상 후보", 아니면 "OCR 문자"
- 최종 검사: 별이 있는 row가 하나도 없으면 오류 "별 수가 표시된 인자 목록을 찾지 못했습니다. 습득 스킬 화면은 인자로 등록할 수 없습니다. 계승 탭의 인자 목록을 잘라 입력하세요."
- 취소: `signal` abort → `worker.terminate()`. 루프마다 `aborted`를 검사해 "인식을 취소했습니다."를 던집니다. finally에서 terminate합니다.
- 반환 `{rows, raw}`

**(e) 후처리 `suggestRecognizedName(row, catalog)`**
- 정확히 일치하면 "로컬 명칭 일치"
- 아니면 말미의 `[;:,@.ㅇ0O]+`를 제거하고 다시 찾습니다. 찾으면 "말미 기호 보정 후보 · 원본 대조 필요"
- 이름은 카탈로그 정식명으로 교체하고 `reviewed:false`

### 2.2 영수증 겹침 매칭 (receipt-matcher.js)
입력은 같은 폭으로 리샘플한 grayscale `{width, height, data}`입니다.

**`matchOverlap(a, b, range?)`**: a가 위, b가 아래 사진입니다. `a[y+shift] ≈ b[y]`가 되는 shift를 찾습니다.
- 폭이 다르면 `{ok:false, reason:"width"}`
- 최소 겹침 `min = max(40, ceil(0.2·min(hA, hB)))`
- shift 범위: `range.min ?? 24`부터 `min(hA − min, range.max ?? ∞)`까지
- shift마다:
  - `overlap = min(hA − shift, hB)`. `overlap ≥ hB − 24`면 skip (b가 a 안에 거의 포함되는 경우 = 스크롤 거의 없음)
  - y를 2px, x를 2px 간격으로 샘플링합니다. 고정 UI나 열 경계를 피하려고 다음 x 구간은 **제외**합니다: `x < 10%w`, `46%w < x < 60%w`(2열 목록 사이 간격), `x > 94%w`
  - **에지 픽셀만 사용**: 수평 gradient `|p[x+1] − p[x−1]|`가 a나 b 중 하나에서 24 이상인 픽셀만 봅니다. 평평한 배경에서 생기는 거짓 일치를 막습니다.
  - error 누적 = `|a − b|`, count++, 세로 4등분 band 카운트, 사용한 y 집합
  - 신뢰 조건(하나라도 실패하면 skip):
    - `count ≥ overlap·w·0.004`
    - 4개 band 가운데 3개 이상이 각각 count의 8% 이상
    - 고유 행 수 ≥ `overlap·0.08`
  - `scores.push({shift, overlap, error: error/count})` (평균 절대 오차)
- 오차가 가장 작은 `best`. `best.error > 18`이면 `no-overlap`
- **모호성 검사**: shift 차이가 6 넘는 다른 후보의 error가 `max(24, 1.8·best.error)`보다 작으면 `ambiguous`(반복 무늬)
- 성공 `{ok:true, shift, overlap, error}`

**`checkSequencePair(a, b)`**:
- 정방향과 역방향이 모두 OK → ambiguous
- 정방향만 OK → 성공
- 역방향만 OK → `reverse`

**`orderScreens(samples)`**:
1. **동일 사진 제거**: 크기가 같고 3픽셀 간격 평균 절대차가 0.5 미만이면 `duplicates`에 `{index, sameAs}`로 넣습니다.
2. 고유 사진 수가 2 미만 → "서로 다른 연속 사진이 2장 이상 필요합니다." / 10 초과 → "한 번에 최대 10장의 연속 사진을 처리하세요."
3. 모든 순서쌍 (a, b)에 `matchOverlap`을 돌려 성공하면 유향 간선 `a→b`를 만듭니다(n·(n−1)회).
4. DFS로 **해밀턴 경로**를 찾습니다. 경로를 2개 찾으면 즉시 중단합니다(유일성 검사).
5. 경로가 정확히 1개가 아니면 실패합니다.
   - 0개 → "모든 사진을 잇는 공통 구간이 없습니다."
   - 2개 이상 → "연결 순서가 여러 개여서 확정할 수 없습니다."
   - `unconnected` = 어떤 간선에도 없는 사진(없으면 전체)
6. 성공 `{ok, order, matches[i] = edge(order[i]→order[i+1]), duplicates}`

복잡도: 쌍마다 O(H · (H/2)·(W/2)·…). 640폭이면 쌍당 수천만~1억 연산이고, 10장이면 90쌍입니다. 전부 **메인 스레드에서 동기 실행**합니다.

### 2.3 인자 평가 엔진 (factor-engine.js)

**상수**
- `colorCategories = ["청인자","적인자","녹인자"]`
- `categories = [...color, "경기장","스킬","시나리오","각성","유전자","히든","기타","미분류"]` (11종)
- `normalizeName`: NFKC → 공백과 `·・` 제거 → `◯→○` → 소문자
- `validStars(n)`: 정수 1~3

**`parseText(text, {source="수동 입력", reviewed=false})`**
- 줄마다 말미 정규식 `/(?:[★☆*]\s*([1-3])|([1-3])\s*(?:성|[★☆])|([★*]{1,3})|\s+([1-3]))\s*$/`를 적용합니다. 받는 형식은 `★2`, `2성`, `2★`, `★★★`/`***`, `공백2`입니다.
- 결과 `{id: source+":"+i, name, stars|null, reviewed: reviewed && validStars, sources:[source], raw}`

**`mergeFactors(rows, catalog)`**: **한 개체 안에서만** 중복을 제거합니다.
- 키는 카탈로그 정식명(없으면 trim한 이름)의 normalize입니다.
- 중복이면 sources를 합칩니다. 별 값(`variants`)이 2종 이상이면 `stars=null, variants, reviewed=false, conflict=true`. 아니면 `reviewed = 두 쪽 모두 true일 때만 true`
- `{factors, duplicates}`

**`aptitudeFit(name, event, style)`** (적인자/유전자용)
- 그룹 세 개:
  - 마장 [잔디, 더트] ↔ `event.ground`
  - 거리 [단, 마일, 중, 장] ↔ `distanceTypeId(distance)`: `<1600` 단 / `≤1800` 마일 / `≤2400` 중 / 그 이상 장
  - 각질 [도주, 선행, 선입, 추입] ↔ `style`
- 조건값이 없으면 `{valid:true, unknown:true, "… 조건 미확인"}`. 있으면 index가 일치할 때만 valid
- 해당 그룹에 이름이 없으면 `{valid:true, unknown:true, "적성 인자명 확인 필요"}`

**`factorCourseFit(row, catalog, event, style)`**
- category 우선순위: `row.category` → `row.colorCategory`(색 3종일 때만) → `known.category`
- 적인자 → aptitudeFit(name)
- 유전자이고 `known.aptitude`가 있으면 → aptitudeFit(known.aptitude)
- 스킬/녹인자이고 `known.skill`이 있으면 → `compatibility(skill, event, style)` (§2.6)
- 각성이고 `known.hintSkill`이 있으면 → 그 스킬의 compatibility (없으면 unknown)
- 그 외 null

**`classifyFactor(row, catalog, event, style)`**
- category:
  - 사용자 지정(categories에 포함)이면 그 값, evidence "사용자 선택 분류"
  - 아니면 colorCategory → known.category → "미분류"
- 기본값 `status="확인 필요"`, `reason="이름·별 수 및 개체 소속 확인 필요"`
- `reviewed && validStars && !conflict`일 때만 판정합니다:
  - 미분류 → reason "분류를 선택해 주세요 · 효과 데이터 확인 필요"
  - `courseFit.valid===false` → **"불일치"**. reason에 `mismatchReason`을 붙여 스킬 조건 문자열에 포함된 키(계절, 날씨, track_id, 거리, 각질, 마장, 경기장 상태, 방향)의 현재 선택값을 덧붙입니다.
  - known.skill → compatibility: invalid → 불일치, unknown → 확인 필요, 그 외 **"유효"**
  - courseFit.unknown → reason만 갱신
  - 사용자 분류 → 확인 필요 "사용자 분류 · 대회별 효과 데이터 미확인"
  - `verified && unconditional`(청인자 5종·적인자 10종) → 유효 "조건 없는 능력치 인자 · 계승 발동 보장 아님"
  - 그 외 `known.note || "효과·한섭 적용 확인 필요"`
- 반환에 `effect: factorEffect(known)`, `conditionHint`, `infoSources`(금지면 공식 금지 안내 링크 추가)가 붙습니다.
- `factorEffect`:
  - effectKind randomStats → "계승 시 무작위 능력치 상승 · 수치·발동 확률 미산정"
  - skillHint → "{hintSkill} 스킬 힌트 · 한섭 힌트 레벨 미검증"
  - stat, aptitude 도 각각 해당 문구
  - 그 외 skill.description이나 note

**`evaluateIndividual(individual, {catalog, event, style, criteria})`**: 핵심 평가 공식입니다.
- rows = mergeFactors 후 classify
- `summary[cat] = {types: 개수, stars: 유효 별 합, unknownStars: 별 미확인 개수}`
- `counts = {유효, 불일치, 확인 필요}`
- `skills` = category "스킬"이고 status "유효"인 row 수. **녹인자(고유 계승 스킬)는 포함하지 않습니다.**
- `hidden` = category "히든"이고 reviewed, validStars, !conflict인 row 수
- `uncertain` = status "확인 필요"인 row 수
- 판정 (`failed` / `pending` 플래그):
  1. 유효 스킬 < minSkills, 확인한 히든 < minHidden:
     - `possible`: 스킬이면 "확인 필요"인 스킬·미분류 row 수. 히든이면 미분류이거나 (히든인데 미확인/별없음/충돌인) row 수
     - `actual + possible ≥ min` 또는 `!complete`이면 pending("미확인 항목 검토 필요"), 아니면 failed("미달")
     - 사유 "유효 스킬 a/m종 · …"
  2. 필수 인자(`criteria.required`의 이름은 카탈로그 정식명으로 해석)마다:
     - 없음: 미완료이거나 미확인/미분류가 있으면 pending, 아니면 failed. 사유 "필수 X n★ 이상 · 없음"
     - 미확인/별없음/충돌 → pending "인식 확인 필요"
     - 별 부족이거나 불일치 → failed "별 수 부족 | reason"
     - 확인 필요 → pending
  3. `!complete` → pending "전체 목록·개체 소속 확인 전"
  4. `uncertain > 0` → pending "인식·효과 확인 필요 n종"
  5. rows가 0개 → pending "등록된 인자 없음"
  6. `event.status !== "confirmed"` → pending "예상 대회 조건 · 확정 공지 확인 필요"
- `status = failed ? "미달" : pending ? "확인 필요" : "통과"`. 사유가 없으면 ["저장한 기준 충족"]
- **주의**: uncertain이 하나라도 있으면 통과가 불가능합니다. 모든 row를 확인하고 조건이 확정되어야 통과입니다.

**`compareIndividuals(evaluations)`**
- 인자 이름별로 `values[evaluationId] = {stars, status, reviewed, conflict}`
- group:
  - 평가가 2개 이상이고 모든 개체에 있음 → "모두 공통"
  - 1개 개체에만 있음 → "개체 단독"
  - 그 외 "일부 공통"
- 정렬: 그룹 순서 → `localeCompare(ko)`

**검증 `validateFactorState(s)`** (스키마 제약):
- `undefined`는 허용합니다(아직 미사용).
- `version===1`, individuals 200개 이하
- criteria: `minSkills/minHidden`은 정수 0~999, required 100개 이하(이름 1~200자, stars 1~3)
- `eventId`는 string, `style`은 "1"~"4"
- customEvent:
  - trackName 50자 이하, distance 정수 100~10000, ground 1|2, status confirmed|estimated
  - season null|1~5, weather null|1~4, condition null|1~4, turn null|1~3
  - track은 null 또는 1 이상의 정수, banned는 string[]
- individual:
  - id string 고유, name 200자 이하, complete boolean, factors 2000개 이하
  - imageSettings는 undefined 또는 `{crop: validFactorCrop, columns 1|2, receiptCrops ≤10 각각 valid}`
- `validFactorCrop`: 각 변이 0~90 유한수, `top+bottom<100`, `left+right<100`
- factor:
  - name string 200자 이하, stars null|1~3, reviewed boolean
  - category는 categories 중 하나, evidence string, sources string[], variants (null|1~3)[]

### 2.4 카탈로그 구성 `makeCatalog(skills, extra)`
1. skills.json에서 `localized`이고 (`factorEligible` 또는 `inherited`)이며 이름이 "×"로 끝나지 않는 스킬을 넣습니다. 키는 normalizeName이고 먼저 들어온 것이 우선입니다.
   - inherited → category 녹인자, evidence "로컬 고유 계승 스킬명 대조 · 일반 백인자 아님"
   - 그 외 → 스킬, evidence "로컬 스킬 도감 · GameTora 조건 데이터"
   - `verified:true`
2. extra 엔트리(factor-details의 localized 항목, factor-catalog.entries, raceNames → 경기장)는 같은 키가 있으면 **merge 후 덮어씁니다**.
3. 하드코딩한 청인자 5종(스피드, 스태미나, 파워, 근성, 지능)과 적인자 10종(잔디, 더트, 단거리, 마일, 중거리, 장거리, 도주, 선행, 선입, 추입)을 `verified:true, unconditional:true`로 덮어씁니다.
4. **접미사 없는 별칭**: 이름 끝의 ○/◎를 뗀 base 키가 맵에 없으면 base 키 아래 ○ 형태를 모읍니다. 정확히 1개면 base 키를 그 ○ 항목에 연결합니다. 예: OCR이 "○"를 놓친 경우 대비.

### 2.5 스킬 구입장 엔진 (skill-budget-engine.js)

#### 2.5.1 텍스트 해석 `parsePurchaseText(text, skills)`
- `normalizeSkillName`: NFKC, 공백과 `·ㆍ` 제거, `◯〇→○`, 소문자
- 줄마다:
  - normalize한 줄에 **부분 문자열로 포함되는** 스킬명(정규화 길이 3 이상)을 모두 찾습니다. 그중 **가장 긴 이름**만 남깁니다(예: "코너 회복○"이 "회복○"보다 우선).
  - 뒤따르는 최대 3줄을 tail로 모읍니다. 다른 스킬명이 나오면 멈춥니다.
  - 힌트 레벨 정규식: `(?:힌트\s*(?:레벨|렙|Lv\.?)?|ヒント\s*(?:Lv\.?)?|Lv\.?)\s*[:：]?\s*([0-5])(?!\d)` (블록 전체 대상)
  - 비용: 줄에서 스킬명과 힌트 표기를 지운 suffix의 말미 `(\d{1,4})\s*(pt|ポイント|포인트)?$`. 없으면 tail 줄 가운데 숫자만 있는 줄
  - row `{id: 일치가 1개일 때만 id 아니면 "", name, cost, screenCost: cost, hintLevel, reviewed:false, owned:false, required: 단일일치 && defaultPurchaseRequired, raw: block}`
- 주석: "OCR suggestions deliberately require review. Never substitute a catalog list price."

#### 2.5.2 비용 계산
- `hintCost(base, level, discount) = floor(base · (100 − [0,10,20,30,35,40][level] − discount) / 100)`. level은 0~5 정수, discount는 0, 4, 10 중 하나여야 합니다. 그 밖에는 null입니다.
- `costCheck(row, base, discount)`:
  - expected = hintCost
  - status: "미확인" / "힌트로 계산 · 화면 비용 미확인" / "힌트·화면 비용 일치" / "불일치 · 힌트/할인/하위 비용 확인"
  - conflict 플래그
- 상위 스킬(◎, 금스킬)의 화면 비용에는 아직 사지 않은 하위 스킬 비용이 합산될 수 있습니다. 그래서 `lowerSkillPointMap`이 있는 스킬은 자동 비용 채우기를 하지 않습니다.

#### 2.5.3 가치(마신차) 계산 `preparePurchases(rows, skills, marginData, event, style)`
- `family = families(skills)`: 각 스킬의 `{id, ...versions, ...parents}` 집합을 4 pass 전이 폐쇄로 합칩니다(recommendation-engine). `group` = 계열 id들을 정렬해 ","로 연결한 문자열
- owned 기준 집합 = `owned && reviewed`이고 존재하는 스킬
- 미습득 row마다:
  - `fit = compatibility(skill, event, style)`
  - `margin = marginForSkill(skill, {marginData}, event, style)`:
    - 금지 스킬 → banned
    - `event.track/distance/ground/turn`이 marginData.course(한신 10009 / 2200 / 잔디 / 우)와 하나라도 다름 → "different-course"
    - `rows.find(skillId && style)` 있음 → reference(lengths), 없음 → missing
  - reason 우선순위:
    1. "스킬 이름 선택 필요"
    2. "이름·총비용 확인 필요"(미 reviewed)
    3. "총 구입 비용 확인 필요"(cost가 정수 0~20000이 아님)
    4. fit.reason(조건 불일치)
    5. margin.message
    6. 이어서 확인: "중복 입력" / "습득한 같은 계열 스킬 확인 필요"(owned이지만 미확인) / "이미 습득한 스킬" / "습득한 하위 스킬의 마신차 미확인"
  - `value = max(0, margin.lengths − max(습득한 같은 계열의 reference lengths, 0))`. **증분 가치**입니다.
  - `unvaluedRequired = required && margin이 reference가 아님`. 이때 reason이 margin.message였다면 reason을 지웁니다. 필수인데 값이 없으면 비용만 확보합니다.
  - `ratio = fit.valid && value!==null && cost>0 ? value/cost : null`
  - `referenceRatio`는 fit과 관계없이 계산합니다(상세 화면 참고용).
  - `conditionValid`, `conditionNote`

#### 2.5.4 최적화 `optimizePurchases(rows, budget)`: **Multiple-choice knapsack DP** (탐욕법이 아님)
1. budget은 정수 0~20000. 아니면 "보유 Pt는 0~20,000 사이 정수로 입력하세요."
2. required인데 reason이 있으면 → "필수 스킬 확인: 이름 · 사유"
3. 후보: `!reason && (value가 유한 || unvaluedRequired)`. group(계열)별로 묶습니다.
4. `requiredCost`(reason 없는 required의 합) > budget → "필수 구매 X Pt · 보유 Y Pt · Z Pt 부족합니다."
5. `dp: Map<cost, {value, items}>`, 초기값 `{0: {0, []}}`
6. 그룹마다:
   - required가 2개 이상 → "같은 스킬 계열은 최종 단계 하나만 필수로 지정하세요."
   - options = required가 있으면 [그 required 하나](선택 강제), 없으면 [null(선택 안 함), ...group]
   - 다음 dp: 비용 c ≤ budget인 상태 가운데 같은 c에서 value가 최대인 것만 유지
7. dp가 비면 → "필수 스킬의 총 구입 비용이 보유 Pt를 초과합니다."
8. 해: value 내림차순, 같으면 비용 오름차순의 첫 항목 → `{value, items, cost, remaining, excluded: reason이 있는 row}`

복잡도는 O(그룹 수 × 상태 수(≤20001) × 그룹 크기)입니다. 상태를 Map으로 두므로 희소합니다.

#### 2.5.5 정렬 `sortPurchases(rows, mode, direction)`
- field: hint → hintLevel, cost → cost, 그 외 ratio
- 유한값을 먼저 두고 방향에 따라 정렬합니다. 같으면 원래 index 순서를 유지합니다(안정 정렬).

### 2.6 스킬 조건 적합성 `compatibility(skill, event, style)` (recommendation-engine.js, 공용)
- `isSkillBanned` → `{valid:false, banned:true, reason:"대회 금지 스킬"}`
- `contextFor(event, style)`:
  - `ground_type`, `distance_type`(distanceTypeId), `course_distance`, `track_id`, `rotation`, `season`, `weather`, `ground_condition`, `running_style = Number(style)`
  - `basis_distance = distance % 400 === 0 ? 1 : 0`
- `skill.conditions`가 비어 있으면 → `{valid:true, unknown:true, "조건 데이터 미확인"}`
- conditionGroups마다 `precondition × condition`의 분기(`@` = OR)와 항(`&` = AND)을 평가합니다:
  - 항 정규식 `key op number`. 파싱 불가이거나 ctx 값이 null이면 unknown이고 통과로 취급합니다.
  - 정적 키는 ctx와 비교합니다. 동적 키(phase, order 등)는 ctx에 없으므로 unknown으로 남습니다.
- 가능한 분기가 1개 이상이면 valid
  - 모든 분기에 unknown이 있으면 unknown "정적 조건 통과 · 순위·발동·미확인 조건 확인 필요"
  - 아니면 "마장·각질 정적 조건 일치"
  - 분기가 없으면 "마장 또는 각질 조건 불일치"
- 각질이 `escape`이면 `Number("escape")=NaN`이 됩니다. running_style 조건이 모두 실패하고, margin도 missing입니다.

### 2.7 이벤트 규칙 (event-rules.js)
- `normalizeRuleSkill`: NFKC, 공백과 `·・･` 제거, 소문자
- `applyEventOverrides(event, overrides)`: overrides가 있으면 `{...event, ...overrides, banned: event.banned, banPolicy: event.banPolicy}`. 사용자는 금지 목록을 바꿀 수 없습니다.
- `isSkillBanned(skill, event)`:
  1. 이름이 `event.banned`에 없음 → false
  2. `banPolicy.exemptOriginalUniqueAndEvolution`이고 비계승이며 rarity가 3, 4, 5, 6 중 하나 → false. 본체 고유·진화 스킬은 면제됩니다.
  3. 이름이 `banPolicy.inheritedOnly`에 있음 → `skill.inherited === true`일 때만 금지
  4. 그 외 → true
- 예: cm39 "디버프 없음" 정책은 banned 55종에 inheritedOnly 5종(당신을・뒤쫓아서, 최상이어라, Adventure of 564, Drain for rose, Spooky-Scary-Happy)입니다.

### 2.8 스킬 정보 해석 (skill-information.js)
- `effectTypes` 표(type → [라벨, 스케일, 단위]):
  - 1~5 능력치 (/10000)
  - 8 시야 m
  - 9 지구력 회복 (/100 → %)
  - 10 출발 지연 배율
  - 13 흥분 시간
  - 14 출발 지연 추가
  - 21 현재 속도
  - 22 즉시 속도
  - 27 목표 속도 m/s
  - 28 횡이동
  - 29 흥분 확률
  - 31 가속 m/s²
  - 32 모든 기초 능력
  - 35 중앙 이동
  - 37 레어 스킬 발동
  - 38 디버프 무효
  - 41 강제 발동
  - 42 지속 배율
  - 48 종반 특수 속도
  - 49 특수 연계
  - 50 특수 지속 보정
  
  35, 48, 49, 50과 미등록 type(501~503 등)은 "특수 효과 N · 수치 해석 미확인". `value_scale`이 있으면 "조건별 계수 보정 있음", `target`이 있으면 "범위 효과"를 붙입니다.
- `skillDuration(base_time, distance)`:
  - −1 → "패시브 / 상시"
  - 0 → "즉시"
  - 그 외 `base = base_time/10000`초, `scaled = base · distance/1000`
- `conditionText(expr, definitions)`:
  - `@` → " 또는 " (각 분기에 괄호), `&` → " · "
  - 키는 `labels`(약 60개) 또는 definitions의 desc로 바꿉니다.
  - 값은 `values` 매핑(phase, distance_type, ground_type, ground_condition, rotation, running_style, season, weather)으로 바꿉니다.
  - 연산자: `==`→`=`, `!=`→`≠`, `>=`→`≥`, `<=`→`≤`
- `factorEffectLines(factor, index)`: `rawEffects[{type, value_1[], value_2[]}]`를 해석합니다.
  - statNames 1~7, 61~65 → "스피드 +a / b …" (7은 "중 하나의 능력치")
  - aptitudes 11, 12, 21~24, 31~34 → "잔디 적성 +n단계 후보"
  - 41, 51 → 스킬 힌트 "스킬명 · 힌트 Lv a / b 후보"
  - 그 외 "특수 인자 효과 N"

---

## 3. 데이터 모델

### 3.1 data/skill-details.json (1.4MB)
```jsonc
{
  "version": 1, "checkedAt": "2026-10-28",
  "source": "https://gametora.com/ko/umamusume/skills",
  "sourceData": "https://gametora.com/data/umamusume/skills.<hash>.json",
  "durationSource": "https://umamusu.wiki/Game%3AMechanics#Skill_Duration",
  "notes": ["기본 지속시간과 거리 보정 시간을 구분합니다…", "포인트는 스킬 단독 기본 비용이며 하위 스킬 누적·힌트 할인 전입니다.", "유효 마신차는 … 합산하지 않습니다."],
  "conditionDefinitions": [ // 145개
    {"name":"accumulatetime","desc":"The number of seconds since the race has started.","example":"accumulatetime>=5","example_meaning":"…","note":"","values":""}
  ],
  "skills": [ // 2220개 (rarity: 1=877, 2=353, 3=22, 4=22, 5=254, 6=692), cost 있음 1079개
    {
      "id":"900111","name":"정신일도 하사불성","japaneseName":"精神一到何事か成らざらん",
      "localized":true,"inherited":true,"rarity":1,
      "description":"최종 직선일 때 후방에서 추월하면 속도가 약간 상승한다",
      "cost":200,                       // 단독 기본 SP, null = 구입 불가/미수집
      "groups":[{                       // 분기(효과 그룹)
        "base_time":30000,              // ×1/10000초, -1 패시브, 0 즉시
        "precondition":"…",             // 선택(250개)
        "condition":"is_finalcorner==1&corner==0&change_order_onetime<0&order>=4",
        "cd":…, "time_scale":…,         // 선택
        "effects":[{"type":27,"value":1500 /*, target, target_details, value_scale, additional_activation */}]
      }],
      "source":"https://gametora.com/ko/umamusume/skills",
      "region":"GameTora 한섭 지역 덮어쓰기 우선 · 미제공 필드는 기본 원본",
      "status":"collected"
    }
  ]
}
```
사용처: skill-budget(기본 비용 `cost`, 회복 아이콘 판정), 도감 정보(`groups`, `conditionDefinitions`, `durationSource`).

### 3.2 data/skill-margins.json (428KB)
```jsonc
{
  "version":1,"checkedAt":"2026-10-28",
  "source":"https://<u-tools 일본 도메인>",
  "course":{"id":10906,"track":10009,"trackName":"한신","distance":2200,"ground":1,"turn":1}, // 단일 코스만
  "scope":"일본 u-tools의 코스·각질별 기본 가정 참고치. 한섭 스탯·패치·날씨·계절·출전 구성의 완전 일치를 보장하지 않음.",
  "assumptions":{"stats":"페이지에 세부 스탯 미제공","season":null,"weather":null,"condition":null,"unit":"마신","aggregation":"개별 스킬 참고값 · 단순 합산 금지"},
  "coverage":[ // 각질별 행 수: 1=441, 2=539, 3=522, 4=496
    {"style":"1","rows":441,"baseline":[[0,3,0],[0.564,16.83,5.596], … 18점]} // 기준 주행 곡선(추정: [시간s, 속도m/s, 위치m]) — 코드에서 미사용
  ],
  "rows":[ // 1998개, lengths 범위 0 ~ 3.055
    {"skillId":"900111","courseId":10906,"style":"1","lengths":0.347327325,
     "basePointCost":200,"lowerSkillPointMap":{},
     "source":"…/race/courses/10906/effects/runner"},   // runner=도주, leader=선행, betweener=선입, chaser=추입
    {"skillId":"203401","courseId":10906,"style":"1","lengths":2.49002415,"basePointCost":170,
     "lowerSkillPointMap":{"1":{"id":203402,"pt":170}}, … } // 하위 스킬 존재(623개)
  ]
}
```
- 조회 키는 `(skillId, style)`입니다. 코스가 다르면 전혀 쓰지 않습니다(값을 대입하지 않음).
- `basePointCost`는 코드에서 쓰지 않습니다. `lowerSkillPointMap`은 존재 여부만 확인해 자동 비용 채우기를 막는 데 씁니다.

### 3.3 data/skills.json (1.43MB, 이 범위에서 쓰는 필드)
```jsonc
{"source":"https://gametora.com/ko/umamusume/skills","collectedAt":"2026-10-26T…","comparisonSource":"…",
 "skills":[{ // 2220개, localized 1995
   "id":"200011","name":"시계(우) 방향◎","localized":true,"description":"…","rarity":1,"inherited":false,
   "versions":["200012","200013"],"parents":[],   // 계열(family) 구성
   "conditions":["rotation==1"],
   "conditionGroups":[{"precondition":"","condition":"rotation==1"}],
   "hint":[],"event":[],"category":null,"passive":true,
   "factorEligible":true,       // 백인자 대상 (568개), inherited 272개
   "scenarioEvidence":[]
 }],
 "supports":[…566], "characters":[…272]}  // 이 범위에선 미사용
```

### 3.4 data/events.json
```jsonc
{"checkedAt":"…","events":[
  {"id":"cm39","kind":"cm","name":"11월 챔피언스 미팅 CLASSIC","status":"confirmed","start":"2026-11-13","end":"2026-11-19",
   "trackName":"한신","track":10009,"distance":2200,"ground":1,"turn":1,"season":2,"weather":2,"condition":2,
   "source":"https://kakaogames…","banned":["혜안","전개 살피기", … 55],
   "banPolicy":{"name":"디버프 없음","source":"…","checkedAt":"2026-10-28",
     "inheritedOnly":["당신을・뒤쫓아서","최상이어라","Adventure of 564","Drain for rose","Spooky-Scary-Happy"],
     "exemptOriginalUniqueAndEvolution":true,"notice":"계승 스킬 5종 및 노말·레어 50종은 발동 무효. 본체 고유·진화 스킬은 제외."},
   "recommendedByStyle":{"3":["뒤처지기 방지","원 찬스","추월 확정 태세"]},"course":{…},"guide":"…","note":"…","guideNote":"…"},
  {"id":"loh12","kind":"loh","name":"다음 리그 오브 히어로스 (예상)","status":"estimated","track":10001,"trackName":"삿포로",
   "distance":2600,"ground":1,"turn":1,"season":2,"weather":null,"condition":null,"source":"…"}
]}
```
코드 enum: ground 1 잔디/2 더트, season 1~4 + 5 "봄(5)", weather 1 맑음/2 흐림/3 비/4 눈, condition 1 양호/2 다습/3 포화/4 불량, turn 1 우/2 좌/3 직선.

### 3.5 저장 레코드

**(a) 인자 평가 모델** (`profile.factorEvaluation`)
```jsonc
{
  "version": 1,
  "eventId": "cm39", "style": "2",
  "customEvent": {            // 선택. 원래 event 전체를 복사한 뒤 덮어쓴 값
    "trackName":"한신","track":10009,"distance":2200,"ground":1,
    "season":2,"weather":2,"condition":2,"turn":1,"status":"confirmed", "banned":[…], …
  },
  "criteria": {"minSkills": 3, "minHidden": 0, "required": [{"name":"가을 우마무스메○","stars":2}]},
  "individuals": [{
    "id":"uuid","name":"개체 1","complete":true,
    "imageSettings":{"crop":{"top":46.15,"bottom":19.87,"left":18.06,"right":6.02},"columns":2,
                     "receiptCrops":[{"top":…,"bottom":…,"left":…,"right":…}]},
    "factors":[{
      "id":"uuid","name":"스피드","stars":3,"reviewed":true,
      "sources":["사진 1 · 1열"],"raw":"스피드","confidence":91.2,
      "position":{"image":0,"column":0,"row":0},
      "colorCategory":"청인자","starMethod":"카드 별 영역 색상 후보",
      "origin":"ocr","nameMethod":"로컬 명칭 일치",
      "category":"스킬",            // 사용자 수동 분류(선택)
      "conflict":true,"variants":[2,3]   // 별 충돌 시
    }]
  }]
}
```

**(b) 임시 입력 스냅샷** (`factor-current-draft`): `newFactorDraft()`와 `snapshotNow()`
```jsonc
{"draft":{"id":"uuid","name":"새 개체","complete":false,"factors":[…]},
 "files":[File,…], "composite":{"file":File,"crop":{…},"sourceCount":3} | null,
 "crop":{"top":0,"bottom":0,"left":0,"right":0}, "columns":2, "receiptCrops":[…]?}
```
`returnFromReceipt(payload)`: `payload.context.snapshot`이 있으면 structuredClone하고, 없으면 `newFactorDraft(uuid, "영수증에서 가져온 개체")`로 만듭니다. 이어서 `files`, `composite`, `receiptCrops`를 교체합니다.

**(c) 영수증 작업공간** (`receipt-workspaces`)
```jsonc
{"active":"standalone" | "<draftId>",
 "workspaces":[["standalone",{"context":null,"entries":[{"file":File,"name":"a.png","top":48.7,"bottom":18.0,"left":2.78,"right":4.17}]}],
               ["<draftId>",{"context":{"snapshot":{…위 (b)…}},"entries":[…]}]]}
```

**(d) 스킬 구입장** (`skill-budget-v1`)
```jsonc
{"version":1,"budget":1200,"event":"cm39","style":"2","discount":0,"sort":"ratio","direction":"desc",
 "raw":"OCR 원문…",
 "rows":[{"id":"200011","name":"시계(우) 방향◎","cost":153,"screenCost":153,"hintLevel":3,
          "reviewed":true,"owned":false,"required":false,"requiredDefaultVersion":1,"raw":"시계(우) 방향◎ Lv3\n153"}]}
```

**(e) 스크린샷**: `screens` = `[File, Blob, …]` (메타데이터 없음)

### 3.6 미러에 없는 인자 데이터 (코드에서 역추론한 스키마)
**data/factor-catalog.json** (`extra`)
```jsonc
{"entries":[{"name":"…","category":"시나리오|각성|유전자|히든|기타|…","evidence":"…","verified":bool,
             "note":"…","aptitude":"마일"/*유전자*/,"hintSkill":"스킬명"/*각성*/,"conditionHint":"…",
             "effectKind":"randomStats|skillHint|stat|aptitude","stat":"…","sources":[{"title","url"}]}],
 "raceNames":["아리마 기념", …],     // GⅠ 레이스 인자 → category "경기장"
 "raceEvidence":"…", "notes":["분류 근거 문단", …]}
```
**data/factor-details.json**
```jsonc
{"checkedAt":"…","entries":[{"name":"…","category":"…","localized":true,
   "rawEffects":[{"type":41,"value_1":[skillId,…],"value_2":[hintLv,…]}],   // type: 1~7,61~65 능력치 / 11~34 적성 / 41,51 힌트
   "hintSkillIds":[…],"hintSkill":"…","conditionHint":"…","sources":[{"title","url"}], …}]}
```
주의: `makeCatalog`는 factor-details 엔트리를 카탈로그에 merge합니다. 그래서 `category`는 반드시 `categories` 11종 가운데 하나여야 합니다. 그렇지 않으면 `evaluateIndividual`의 `summary[r.category]`가 undefined가 되어 예외가 납니다.

### 3.7 백업 파일 포맷
**인자평가-백업.json** (`kind:"factor-evaluation-backup"`)
```jsonc
{"kind":"factor-evaluation-backup","version":1,"createdAt":"ISO","includesPhotos":true,
 "model":{…3.5(a)…},
 "media":[{"id":"<individualId>",
           "files":[{"name":"사진.png","type":"image/png","data":"<base64>"}],          // ≤10
           "composite":{"file":{"name":"인자-합성.png","type":"image/png","data":"…"},"crop":{…},"sourceCount":3} | null}]}
```
제한:
- 원본 한 장 48,000,000 bytes: 초과 시 "사진 한 장이 48MB를 넘습니다…"
- base64 64,000,000자, 정규식 `/^[A-Za-z0-9+/]*={0,2}$/` 그리고 길이 %4
- type은 png, jpeg, webp, gif, bmp만
- 파일명 300자 이하, media 200개 이하
- `includesPhotos`면 개체 수와 media 수가 같아야 하고, false면 media가 비어 있어야 합니다. 어기면 "사진 포함 범위가 일치하지 않습니다."
- composite.crop은 `validFactorCrop`을 통과해야 합니다.

오류 메시지: "지원하지 않는 평가 백업입니다.", "사진 연결 데이터 오류", "합성 사진 영역 오류", "가져온 개체 ID 충돌", "사진 백업 형식이 올바르지 않습니다."

**인자공방-스킬구입장.json**: `{"kind":"skill-budget-v1", ...draft}` (pretty print 2칸, 사진 제외)

**통합 프로필**: §0.5 (모든 IDB 키와 Blob 포함)

**영수증 PNG**: `영수증{N}.png`, 합성 전달 파일 `인자-합성.png`

---

## 4. 문제점 · 리팩토링 포인트

### 4.1 결합도
- `receipts.js`가 **모듈 전역 가변 상태**(`entries`, `workspaces`, `transferContext`, `activeRoot`, `handlers`)를 갖습니다. factors는 `setReceiptTransfer`를 직접 import하고, app.js는 `onEvaluate` 콜백과 `DRAFT_KEY`/`OPEN_DRAFT_KEY`를 섞어 탭 간 왕복을 구현합니다. 흐름이 "IDB에 쓰기 → 탭 버튼 `.click()` → 렌더러가 플래그 읽기"라서 추적하기 어렵습니다.
- 탭 전환에 DOM 클릭(`querySelector('[data-tab=…]').click()`)을 씁니다. 라우터가 없습니다.
- 취소와 정합성을 `document.body.dataset.view`, `root.factorToken`, MutationObserver로 대신합니다.
- `factor-engine.js`가 `recommendation-engine.js`(덱 추천 모듈)의 `compatibility`/`contextFor`에 의존합니다. `skill-budget-engine.js`도 `families`와 `compatibility`를 거기서 가져옵니다. 스킬 조건 평가는 독립 도메인 모듈이어야 합니다.
- `factor-evaluation.js`의 `editor()` 하나가 약 380줄 클로저입니다. 사진 관리, OCR, 분리, 저장, 삭제, paste가 한곳에 있습니다.
- HTML 문자열 템플릿과 innerHTML 재생성으로 그립니다. paint할 때마다 모든 리스너를 다시 연결합니다. `esc()`가 모든 파일에 복제되어 있습니다.

### 4.2 중복
| 중복 항목 | 위치 |
|---|---|
| Tesseract 로더와 createWorker 옵션 | `factor-recognition.loadOCR`, `skill-budget-ocr.readPurchasePhotos` |
| 1080×2340 원본 화면 감지 (픽셀 (0.5w, 0.14h) 초록 검사) | `factor-photo-layout.isOriginalDetailScreen`(허용오차 0.03), `receipts.addReceiptFiles` 인라인(허용오차 0.01) |
| crop preset 값 | `originalFactorCrop`(1080/465/195/65), receipts 자동 preset과 "상세 스킬" preset(1140/422/30/45). 자동 preset이 **스킬 목록 값**이라 인자 목록에는 맞지 않습니다 |
| grayscale 리샘플 | `receipts.sample()`(폭 640, 원본 좌표 포함), `factor-recognition.grayscale()`(폭 320) |
| 스크린 이어붙이기 | `receipts` 미리보기(정밀 재매칭, 헤더·푸터 보존), `joinFactorScreens`(정밀 매칭 없음, 폭 1000). 같은 orderScreens 위에 서로 다른 합성 로직 |
| 금색 픽셀 판정식 | `detectIndividualPanels`, `factorStarBands`, `countStripStars`에 같은 식. `countGoldStars`와 마스킹은 조금 다른 식 |
| 이름 정규화 | `normalizeName`(factor-engine), `normalizeRuleSkill`(event-rules) = `informationKey`, `normalizeSkillName`(budget). 제거하는 문자 집합이 조금씩 다릅니다 |
| 다이얼로그 생성 | `modal()`, receipt-view edit, information dialog, encyclopedia가 각자 `<dialog>`를 만듭니다 |
| base64 인코딩 | `factor-storage.encodeFile`(32KB chunk), `profile-backup.pack`(16KB chunk) |
| 대회와 각질 선택 UI | factors와 skillBudget이 각각 구현합니다(skillBudget만 escape 지원) |

### 4.3 버그와 불일치
- `renderFactorEvaluation` 빈 표 행: `'<tr><td colspan="${categories.length+4}">…'`가 작은따옴표 문자열이라 보간되지 않습니다.
- 영수증 안내 "새로고침하면 초기화됩니다" ↔ 실제로는 프로필 내보내기 때 저장한 `receipt-workspaces`가 시작할 때 복원됩니다. 오래된 작업이 되살아나고, 이후 변경은 저장되지 않습니다.
- 개체를 삭제할 때 `factor-images:id`/`factor-composite:id`에 `[]`/`null`을 써서 키가 남습니다. 통합 프로필에도 그대로 실립니다. 사진 분리, 임시 draft 초기화도 고아 키를 남길 수 있습니다.
- `evaluateIndividual`은 `summary[r.category]`가 존재한다고 가정합니다. 외부 데이터의 category가 enum에 없으면 크래시합니다.
- 스킬 구입장 각질 `escape`: `Number('escape')`가 NaN이라 각질 조건이 있는 스킬이 모두 "불일치"로 빠지고, margin도 missing입니다. UI 문구는 "마신차 미수집"만 알립니다.
- 마신차 데이터가 한신 2200 잔디 단일 코스뿐입니다. loh12(삿포로 2600) 등에서는 모든 value가 null이라 required 외에는 추천이 비어 있습니다. 결과 화면이 "현재 확인된 수치로 추천할 스킬이 없습니다."만 보여 원인을 알기 어렵습니다.
- `parsePurchaseText`는 줄마다 2220개 스킬을 `includes`로 전수 검사합니다. 한 줄에 스킬이 2개 있으면 가장 긴 것만 잡습니다.
- `factor-evaluation`의 `persist()`는 `state` 전체(profile)를 다시 씁니다. 평가 하나를 고쳐도 프로필 전체를 직렬화합니다.
- `detectIndividualPanels`(strictPanels)는 쓰이지 않는 코드입니다.
- skill-margins의 `coverage.baseline`과 `basePointCost`는 쓰이지 않습니다.
- `skill-budget.css`, `factor-catalog.json`, `factor-details.json`이 미러에 없습니다. 배포본에서도 없다면 해당 탭 스타일이나 기능이 깨집니다.

### 4.4 성능
- **tesseract.js와 `kor.traineddata`(비압축, 수십 MB)를 인식할 때마다 로드하고 초기화한 뒤 terminate합니다.** worker 풀이나 재사용이 없습니다. 모드 A에서는 band(인자)마다 `recognize`를 호출하고 PSM을 전환하므로 인자 30개면 30회 호출합니다.
- 겹침 매칭(`orderScreens`: 모든 쌍 × 모든 shift × 픽셀 샘플링), flood fill, getImageData가 **메인 스레드 동기 실행**입니다. 10장이면 수 초 동안 UI가 멈출 수 있습니다.
- receipts는 앱 시작 시 top-level await로 모든 작업 사진을 디코드합니다. factors는 편집기를 열 때 모든 사진을 디코드합니다.
- 스크린샷 보관함은 배열 전체를 다시 쓰고, 썸네일 없이 원본을 그대로 `<img>`로 표시합니다.
- skill-budget은 탭을 열 때마다 skills.json(1.4MB)과 skill-details.json(1.4MB)을 fetch합니다(HTTP 캐시에만 의존). factors는 모듈 캐시를 쓰지만 도감용으로 skill-details와 skill-margins를 따로 또 로드합니다.
- 통합 프로필과 평가 백업은 사진을 base64로 JSON에 인라인합니다. 크기가 33% 늘고, `JSON.stringify` 한 번에 수백 MB 문자열이 만들어질 수 있습니다.

### 4.5 재작성 시 모듈 구성 제안
```
core/
  storage/        IndexedDB 래퍼 (stores: profile, screenshots, factorIndividuals, factorMedia, receiptWorkspaces, skillBudget, drafts)
                  - 이미지 Blob은 별도 store + 레퍼런스 카운트/삭제 시 정리
  backup/         typed envelope(현 포맷 호환 reader) + 가능하면 ZIP(이미지 바이너리 그대로) writer
  text/normalize  단일 normalizeName(옵션별)
  ui/dialog, ui/escape(또는 프레임워크 템플릿)
domain/
  race/           Event 모델, applyEventOverrides, isSkillBanned, contextFor, distanceType
  skills/         compatibility(조건식 파서·평가 → AST로 1회 파싱 캐시), families, conditionText, effectLines, duration
  margins/        marginForSkill (코스 키별 다중 데이터셋 지원)
  factors/        catalog(makeCatalog), parseText, mergeFactors, classify, evaluateIndividual, compare, validate(zod 등 스키마)
  budget/         parsePurchaseText, hintCost/costCheck, preparePurchases, optimizePurchases(MCKP)
vision/ (Web Worker로 이동)
  preprocess      crop presets(화면 프로필 테이블: 해상도/비율 → 인자 목록·스킬 목록 영역), grayscale, gold mask
  stitch          matchOverlap / orderScreens / composeStrips (하나의 구현; coarse(320)→fine(원본) 2단계, 헤더·푸터 보존 옵션)
  factorDetect    starBands, stripStars, goldComponents, factorColor, namePixels
  ocr             OCR 서비스 싱글턴(worker 1개 lazy 생성·재사용, PSM 전환 API, 취소 지원), 언어 데이터 lazy 로드 + 캐시
features/
  screenshots/    갤러리(태그·메모·썸네일·라이트박스) + "보유 등록" 연동
  receipts/       상태를 store로(전역 변수 제거), factors와는 이벤트/라우터 파라미터로 연결
  factors/        목록·기준·비교 화면, 개체 편집기(사진 패널 / OCR 패널 / 영수증 칩 그리드 / 저장 패널 컴포넌트 분리), 도감
  skillBudget/
app/router        탭 라우팅(해시/히스토리), 탭 간 전달은 명시적 payload
```
핵심 원칙:
1. 이미지 처리와 OCR은 모두 Worker로 옮기고 OffscreenCanvas를 씁니다. 메인 스레드는 UI만 담당합니다.
2. 이어붙이기는 하나의 구현으로 통일하고, 인자 평가도 같은 합성 결과(정밀 매칭 포함)를 씁니다.
3. 화면 레이아웃 preset은 데이터 테이블로 관리합니다(1080×2340 외 비율 확장).
4. 평가 상태는 순수 함수(`evaluateIndividual`)로 유지해 단위 테스트를 쉽게 합니다. 현재 `createId`·`read` 주입 등 테스트를 고려한 흔적이 있습니다. category enum은 데이터 로드 시점에 검증합니다.
5. 저장은 엔티티 단위로 하고, 삭제할 때 미디어도 함께 정리합니다. 대용량 백업은 ZIP으로 저장하고 현 JSON 포맷은 import 호환만 유지합니다.
6. 마신차 데이터는 `(courseKey, style)` 다중 데이터셋을 지원하고, 데이터가 없을 때 이유를 결과 화면에 명확히 보여 줍니다.
7. 사용자 확인 단계(영역 확인 체크, reviewed, complete)는 이 앱의 핵심 UX입니다. "OCR 결과를 확정하지 않는다"는 원칙을 유지하되, 상태 머신으로 명시합니다(미확인 → 확인 → 저장).
