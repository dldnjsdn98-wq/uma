# T03 비전 엔진 + 사진 보유 등록

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T00, T01 | IMP-01·02, FAC-03(엔진 부분), RCP(엔진 부분) | `feat/t03-vision-engine` |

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
- 받음: `imports.openWithImages({ images })` — 사진 보유 등록 화면이 넘겨받은 media를 계속 쓰는 동안 `media.retain(id, owner)`를 직접 호출하고, 다 쓰면(사진 빼기·화면 비우기) `media.release(id, owner)`를 호출한다(T10 PR #7, packages/storage/README.md "사진(media)"). `_media.*` store는 FeatureModule.storage에 넣지 않는다. 소유자 이름은 `imports:<사진 id>`(구현, `state.ts` `addFromMedia`)
- 씀: `collection.applyOwnership`(서포트 `limitBreak: null`), 내보내기는 T02 `ownership.all()` → `ownershipToJson`(연결됨)

## 완료 기준

1. fixture 스크린샷으로 현행과 같거나 더 많은 정답 후보(비교표)
2. 두 번째 실행부터 템플릿 재다운로드 없음
3. 사진 하나 제거 시 그 사진 결과만 지워짐
4. stitch가 현행 영수증 fixture에서 같은 합성 결과

## 범위 밖

- 실시간 캡처(T04), 영수증·인자 화면(T11·T12)

## 완료 기준 확인

| 기준 | 결과 | 근거 |
|---|---|---|
| 1. fixture에서 현행 이상 정답 후보 | 충족(동일) | 아래 비교표. `tools/vision-check/src/compare.test.ts` |
| 2. 두 번째 실행부터 템플릿 재다운로드 없음 | 충족 | 단위(`packages/workers/src/workers.test.ts`: 메모리·영구 캐시), e2e(`e2e/web/import.spec.ts`: 새로고침 후에도 `orb-cards.bin` 요청 1회) |
| 3. 사진 하나 제거 시 그 사진 결과만 지워짐 | 충족 | `packages/features/import/src/review.test.ts`, e2e |
| 4. 현행 영수증 fixture에서 같은 합성 | 충족 | 순서·잘라 낸 높이·출력 크기 현행과 같음(`compare.test.ts`), 합성 픽셀이 원본 목록과 일치(`tools/vision-check/src/stitch.test.ts`) |

**비교표 — 보유 대조(정답 수 / 대안 포함 정답 수 / 오탐 묶음)**. 입력은 저장소 도감 이미지를 격자로 배치하고 JPEG로 한 번 압축한 합성 보유 목록(`fixtures/vision/collection.mjs`). 현행 = `legacy/dist/ownership-worker.js` + `vision-templates.json`, 새 엔진 = `@uma/vision` + T01 `.bin` 템플릿. 둘 다 @techstark/opencv-js 5.0.0-release.1.

| 시나리오 | 정답 | 현행 | 새 엔진 | 새 엔진 시간 |
|---|---|---|---|---|
| cards-a (15장, 170px) | 15 | 15 / 15 / 0 | 15 / 15 / 0 | 24.4s |
| cards-b (15장, JPEG 80) | 15 | 15 / 15 / 0 | 15 / 15 / 0 | 22.4s |
| cards-c-small (20장, 130px) | 20 | 18 / 18 / 0 | 18 / 18 / 0 | 22.5s |
| supports-a (10장) | 10 | 10 / 10 / 0 | 10 / 10 / 0 | 25.9s |
| supports-b-small (15장, 140px) | 15 | 15 / 15 / 0 | 15 / 15 / 0 | 25.6s |

**비교표 — 이어붙이기**(`fixtures/vision/synth.mjs`): three-shuffled·four-with-duplicate는 순서·중복·잘라 낸 높이(500·550px)·출력 크기가 현행과 같다. small-overlap(겹침 25%)은 현행·새 엔진 모두 "공통 구간 없음"으로 거부한다(같은 규칙).

## 열린 질문

- 실제 게임 스크린샷 fixture가 없다. 개인정보 없는 보유 목록·영수증 캡처(1080×2340 등)를 받으면 같은 비교표를 다시 만든다(`tools/golden/src/vision.mjs`에 시나리오 추가).

## 결정 기록

- **현행 동작 유지**: ORB 파라미터, 그룹 규칙, 시프트 매칭 규칙은 현행과 같게 새로 작성했다(비교표로 확인). 출력 좌표는 축소 전 입력 기준으로 돌려준다.
- **stitch 통합**: 영수증(640 + 원본 정밀)과 인자 OCR(320, 정밀 없음) 두 구현을 영수증 방식 하나로 합쳤다. T12는 인자 화면도 이 경로를 쓴다. 오류는 코드(`StitchErrorCode`)로 돌려주고 기본 문구는 `STITCH_ERROR_MESSAGES`.
- **샘플링**: 캔버스 대신 면적 평균 리샘플(순수 함수, Worker·Node 공용).
- **vision은 순수**: OpenCV·tesseract는 주입. fixture·OpenCV를 쓰는 검증은 `tools/vision-check`로 분리(의존 규칙 `vision-pure` 유지).
- **템플릿 캐시**: Worker 메모리 + Cache Storage(키 = 종류 + binSha256, 받은 뒤 sha256 검사). 템플릿이 바뀌면 자동으로 새로 받는다.
- **OCR**: tesseract.js 7.0.0 + tesseract.js-core 7.0.0 + `@tesseract.js-data/kor` 4.0.0_best_int(1.6MB gz). 앱이 `assets/ocr/`로 함께 내보내고 외부 CDN을 쓰지 않는다. 라이선스(Apache-2.0)는 설정 > 정보(`ENGINE_LICENSES`). 총괄 확인.
- **IMP-01 UI**: 필수 확인 체크박스는 없앴다(05 문서 2장). 자르기는 위·아래 %와 미리보기, 특징점 수는 [상세]를 켰을 때만. 자르기를 바꾼 사진만 다시 대조한다.
- **사진 제거**: 결과를 사진별로 보관하고 화면은 후보 id로 중복을 뺀다. 같은 후보가 다른 사진에도 있으면 사진을 빼도 다른 사진의 행이 남는다.
- **기능 id = `imports`**: 등록표 검사가 intent 접두어(`imports.openWithImages`)와 기능 id가 같기를 요구한다. 경로는 `/import`.
- **서포트 돌파**: 사진 인식은 돌파를 모르므로 `limitBreak: null`로 보낸다(총괄 확정 병합 규칙: null이면 기존 보유는 그대로).
- **후속 연결**: JSON 내보내기는 T02 병합 뒤 후속 PR에서 `ownershipToJson(ownership.all())`로 연결했다(파일 이름 `보유목록-<KST 날짜>.json`, SSR 서포트만). `imports.openWithImages`는 T10 병합 뒤 main merge에서 연결했다: `retain(id, 'imports:<사진 id>')` → `get` → 사진 빼기·화면 비우기 때 `release`.
