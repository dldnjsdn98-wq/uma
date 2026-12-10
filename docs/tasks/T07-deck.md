# T07 인자작 덱 + 목표 기반 자동 설계

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T02, T06 | DECK-01~13, DECK 변경 상자 | `feat/t07-deck` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T07-deck.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t07-deck로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

현행 인자작 덱 기능을 옮기고, 목표 프로필 기준으로 목표 스킬을 흰 인자로 남길 수 있는 서포트 카드 조합을 자동 설계한다.

## 범위

- `domain/support-perf`: 돌파별 레벨 효과(effectAt, 돌파→레벨 표는 T01의 교차 확인값을 쓰고 하드코딩하지 않는다), 상대 성능 — **내 돌파 기준**(기본) / 풀돌 기준
- `domain/deck`: 카드 점수 = Σ(목표 가중치 × 획득 확률) + 훈련 성능, 균형(같은 유형 감점 + 스탯 프로필 균형), 멀티 스타트 탐색, 대여 슬롯(풀돌)
- `features/deck`: 본육성 덱, 인자작 덱 자동 추천, 카드별 '얻는 목표 스킬', 못 얻는 목표 스킬 표시, 인자 비교, 필수·북마크 덮어쓰기
- `deck.designFor(plan)` intent(가계도가 넘긴 '새로 육성할 개체')

## 만들 위치

`packages/domain/{deck,support-perf}`, `packages/features/deck`

## 참고 자료

`docs/analysis/C-deck-skills.md`, `legacy/dist/balanced-deck.js`, `recommendation-engine.js`, `recommendations.js`, `support-performance.js`

## 계약

- 사용: `ownership`, `activeGoalProfile`, 스킬 인덱스 / 내놓음: `deck.designFor`

## 완료 기준

1. 목표 가중치를 현행 고정 가중치(1000/60/40)로 설정하면 골든 균형 덱과 일치
2. 목표 기반 추천이 목표 핵심 스킬을 덮는 비율 리포트
3. 체크해도 모달이 닫히지 않음

## 범위 밖

- 가계도(T09)

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
