# T12 인자 평가 + 목표 적합 점수

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T03, T06 | FAC-01~10, FAC 변경 상자 | `feat/t12-factors` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T12-factors.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t12-factors로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

육성 결과 개체의 인자를 등록·평가·비교하고, 목표 적합 점수를 추가한다. 가계도 자동 설계가 이 개체를 쓴다.

## 범위

- `domain/factors`: 카탈로그·파싱·병합·분류·판정(통과/미달/확인 필요) + **목표 적합 점수**(목표 스킬 인자 × 별, 적인자, 청인자, 분야별 체감 상한)
- `features/factors`: 개체 편집기(사진 자르기·OCR·텍스트), 인자 칩 편집, 판정·점수, 비교, 인자 도감, 정렬 기본 = 목표 점수, 영수증 왕복
- `factors.addIndividual` intent(화면 인식·육성 도우미·보관함에서)
- 인자 개체 selector 공개(T09용)
- 개체 삭제 시 사진 정리, colspan 버그 수정

## 만들 위치

`packages/domain/factors`, `packages/features/factors`

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`, `legacy/dist/factor-*.js`

## 계약

- 사용: OcrEngine, `activeGoalProfile`, `receipts.openWithImages` / 내놓음: 인자 개체 selector, `factors.addIndividual`
- 사진(media): 넘겨받은 사진을 계속 보관·표시하려면 `retain(id, owner)`를 직접 호출하고, 지울 때 `release(id, owner)`한다(T10 확정, `packages/storage/README.md` "사진(media)"). `_media.*` store는 media가 스스로 등록하니 FeatureModule.storage에 넣지 않는다.

## 완료 기준

1. 현행 인자 평가 골든과 판정 일치
2. OCR fixture 정확도표
3. 목표 점수 예시 리포트(사용자 확인)

## 범위 밖

- 없음

## 열린 질문

- 실제 게임 캡처로 OCR 정확도표를 다시 만들기(지금은 합성 fixture). 막힘: 실기기 캡처 필요(docs/07 PC #8)
- 라틴 문자 인자명(영문 고유 스킬 등) 인식: 동봉 OCR 데이터가 kor뿐이라 잘 안 읽힌다(합성표의 주요 실패). eng 데이터를 함께 내보내려면 자원 묶음(`tools/vite-static`, T03 소유)을 바꿔야 해 보류

## 결정 기록

- **사진 인식 픽셀 단계 Worker 이관(FAC ▶ 개선 "이미지 처리가 메인 스레드에서 돌아 UI가 멈춘다", 2026-12-15)**: 별 줄 찾기·이름 칸 이진화·쌓기·별 수·카드 색(카드 방식)과 금색 가리기·금색 성분 수(블록 방식)를 `recognize/prepare.ts`(순수)로 모으고, 앱은 기능 안 Worker(`recognize/pixels.worker.ts`, `@uma/workers`의 `exposeWorker`·`pool`)에서 돌린다. OCR은 지금처럼 tesseract 자체 Worker. `recognizeFactorImages(..., { pixels })`로 주입하고 기본은 같은 스레드(테스트·정확도 도구). 사진 자르기·축소(캔버스 drawImage)만 메인에 남는다. 합성 정확도표는 그대로이고, 브라우저에서 Worker로 인식되는 것을 확인했다. T04의 `@uma/vision` 인자 카드 인식(`findFactorCards`)은 실시간 프레임 id 기반이라 사진 인식에 쓰지 않았다
- **FAC-05 칩 수정 창의 분류 근거·도감 정보(2026-12-15)**: 명세의 "분류 사유, 도감 정보"를 채웠다. 분류 근거(사전 근거에서 주소는 빼고 설명만, 사용자 분류면 "사용자 선택 분류"), 효과 한 줄(`describeFactorEffect`, 현행 factorEffect 문구), 획득 참고(conditionHint), [인자 도감] 버튼(`#/skills/factors`). 캡처 `packages/features/factors/docs/chip-info-{light,dark}.png`
- **T11 연계 열린 질문 답(2026-12-15, main 기준)**: (1) `receipts.openWithImages` 결과에 `resultCrop`·원본을 넣을지 → 넣지 않는다(총괄 결정 유지). 인자 평가는 합성본 한 장을 자르지 않고 인식하고, 카드 방식은 별 줄로 칸을 찾으므로 합성본의 머리띠·버튼이 남아도 영향이 없다. (2) 독립 영수증 작업의 [인자 평가로 보내기]에 원본도 보낼지 → 보내지 않는다. 합성본 하나로 인식하면 충분하고, 원본은 영수증 작업·보관함에 남는다. 계약 변경 없음

