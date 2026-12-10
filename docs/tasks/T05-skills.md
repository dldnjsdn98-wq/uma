# T05 스킬 도감 · 조건 판정

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T01 | SKL-01~05, DOM-06, 스킬·인자 상세 다이얼로그 | `feat/t05-skills` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T05-skills.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t05-skills로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

스킬 데이터 인덱스와 조건식 판정 엔진을 만들고, 스킬 도감 화면(북마크·필수·상세)을 완성한다.

## 범위

- `domain/conditions`: 조건식 파서(AST 캐시) + 정적 판정(마장·거리·경기장·회전·계절·날씨·상태·각질), 동적 조건은 통과
- `domain/event-rules`: 금지 스킬·금지 정책(디버프 금지 — 디버프 스킬이 '적합'으로 나오는 버그 수정)
- `domain/skills`: byId, 계열(families), 상위·하위 관계, 효과·조건 문장화
- `features/skills`: 검색·필터·정렬 선택, 적합 판정 표시(현재 목표 기준 — T06 전에는 임시 대회 선택), 북마크·필수 저장, 스킬 상세·인자 상세 다이얼로그

## 만들 위치

`packages/domain/{conditions,event-rules,skills}`, `packages/features/skills`

## 참고 자료

`docs/analysis/C-deck-skills.md`, `legacy/dist/race-conditions.js`, `event-rules.js`, `skill-information.js`

## 계약

- 내놓음: `judgeSkill(skill, raceContext, style)`, 스킬 인덱스 — T06, T07, T12, T13 사용

## 완료 기준

1. 골든 파일의 조건 판정 결과와 일치(`basis_distance` 키 오타 수정분은 의도된 차이로 기록)
2. 디버프 스킬 판정 테스트
3. 목록 1000개 이상 스크롤 성능(가상 스크롤)

## 범위 밖

- 목표 모델(T06)

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
