# @uma/feature-home (T00)

홈 화면(`#/home`, 메뉴 맨 위). 현재 목표, 다음 할 일, 다가오는 일정, 최근 개체를 한곳에 모아 각 화면으로 보낸다(docs/05 3장·8장, UI/UX 점검 #03).

- 저장하는 값, 받는 intent, 공개 selector가 없다. 다른 기능의 상태는 selector로만 읽는다.
- `#/`로 들어오면 마지막 화면을 이어 열고, 처음 켠 사람은 홈으로 온다(셸이 정한다).

## 읽는 것

| 기능       | selector                                                                | 쓰는 곳                       |
| ---------- | ----------------------------------------------------------------------- | ----------------------------- |
| goal       | `activeGoalProfile`, `goalProfileStatus`, `goalList`, `activeGoalEnded` | 현재 목표, 할 일: 목표 바꾸기 |
| collection | `ownership`                                                             | 할 일: 보유 등록              |
| deck       | `deckSelection`                                                         | 할 일: 본육성 덱              |
| planner    | `plannerTrainings`                                                      | 할 일: 남은 인자작 수         |
| factors    | `factorIndividuals`                                                     | 할 일: 인자 평가, 최근 개체   |
| future     | `futureEvents.upcoming`                                                 | 다가오는 일정 5개             |

## 할 일 규칙(`todos.ts`, 순수 함수)

목표 대회가 끝났으면(`activeGoalEnded`) '다음 대회로 목표 바꾸기'가 맨 앞에 오고, 끝난 목표에 맞춘 본육성 덱과 인자작은 권하지 않는다. 그 밖에는 `nextTodos`가 보유 → 본육성 덱 → 남은 인자작 → 인자 평가 순서로 최대 3개를 고른다. 아직 모르는 값(불러오는 중, `null`)은 건너뛰어 할 일이 튀지 않게 하고, 남아 있는 동안은 "모두 마쳤어요" 대신 불러오는 중 표시를 보인다(`todosReady`). 목표가 없으면 바로 위 '현재 목표' 줄이 [목표 정하기]를 보이므로 할 일에는 넣지 않는다.

## 진행 중인 일정(`events.ts`, 순수 함수)

시작일이 지났고 종료일(`endDate`)이 남은 일정은 시작일 대신 '진행 중'과 종료일을 보인다. 종료일을 모르면 시작일만 보인다. 날짜는 `todayKst` 기준이다.