- **FAC-09 결과 표(T18 재점검 후속)**: 목록에 보기 전환(요약·분류별)을 두었다. 요약 보기는 청·적·녹·흰 + **히든** 열, 분류별 보기는 **11분류 열**을 모두 보이고 칸은 "N종 S★"(별 미확인이 있으면 함께)이다. 두 보기 모두 **마장 판정** 열 "유효 a · 제외 b · 확인 c"(유효 = 목표 대회·각질에서 쓰임, 제외 = 조건 불일치, 확인 = 확인 전·효과 미확인. 판정 행 상태 집계와 같다)와 판정 배지를 둔다. "통과만" 옆에 "shown/all개체"를 보인다. 보기 선택은 저장하지 않는다(store 버전을 올리지 않으려고). 캡처: `packages/features/factors/docs/fac09-{summary,categories}-{light,dark}.png`

- **APP-07 인자 목록 붙여넣기(T18 재점검 후속)**: 목록 화면에서 이미지를 붙여넣으면(열린 대화상자가 없을 때) 사진을 메모리에 두고 `#/factors/new`를 연다. 새 개체 편집기가 열리면서 그 사진을 한 번 가져가 편집기의 사진 추가(자동 자르기·크기 검사 포함)로 넣는다. 편집기 안의 붙여넣기는 지금처럼 그 개체에 사진을 더한다

