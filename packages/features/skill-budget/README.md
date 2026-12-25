# @uma/feature-skill-budget (T13, SPB)

스킬 포인트 구입장. 구입 화면 사진(기기 안 OCR)·글자·육성 도우미 힌트로 후보를 모으고, 현재 목표(`activeGoalProfile`)의 스킬 가치와 균형 규칙으로 보유 Pt를 배분한다. 계산은 `@uma/domain/budget`(순수 함수)이 한다.

## 공개

| 이름                                  | 형태                                                                                                                 | 설명                                                                                                                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| intent `skillBudget.importCandidates` | `{ hints: { skillId, hintLv }[], owned?, points?, mode?: 'merge'\|'replace', open? } => { added, updated, unknown }` | 육성 도우미(T15) → 구입 후보. `hintLv`는 누적 힌트 레벨(이벤트 "힌트 LV+n"의 합, 0~5). 힌트 행은 확인된 행으로 들어가고 비용은 힌트 Lv·상태 할인으로 계산된다. `open: false`면 화면을 바꾸지 않는다                                                          |
| `budgetPlan` (`./selectors`)          | `ReadonlySignal<BudgetPlanSummary \| null>`                                                                          | 현재 추천: `{ goalId, points, error, picks: { skillId, name, cost, why: 'required'\|'recovery'\|'acceleration'\|'guide'\|'value' }[], cost, remaining, balance, balanceMet, excluded }`. 스킬 데이터를 아직 불러오지 않았으면 null(intent를 보내면 불러온다) |

## 저장

- store `skill-budget.state`(v1): 보유 Pt, 상태 할인, 균형 규칙 사용, 후보 행(`requiredByUser`: 우선 구매를 직접 정했는지, 선택 항목). 사진은 저장하지 않는다.
- 백업: 앱 전체 백업 slice `skill-budget` + 화면의 JSON 백업(`인자공방-스킬구입장.json`, `kind: 'skill-budget-v1'`).

## 화면

추천 구입 목록(필수 → 균형 → 가치, 이유 배지), 남는 Pt, 균형 경고를 상시 보이고 전체 후보 표는 접어 둔다. 사진 OCR은 `@uma/workers/ocr`을 필요할 때만 불러온다.

공략(`@uma/domain/guides` `guideTargetsFor`)이 현재 목표에 맞으면 그 스킬 우선순위를 균형 다음 기준으로 쓴다.

| 밝게 1440                    | 어둡게 1440                 | 밝게 390                    | 어둡게 390                 | 밝게 360(후보 표)               | 어둡게 360(후보 표)            |
| ---------------------------- | --------------------------- | --------------------------- | -------------------------- | ------------------------------- | ------------------------------ |
| ![](docs/spb-1440-light.png) | ![](docs/spb-1440-dark.png) | ![](docs/spb-390-light.png) | ![](docs/spb-390-dark.png) | ![](docs/spb-360-light-all.png) | ![](docs/spb-360-dark-all.png) |
