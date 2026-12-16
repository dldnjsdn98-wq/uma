# T13 스킬 포인트 구입장 + 목표 우선순위·균형

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T03, T06 | SPB-01~08, SPB 변경 상자 | `feat/t13-skill-budget` |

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

## 완료 기준 확인

1. ✅ 균형 끔 + 한신 2200: `tools/golden/test/mckp.test.ts`(현행 optimizePurchases 골든 80케이스, 오류 문구 숫자까지 일치), `tools/golden/test/budget-hanshin.test.ts`(새 골든 `fixtures/golden/mckp-hanshin.json`: cm39 × 각질 4 × 8, 실제 스킬·마신차로 preparePurchases+optimizePurchases 전 과정. 32개 중 29개 일치, 나머지 3개는 T05의 의도된 수정(자기 페널티 스킬 부적합)이 들어간 케이스라 건너뜀)
2. ✅ 대도주: 조건 판정은 도주로, 마신차는 도주 행으로 본다(T05·T06 계약). 모든 구입 가능 스킬 후보로 계산해 값·비율·결과에 NaN 없음(`budget-hanshin.test.ts`)
3. ✅ 균형 경고: `packages/domain/src/budget/budget.test.ts`(회복 목표 충족 조합 선택, 습득분 반영, 가속 최소 개수, 못 채우면 가치 최대 + 미충족 표시, evaluateBalance fail 일치)

## 열린 질문

- 실제 게임 구입 화면 캡처가 없어 OCR 파서·2열 묶기는 **합성 글자**로만 시험했다. 녹화 샘플(04 문서 5장)을 받으면 PSM·줄 묶기 기준을 다시 맞춘다.

## 결정 기록

- **계약 변경(총괄 승인, 2026-12-10)**: `skillBudget.importCandidates` payload에 `owned`·`points`·`mode`·`open` 추가, result `{ added, updated, unknown }`. `hintLv`는 누적 힌트 레벨(T01b "힌트 LV+n"의 합). `@uma/feature-skill-budget/selectors`에 `budgetPlan` 공개. 영향: T15.
- 우선순위 단계는 하나의 DP로 푼다: 상태 = (사용 Pt, 회복량 0.5% 단위, 종반 가속 개수)를 목표치까지 추적하고, 필수는 강제 선택, 균형 목표를 채우는 상태 중 가치 최대를 고른다(못 채우면 전체 중 가치 최대 + 경고). 균형을 끄면 상태가 Pt 하나라 현행 MCKP와 같다.
- 균형 규칙 중 체감(diminishing)은 배분 제약에 넣지 않았다(가치 합은 더하기). 결과의 `report`(evaluateBalance)로 체감 점수를 따로 보여 줄 수 있다. 적성 규칙은 구입으로 바꿀 수 없어 제외.
- 가치 = 목표 프로필의 `score`(평가기 값 × 사용자 가중치). 수집 마신차가 없는 스킬은 휴리스틱 추정값으로 계산된다(현행은 '마신차 없음'으로 제외). 평가기 값이 없으면(`confidence: 'none'`) '가치 없음'으로 제외.
- 비용: 확인한 총비용이 없으면 힌트 Lv + 상태 할인 + **아직 사지 않은 하위 단계 비용**으로 자동 계산한다(현행은 하위 단계가 있으면 자동 계산하지 않았다). 하위 단계 힌트를 모르면 Lv0으로 본다.
- 사진 OCR 행은 현행처럼 '확인' 전에는 계산에서 뺀다. 육성 도우미 힌트·직접 추가 행은 확인된 행으로 넣는다.
- 한 줄 여러 스킬: 정규화 위치 맵으로 원문을 스킬별로 자르고, 아래 줄의 숫자·힌트는 순서대로 나눈다. OCR 조각은 `joinOcrRows`로 같은 높이끼리 묶는다.
- 같은 이름이 여럿이면 구입 가능한(비용 있는) 스킬을 고르고, 그래도 여럿이면 `options`로 남겨 화면에서 고른다.
- 오류·제외 사유는 도메인이 코드로 내고 문구는 `messages.ts`가 만든다.
- store 이름은 저장소 규칙(소문자·하이픈)에 맞춰 `skill-budget.state`.
- **공략 우선순위(총괄 요청, 2026-12-11, GuideFile v3 #32 이후)**: 현재 목표에 맞는 공략의 `prioritizedSkillIds`(`@uma/domain/guides`의 `guideTargetsFor`, feature-guides는 import하지 않고 구입장이 공략 본문을 직접 불러옴)를 배분의 세 번째 기준으로 쓴다: 필수 → 균형 → 공략 우선순위 → 가치. 순위 r에 2^(n−1−r) 점수를 줘서 앞 순위 하나가 뒤 순위 전부보다 앞서는 사전식 비교로 만든다(최대 50개, double 정수 범위). 공략이 없거나 불러오지 못하면 기존과 같다. 결과 이유에 `guide`('공략 우선')를 더했고, 추천 목록은 같은 이유 안에서 우선순위 순으로 정렬한다.
- **회복 발동 시점(총괄 요청, #31 이후)**: 목표 프로필의 `recoveryTiming`이 'after'(지구력 온존 판정 구간 뒤)인 회복 스킬은 회복 제약(후보 회복량·습득분)에 셈하지 않는다. evaluateBalance와 같은 규칙이라 배분과 균형 평가가 어긋나지 않는다. 스킬 자체는 가치로는 계속 고를 수 있다.
- **공략 분류 참조(#44 이후)**: `guideTargetsFor(guides, goal, { profile })`에 목표 프로필을 넘겨 공략 우선순위의 분류 참조(초반 가속·힐 등)를 실제 스킬 id로 펼친다.
- **명세 남은 부분(2026-12-15)**: SPB-03 분류(계승·레어·패시브·회복·일반 아이콘, 상세 패널 배지)와 스킬 설명(상세 파일은 패널을 처음 열 때만 불러옴), SPB-05 "계산 제외 N개(사유)" 목록(사유별로 이름 묶음), SPB-01 "추천 기준 확인"을 접힌 "계산 근거"(평가기·효율 공식·고르는 순서·합산 주의)로, 후보 표 기본 정렬은 현행과 같은 효율 내림차순. 외부 계산기 링크는 넣지 않았다(05 문서: 긴 설명 대신 아이콘·툴팁).
- **전체 리뷰 지적 반영(2026-12-15)**: ① 상위 단계 자동 비용에 같은 계열의 자기 페널티 단계(× 37개·서투름 3개, `harm === 'penalty'`)가 더해지던 것을 `purchaseLower`로 뺐다(실제 데이터 회귀: 시계(우) 방향○ 90, ◎ 200, 시계 방향의 귀신 330, 영향 스킬 87개). `lower()`(T05)는 도감·덱이 쓰므로 그대로 두었다. 페널티를 가리려면 인덱스를 상세와 함께 만들어야 해서 구입장은 상세를 같이 읽는다. 육성 도우미 힌트 표(`hintRows`, T15)는 같은 `autoCost`를 쓰지만 인덱스를 상세 없이 만들면 ×가 남는다(T15에 알림). ② 균형 기여(회복량·종반 가속)를 가치처럼 습득한 같은 계열을 뺀 증분으로 계산하고, 균형 평가에서는 상위를 산 계열의 습득 하위를 뺀다(`effectiveSkillIds`, evaluateBalance는 그대로). ③ 저장 실패 뒤 성공 알림이 뜨던 것, 공략 첫 읽기 실패 뒤 다시 읽지 않던 것(화면을 열 때 다시 읽음)을 고쳤다.
