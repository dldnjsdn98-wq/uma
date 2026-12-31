# @uma/feature-goal (T06)

목표 레이스·대회(GOAL-01~05). 현재 목표의 **목표 프로필**을 모든 기능에 공개한다.

## 다른 기능이 쓰는 것

```ts
import { activeGoalProfile, goalProfileStatus, goalList } from '@uma/feature-goal/selectors';
import { evaluateBalance, valuationOf } from '@uma/domain/goal';
import { intents } from '@uma/runtime';

const p = activeGoalProfile.value; // GoalProfile | null (schemaVersion 1)
p?.skills; // 스킬별 { 적합, 가치(마신 환산), 등급, 분야, 회복 %, 종반 가속, 발동 구간, 근거 }
evaluateBalance({ skillIds, aptitudes, factorStars }, p); // 균형 규칙 통과 여부 + 체감 적용 가치

await intents.send('goal.setActive', { goalId });
await intents.send('goal.setActive', {
  race: { kind: 'competition', competitionId: 'cm40' },
  pace: '2',
  required: ['200011'],
});
```

- 프로필은 목표·조정·균형 규칙이 바뀌면 다시 계산된다(데이터 로딩 중·목표 전환 직후에는 `null`).
- 쓰기는 intent로만 한다. selectors는 읽기 전용이다.

## 이 패키지 안

| 파일                                 | 내용                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| `store.ts`                           | `goal.state` v1: `{ activeId, goals: Goal[] }`(백업 대상). 프로필은 저장하지 않는다   |
| `model.ts`                           | 목표 목록 조작(순수): 만들기·전환·삭제, `applySetActive`, 필수·제외·가중치, 균형 규칙 |
| `data.ts`                            | 스킬·대회·코스 로딩, 직접 입력 목표의 코스 찾기(`findCourse`)                         |
| `engine.ts`                          | 현재 목표 → `buildGoalProfile` → 내부 시그널                                          |
| `GoalPage.tsx`                       | 목표 화면의 틀: 불러오기, 목표 전환·삭제, 빈 상태                                     |
| `ProfileView.tsx`, `SkillTable.tsx`  | 목표 프로필 본문: 요약·코스·핵심 스킬·모든 스킬·균형 규칙                             |
| `GoalEditor.tsx`, `TargetFields.tsx` | 편집 대화상자와 대상별(대회·레이스·직접 입력) 입력칸                                  |
| 그 밖의 `*.tsx`                      | 상단 칩, 주자 고르기, '왜 이 등급인가' 드로어, 균형 규칙 편집                         |

## 테스트

- `model.test.ts`: 목표 목록·intent 병합·조정
- `valuation.test.ts`: 실데이터. 한신 2200 수집 평가기 순위 = 마신차 순위(완료 기준 1), 휴리스틱 순위 상관, 데이터 없는 3코스
- `e2e/web/goal.spec.ts`: 목표 만들기·전환 → 스킬 도감 판정 즉시 갱신(완료 기준 4)
