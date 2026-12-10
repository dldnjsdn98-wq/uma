# T13 스킬 포인트 구입장 + 목표 우선순위·균형

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T03, T06 | SPB-01~08, SPB 변경 상자 | `feat/t13-skill-budget` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T13-skill-budget.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t13-skill-budget로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

스킬 구입 화면을 읽어 후보를 만들고, 목표 코스 기준 가치와 균형 규칙으로 남은 Pt를 배분한다.

## 범위

- `domain/budget`: 구입 화면 파싱(한 줄 여러 스킬 처리), 힌트 할인 비용, 준비, **우선순위 단계(필수 → 균형 충족 → 가치 합 최대 MCKP)**
- `features/skill-budget`: 사진 OCR·텍스트 입력, 목록 편집, 결과(왜 골랐는지·균형 경고), 대도주 처리 수정
- `skillBudget.importCandidates(hints)` intent(육성 도우미에서)

## 만들 위치

`packages/domain/budget`, `packages/features/skill-budget`

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`(MCKP), `legacy/dist/skill-budget*.js`

## 계약

- 사용: OcrEngine, `activeGoalProfile`, `evaluateBalance` / 내놓음: `skillBudget.importCandidates`

## 완료 기준

1. 균형 규칙을 끄고 한신 2200 목표로 두면 MCKP 골든과 일치
2. 대도주 NaN 없음
3. 균형 경고 테스트

## 범위 밖

- 없음

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
