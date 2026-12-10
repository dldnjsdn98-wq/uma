# T08 공략 모음

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T06 | GDE-01~03 | `feat/t08-guides` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T08-guides.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t08-guides로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

대회별 공략을 데이터 파일로 분리하고, 공략을 고르면 목표·주자·필수 스킬이 채워지게 한다.

## 범위

- 공략 데이터 스키마(`guides/{eventId}/*.json` + 매니페스트), 현행 cm39·leader-guide 변환
- `features/guides`: 대회별 공략 목록·상세, 주자 선택 → `goal.setActive` + 필수 스킬 지정, 덱으로 보내기(`deck.designFor`)

## 만들 위치

`packages/features/guides`, `packages/data`(공략 로더)

## 참고 자료

`docs/analysis/B-lineage-planner.md`(공략 부분), `legacy/dist/guides.js`, `leader-guide.js`, `campaign*.js`

## 계약

- 사용: `goal.setActive`, `deck.designFor`

## 완료 기준

1. 현행 두 공략이 데이터로 표시되고 각질 필터 정상(현행 대도주 필터 버그 수정)
2. 새 공략을 JSON 추가만으로 등록 가능(문서화)

## 범위 밖

- 공략 내용 작성

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
