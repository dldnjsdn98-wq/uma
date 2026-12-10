# T12 인자 평가 + 목표 적합 점수

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T03, T06 | FAC-01~10, FAC 변경 상자 | `feat/t12-factors` |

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

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
