# @uma/feature-skill-budget (T13, SPB)

스킬 포인트 구입장. 구입 화면 사진(기기 안 OCR)·글자·육성 도우미 힌트로 후보를 모으고, 현재 목표(`activeGoalProfile`)의 스킬 가치와 균형 규칙으로 보유 Pt를 배분한다. 계산은 `@uma/domain/budget`(순수 함수)이 한다.

## 공개

| 이름                                  | 형태                                                                                                                        | 설명                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| intent `skillBudget.importCandidates` | `{ hints: { skillId, hintLv }[], owned?, points?, mode?: 'merge'\|'replace', open?, from? } => { added, updated, unknown }` | 육성 도우미(T15) → 구입 후보. `hintLv`는 누적 힌트 레벨(이벤트 "힌트 LV+n"의 합, 0~5). 힌트 행은 확인된 행으로 들어가고 비용은 힌트 Lv·상태 할인으로 계산된다. 육성에서 온 행은 내려간 Lv도 따르고, 직접 고친 칸은 둔다. 직접 지운 후보는 다시 넣지 않는다. `from`(육성·번호)이 지금 스냅숏과 다르면 보낸 것을 통째로 버린다. `open: false`면 화면을 바꾸지 않는다           |
| `budgetPlan` (`./selectors`)          | `ReadonlySignal<BudgetPlanSummary \| null>`                                                                                 | 현재 추천: `{ runId, goalId, points, pointsState, error, relaxed, picks: { skillId, name, cost, why: 'required'\|'recovery'\|'acceleration'\|'guide'\|'value' }[], cost, remaining, balance, balanceMet, excluded }`. Pt를 모르면 `points`가 null, `error`가 있으면 `remaining`·`balanceMet`이 null이다. 스킬 데이터를 아직 불러오지 않았으면 null(intent를 보내면 불러온다) |

## 저장

- store `skill-budget.state`(v1): 보유 Pt, 상태 할인, 균형 규칙 사용, 후보 행(`requiredByUser`: 우선 구매를 직접 정했는지, 선택 항목). 사진은 저장하지 않는다. **칸을 더하지 않는다**: 업데이트 전에 열어 둔 탭이 다시 저장하면 그 탭이 모르는 칸은 지워진다.
- store `skill-budget.sync`(v1, B19): `pointsLocked`, `link`(이어진 육성에서 마지막으로 받은 값), `removed`(직접 지운 후보), `plans`(다른 육성의 계획, 8개까지), `discountByUser`, `marks`(행의 `locked` 직접 고친 칸·`synced`).
- 화면과 계산은 둘을 합친 `BudgetState`만 쓰고(`joinState`·`splitState`), 저장은 `persistedPair`로 한 트랜잭션에 한다.
- 백업: 앱 전체 백업 slice `skill-budget` + 화면의 JSON 백업(`인자공방-스킬구입장.json`, `kind: 'skill-budget-v1'`).

## 육성 연동(B19)

육성 도우미가 있는 앱에서는 화면을 열 때, 앱으로 돌아올 때, 보는 동안 2초마다 intent `training.getBudgetSnapshot`을 읽어 맞춘다(`sync.ts`, 반영 규칙은 `sync-model.ts`). training이 이 패키지의 selector를 쓰므로 training을 import하지 않는다.

- 육성마다 계획을 따로 둔다. 연 육성이 바뀌면 앞 육성의 Pt·후보·잠금을 넣어 두고, 돌아오면 꺼낸다.
- 직접 고친 칸만 잠근다. 나머지는 힌트 Lv이 내려가거나 습득이 풀린 것까지 따라간다. Pt가 줄어든 것만으로 샀다고 보지 않는다.
- 잠금 표시가 없는 앞 버전의 행은 처음 맞출 때 확인한 칸을 잠가 적는다. 적지 않으면 다음에 맞출 때 육성의 행으로 보여 덮인다.
- 이어서 할 육성을 여는 중이면 저장된 Pt를 쓰지 않고 '아직 못 읽음'으로 본다(직접 적은 Pt는 그대로).
- 보유 Pt는 미연동·아직 못 읽음·갱신 전 값·연동됨·직접 입력을 가른다. 모르는 Pt는 비워 두고, 0은 정말 0 Pt일 때만 보인다.

## 화면

제목이 결론을 한 문장으로 말한다(`700 Pt로 스킬 4개를 사면 돼요`, 문장은 `view.ts`의 `headline`). 살 것을 말할 수 없으면 다음에 할 일을 말하고, 후보가 없거나 확인할 스킬이 있으면 큰 버튼 하나로 이어 준다. 그 아래 보유 Pt, 균형, 추천 구입 목록(필수 → 균형 → 가치, 이유 배지), 스킬 추가가 있고, 전체 후보·할인과 균형 규칙·계산 근거는 접힌 행이다. 사진 OCR은 `@uma/workers/ocr`을 필요할 때만 불러온다.

공략(`@uma/domain/guides` `guideTargetsFor`)이 현재 목표에 맞으면 그 스킬 우선순위를 균형 다음 기준으로 쓴다.

| 살 것이 있을 때                                                  | 어둡게                                                          | 확인할 스킬이 있을 때                                           |
| ---------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| ![](../../../docs/tasks/img/t13-look-after-result-390-light.png) | ![](../../../docs/tasks/img/t13-look-after-result-390-dark.png) | ![](../../../docs/tasks/img/t13-look-after-check-390-light.png) |