- **실제 CM39 공략 목표 스탯 반영 확인(2026-12-11, #40·#44·#56 뒤)**: 리포트의 공략 표를 가상 공략에서 실제 CM39 공략(대도주·도주·선행·선입·추입)으로 다시 계산했다(`T12-score-report.md`). 화면 확인: CM39 선행 목표에서 점수 분해의 능력치 막대가 "능력치(공략)"으로 바뀐다(`packages/features/factors/docs/guide-stats-{light,dark}.png`). 결과: 공략 목표는 코스 추정보다 비중이 고르다(선행 근성 0.33 → 0.65, 지능 0.48 → 0.70). 그래서 주 스탯이 아닌 청인자(근성·지능)가 조금 더 쳐지고 예시 개체 총점은 0~+3점 바뀐다(스킬 몰빵 근성 1★ +2~3, 나머지 0~+1). 1200 초과 절반 환산은 적용하지 않는다: 청인자가 올리는 값과 공략 목표가 모두 표시 스탯이라 비율을 그대로 쓴다. 환산하면 1200 이하 스탯 비중이 더 커지지만(선행 근성 0.65 → 0.79) 예시 총점 차이는 최대 1점이다(리포트에 비교 열). 리포트의 앞쪽 표(변경 전후·N 측정)는 비교를 위해 코스 추정 그대로 두었다

- **능력치 = 공략 목표 스탯 우선(총괄 지시, T08 GuideFile v3 뒤)**: 목표에 맞는 공략(`domain/guides`의 `guideTargetsFor(guides, goal)`, 대회 목표·같은 각질·주자 우선)이 목표 스탯을 정했으면 청인자·각성(능력치) 비중 = 목표 스탯 ÷ 가장 큰 목표 스탯, 공략이 정하지 않은 스탯은 코스 추정 비중(÷ 가장 큰 비중)으로 채운다. 공략이 없거나 목표 스탯이 없으면 지금처럼 코스 추정(`statWeightsFor`). `goalScore(..., { guideStats })`, 결과에 `statSource`·`statWeights`. 공략은 feature-guides를 import하지 않고 `@uma/data`의 `client.guides(eventId)`로 대회별 한 번 읽는다(실패하면 코스 추정). 화면은 능력치 막대 이름이 "능력치(공략)"으로 바뀐다. 지금 실제 공략에는 목표 스탯이 없어 리포트는 가상 공략으로 보였다

- **사용자 검토(2026-12-11, 총괄 전달)**: 예시 순서(고급 부모 > 균형형 > 스킬 몰빵 > 적성만 > 엉뚱) 승인. 흰 인자를 더 강하게 → `SCORE_WEIGHTS` 45/25/15/15 → **55/20/15/10**. 흰 스킬이 금방 포화되지 않게 → `SCORE_TUNING.skillTopN` 4 → **6**(N = 4~20 측정표는 `T12-score-report.md`. N을 키우면 많은 흰 스킬의 추가 가치가 커지지만 절대값이 줄고, N = 20에서 스킬 몰빵이 적성만보다 낮아진다. 6은 스킬 몰빵이 검토 전보다 오르고 10종/4종 비가 1.29 → 1.41로 늘며 순서를 지키는 값). 점수: 균형형 66 → 57, 스킬 몰빵 42 → 45, 적성만 34 → 30, 엉뚱 5 → 5, 고급 부모 84 → 75. 측정용으로 `goalScore(rows, profile, catalog, { weights?, tuning? })` 선택 인자를 더했다(기본은 상수)

- **계약 변경(총괄 승인)**: `@uma/schema/factors` 신설(`FactorEntry`·`FactorEntryInput`·`FactorIndividual`·`FactorCriteria`·`FactorCategory`·`FACTOR_TONE`). `factors.addIndividual` payload를 `{ images?, factors?: FactorEntryInput[], source, name? }`로 확정. 분류 코드 청·적·녹은 디자인 토큰 이름(`stat`·`aptitude`·`unique`), 흰 인자 세부 분류의 색은 `skill`(흰색)
- 판정 엔진은 현행 factor-engine 규칙 그대로 옮겼다. 대회·각질은 사용자 선택 대신 현재 목표(GoalProfile)를 쓰고, 목표가 없으면 모든 조건 미확인 + "확인 필요". 레이스·직접 입력 목표는 확정 조건으로 본다. 직접 입력 대회(customEvent)는 목표의 직접 입력으로 옮겼다
- 골든: 현행 조건 판정 재현 + 현행 데이터의 `localized` 표시(일본어 이름 스킬 222개를 한국어 제공으로 표시한 현행 데이터 오류)를 재현하면 70개 개체 상태·집계·행 판정·사유가 모두 같다. 실제 판정과의 차이는 일본어 이름 스킬(이제 스킬 판정 대상 아님)과 T05의 의도된 수정(근간 거리·자기 페널티·디버프 금지)뿐(`tools/golden/test/factors.test.ts`)
- 사유는 코드로 내고 문장은 `describeRowReason`·`describeReason`이 현행 문구로 만든다
- 목표 적합 점수: 흰 인자(스킬·레이스·각성 힌트)는 힌트 스킬의 목표 score × 별/3, 분야별 체감은 목표 균형 규칙 diminishing을 그대로 쓴다. 분야 점수는 `1 - e^(-ln10·x/기준)`으로 포화. 별 미확인·충돌 인자는 넣지 않는다(확인 여부는 판정이 보여 줌). 유전자 = 적인자의 절반, 각성(능력치) = 청인자의 절반, 시나리오 3★ = 고유 기준의 30%
- OCR: 카드 방식은 이름 칸을 세로로 쌓아 한 번에 읽고(PSM 6) 빈 칸만 다시 읽는다(현행은 인자마다 호출). 희소 모드는 단어별 줄을 같은 줄로 합친다. 이름 보정 후보에 ○·◎ 오인식(`()`·`(_)`·`@`)과 편집 거리 25% 이내 가장 가까운 이름(`nameMethod: 'fuzzy'`)을 더했다. 라틴 문자 이름은 kor 모델로 잘 안 읽힌다(정확도표의 주요 실패)
- 여러 장 사진은 이어 붙이지 않고 사진별로 인식한 뒤 한 개체 안에서 합친다(겹친 인자는 같은 별이면 하나로). 정밀 합성은 영수증(T11)으로 넘기고 합성본이 있으면 합성본 한 장으로 인식한다
- 인식 전 필수 체크("고정 제목·버튼을 제외했습니다")는 없앴다(docs/05 2장). 원본 1080×2340 상세 화면이면 영역을 자동으로 맞추고, 자르기는 "자르기" 접이식에서 고친다
- 인자 도감은 T05 스킬 화면의 인자 탭(`#/skills/factors`)이 이미 있어 따로 만들지 않았다
- 평가 데이터 JSON 저장(FAC-10)은 앱 ZIP 백업의 인자 평가만(`exportBackup({ only: ['factors'] })`)으로 바꿨다. 현행 `인자평가-백업.json`은 가져오기만 지원(새 id, 기존 뒤에 추가, 판정 기준 덮어쓰기, 사진 포함)
- 개체 삭제 시 사진 참조를 놓는다(현행 버그 수정). 빈 표 colspan 버그는 ui `Table`의 `empty`로 대체되어 없어졌다
- 영수증(T11) 연결: 보내기 전 임시 입력에 저장하고 `returnTo: '/factors/draft'`로 보낸다. 결과 합성본은 임시 입력(`factors:draft`)이 retain하고 저장하면 `factors:<id>`가 잡는다. 앱을 다시 연 뒤 돌아오면 경로 쿼리 `receiptComposite`로 받아 임시 입력에 붙인다. 합성본이 있으면 합성본 한 장으로 인식한다(총괄 결정: 결과에는 합성본만). 개체 이름은 `individualName`으로 넘긴다(T11 #137 추가 필드, 비어 있으면 생략)
- T04(화면 인식)의 인자 전송을 공유 타입으로 바꿨다(총괄 허용 최소 수정): `toFactorEntryInput`이 캡처 색(blue·red·green → stat·aptitude·unique, white는 뺌)과 일치도(0~1 → 0~100)를 바꾼다. 임시 보관 store(`imports.live`)는 저장 형식을 그대로 둔다. 받는 쪽도 모르는 색·범위 밖 일치도는 그 필드만 버린다
- 사진 픽셀 분석(별 줄·성분)은 아직 메인 스레드에서 돈다(OCR은 tesseract Worker). 큰 사진 여러 장이면 잠깐 멈출 수 있다 → T04 실시간 인식 때 Worker로 옮길 후보
