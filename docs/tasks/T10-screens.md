# T10 스크린샷 보관함

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T00 | SCR-01 | `feat/t10-screens` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T10-screens.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t10-screens로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

육성 기록 이미지를 보관하고 다른 기능으로 보낸다.

## 범위

- `features/screens`: 추가(파일·붙여넣기·드래그), 태그·메모, 크게 보기(라이트박스), 삭제 확인, media 참조 카운트(고아 키 없음)
- 보내기: `imports.openWithImages`, `receipts.openWithImages`, `factors.addIndividual`
- 데스크톱: 폴더 감시로 게임 스크린샷 폴더 자동 가져오기(선택)

## 만들 위치

`packages/features/screens`, `packages/storage`(media 스토어)

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`(SCR), `legacy/dist/app.js`(screens 부분)

## 계약

- 내놓음: media 스토어 API(썸네일 생성, 참조 카운트) — T11, T12가 사용

## 완료 기준

1. 삭제 후 media 잔존 0(테스트)
2. 1000장 보관 시 목록 성능

## 범위 밖

- 없음

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
