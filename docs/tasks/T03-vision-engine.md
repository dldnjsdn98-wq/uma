# T03 비전 엔진 + 사진 보유 등록

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T00, T01 | IMP-01·02, FAC-03(엔진 부분), RCP(엔진 부분) | `feat/t03-vision-engine` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T03-vision-engine.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t03-vision-engine로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

모든 이미지 인식 기능이 공유하는 엔진(ORB 매칭, OCR, 이어붙이기)과 Worker 프로토콜을 만들고, 사진·JSON 보유 등록 화면을 완성한다.

## 범위

- `packages/workers`: 요청 id·진행률·취소·오류 프로토콜, Worker 인스턴스 재사용 풀
- `packages/vision`: `FeatureMatcher`(OpenCV.js ORB, kNN 0.72, RANSAC, 35px 그룹 — 현행 파라미터 기준), `OcrEngine`(tesseract.js kor, 인스턴스 재사용), `stitch`(현행 두 구현을 하나로: 640px 시프트 매칭 → 전체쌍 순서 → 원본 ±5px 정밀)
- 템플릿 바이너리(T01) 로딩·캐시(한 번 받으면 재사용)
- `features/import`: 진입 화면([게임 화면에서 가져오기] 자리 — T04가 채움 / [사진] / [JSON]), 사진 자르기, 대조, 후보 검토(대안 드롭다운), 이름 검색 보완, `collection.applyOwnership`으로 반영
- 보유목록 JSON 가져오기·**내보내기**
- `imports.openWithImages` intent

## 만들 위치

`packages/{workers,vision}`, `packages/features/import`

## 참고 자료

`docs/analysis/A-shell-collection.md`(OpenCV 부분), `docs/analysis/D-factor-receipt-budget.md`(stitch·OCR), `legacy/dist/ownership-*.js`, `receipt-matcher.js`, `factor-recognition.js`, `skill-budget-ocr.js`

## 계약

- 내놓음: Worker 프로토콜, FeatureMatcher, OcrEngine, stitch API — T04, T11, T12, T13, T15가 사용

## 완료 기준

1. fixture 스크린샷으로 현행과 같거나 더 많은 정답 후보(비교표)
2. 두 번째 실행부터 템플릿 재다운로드 없음
3. 사진 하나 제거 시 그 사진 결과만 지워짐
4. stitch가 현행 영수증 fixture에서 같은 합성 결과

## 범위 밖

- 실시간 캡처(T04), 영수증·인자 화면(T11·T12)

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
