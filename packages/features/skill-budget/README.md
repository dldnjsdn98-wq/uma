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

제목이 결론을 한 문장으로 말한다(`700 Pt로 스킬 4개를 사면 돼요`, 문장은 `view.ts`의 `headline`). 살 것을 말할 수 없으면 다음에 할 일을 말하고, 후보가 없거나 확인할 스킬이 있으면 큰 버튼 하나로 이어 준다. 그 아래 보유 Pt, 균형, 추천 구입 목록(필수 → 균형 → 가치, 이유 배지), 스킬 추가가 있고, 전체 후보·할인과 균형 규칙·계산 근거는 접힌 행이다. 사진 OCR은 `@uma/workers/ocr`을 필요할 때만 불러온다.

공략(`@uma/domain/guides` `guideTargetsFor`)이 현재 목표에 맞으면 그 스킬 우선순위를 균형 다음 기준으로 쓴다.

| 살 것이 있을 때                                                  | 어둡게                                                          | 확인할 스킬이 있을 때                                           |
| ---------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| ![](../../../docs/tasks/img/t13-look-after-result-390-light.png) | ![](../../../docs/tasks/img/t13-look-after-result-390-dark.png) | ![](../../../docs/tasks/img/t13-look-after-check-390-light.png) |
