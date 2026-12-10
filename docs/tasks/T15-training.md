# T15 육성 도우미 (PC)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T04, T06, T13 | TRN-01~06 | `feat/t15-training` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T15-training.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t15-training로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

PC 육성 중 게임 창을 보며 진행 상황, 스킬 힌트 레벨, 남은 서포트 카드 이벤트를 보여 준다.

## 범위

- `vision`/`capture`에 육성 화면 인식기 추가: 육성 HUD(시기·턴·스탯·Pt·의욕), 이벤트 화면(제목·선택지), 힌트 획득 문구, 스킬 화면, 육성 시작 확인 화면, 결과 인자 화면
- `domain/training`: 인식 이벤트 → 세션 상태(이벤트 소싱, 재생 가능), 힌트 누적, 발생 이벤트 체크, 남은 이벤트 계산
- `features/training`: 세션 시작(자동 인식/덱·가계도에서 불러오기), 진행 타임라인·스탯 그래프, 힌트 표(목표 등급·할인 비용), 카드별 남은 이벤트, 이벤트 선택지 도우미, **오버레이 창**(항상 위, 클릭 통과 옵션), 기록 목록
- 끝나면 `skillBudget.importCandidates`, `factors.addIndividual`

## 만들 위치

`packages/domain/training`, `packages/features/training`, `packages/vision`·`capture`(인식기 추가), `apps/desktop`(오버레이 창)

## 참고 자료

`docs/01-기능명세.md` 20장, T04 README

## 계약

- 사용: FrameSource, ScreenRecognizer, `activeGoalProfile`, 이벤트 데이터(T01) / 내놓음: 없음

## 완료 기준

1. 육성 녹화 fixture 재생 시 힌트·이벤트 인식 정확도표
2. 인식 누락·오인식이 있어도 수동 수정 후 상태 일관(테스트)
3. 오버레이가 게임 창 옆에서 동작(사용자 확인)

## 범위 밖

- 육성 자동 조작(금지)

## 주의

- **착수 전 필요**: 육성 화면 녹화 샘플, 서포트·육성마 이벤트 한국어 데이터(T01 조사 결과).

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
