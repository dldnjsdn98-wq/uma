# T09 가계도 설계 + 목표 기반 자동 설계

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T06, T07, T12 | PLN-01~14, PLN 변경 상자, DOM-01~05 | `feat/t09-planner` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T09-planner.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t09-planner로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

현행 가계도 기능(상성 탐색, 트리 편집, 한 칸 추천, 대여)을 옮기고, 목표 프로필과 실제 인자 개체를 써서 가계도를 자동 설계한다.

## 범위

- `domain/affinity`(7항 기본 상성), `domain/lineage`(트리 유틸·평가·대여 규칙·제약·편집), `domain/lineage-search`(빔 40, 상위 300, 정밀 분기한정 15s/60s/3m) — Worker 실행
- 목적 함수 확장: 상성 + 목표 스킬 확보(GOAL-03 × 확률) + 적인자 충족 + 새로 육성할 개체 수. 프리셋(상성/스킬/균형)
- 후보 부모 3종: FAC 실제 개체(인자 그대로), 보유 캐릭터 계획 개체, 대여 이력
- `features/planner`: 목표 기반 자동 설계 결과 목록·설명, 트리 워크스페이스(드래그·복사·교환·고정·위치 조건), 한 칸 추천(전체 위반 처리 버그 수정), 대여 이력, 그림 저장, '새로 육성할 개체' → `deck.designFor`

## 만들 위치

`packages/domain/{affinity,lineage,lineage-search,grades}`, `packages/features/planner`

## 참고 자료

`docs/analysis/B-lineage-planner.md`(가장 상세), `legacy/dist/tree-*.js`, `lineage*.js`, `engine.js`, `precise-search.js`, `candidate-batch*.js`, `planner-worker.js`

## 계약

- 사용: `activeGoalProfile`, `ownership`, 인자 개체 selector(T12), `deck.designFor`

## 완료 기준

1. 같은 입력(목표 가중치 0, 상성만)에서 현행 골든과 같은 점수 이상
2. 탐색 중간 결과가 되돌리기 이력에 쌓이지 않음
3. 실제 개체를 넣은 자동 설계 예시 3건 리포트(사용자 확인)

## 범위 밖

- 인자작 덱 화면(T07)

## 마일스톤

1) 도메인 이식 + 골든 일치 → 2) Worker 탐색 → 3) 트리 UI → 4) 목표 기반 목적 함수 → 5) 실제 개체 통합

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
