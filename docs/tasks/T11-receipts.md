# T11 인자 영수증 합치기

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T03 | RCP-01~04 | `feat/t11-receipts` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T11-receipts.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t11-receipts로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

연속 스크롤 사진을 겹침 없이 한 장으로 잇는다.

## 범위

- `features/receipts`: 사진 추가, 자동 순서·겹침 제거(T03 stitch, Worker), 수동 순서·오프셋 보정, PNG 저장, **작업 자동 저장**
- `receipts.openWithImages(images, returnTo)` — 인자 평가에서 넘어오고 합성본을 돌려줌

## 만들 위치

`packages/features/receipts`

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`, `legacy/dist/receipts.js`, `receipt-matcher.js`

## 계약

- 사용: stitch, media / 내놓음: `receipts.openWithImages`

## 완료 기준

1. 현행 fixture 세트와 같은 합성 결과
2. 작업 중 앱을 닫았다 열어도 복원

## 범위 밖

- 없음

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
