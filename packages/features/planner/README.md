# @uma/feature-planner: 가계도 설계 + 목표 기반 자동 설계 (PLN, T09)

현재 목표(`@uma/feature-goal/selectors`의 `activeGoalProfile`)에서 주자·대회·핵심 스킬을 가져와 가계도를 자동 설계한다.
후보 부모는 보유 의상(앞으로 육성할 개체), 인자 평가의 실제 개체(`@uma/feature-factors/selectors`), 대여 이력 세 종류다.
계산은 `@uma/domain/{grades,affinity,lineage,lineage-search}`(순수 함수), 탐색은 `@uma/workers/planner`(Worker, 취소 가능).

- 화면 `#/planner`: 추천 가계도 3안(점수·근거) / 트리 워크스페이스(직접 편집·이동·복사·교환·고정·한 칸 추천) / 고급 설정
- 보내는 intent: `deck.designFor({ cardId, targetSkills })` — 결과의 '새로 육성할 개체'
- 저장: `planner.state`(v1) — 설정, 트리 초안(31칸), 마지막 자동 설계의 대여 원본, 대여 이력, 저장 슬롯. 되돌리기 이력은 메모리에만. `planner.filters`(v1) — 후보 거르기(계승 전용 개체만, B12). 되돌리기와 슬롯에는 들어가지 않는다
- 공개 selector 없음

## 공개 selector(`@uma/feature-planner/selectors`)

- `plannerTrainings`: 지금 초안에서 대상 카드와 부모가 있는 육성 단계 `{ index, depth, trainee, parents, parentIndividuals }`(최종 주자부터, parentIndividuals = 부모 칸에 연결한 인자 개체 id·없으면 null). 육성 도우미(T15)의 [불러오기]가 쓴다. 개체가 지워졌어도 id가 남을 수 있어 받는 쪽이 확인한다.
