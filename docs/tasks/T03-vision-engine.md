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

**비교표 — 실기기 프레임(갤럭시 폴드, 2026-12-11)**. `fixtures/capture/fold`의 보유 목록 프레임 8장(사용자 승인)을 사진으로 넣었을 때의 결과(정답 수 / 대안 포함 정답 수 / 오탐 id 수 · Node 처리 시간). 정답은 `fixtures/golden/vision-fold-photo.json`이다. 카드별 정답 목록이 없어 사진 경로를 1배·게임 열 폭 기준·2배로 돌리고, T04 실시간 인식과 접은·펼친 화면 교차(같은 목록)로 합의한 뒤 엇갈린 칸은 프레임을 직접 봤다. 정답 수는 그림이 대부분 보이는 보유 카드이고, 가장자리에서 잘린 카드는 찾으면 맞음으로 보되 놓쳐도 세지 않는다. 회귀: `tools/vision-check/src/fold-photo.test.ts`(전부·예전 방식 비교는 `VISION_FOLD=1`).

| 프레임 | 정답 | 예전(1배, 폭 1100 이하로만 축소) | 지금(게임 열 폭 기준) |
|---|---|---|---|
| unfold_owned_01 (펼침, 보유 말) | 25 | 21 / 21 / 0 · 20s | **25** / 25 / 1 · 41s |
| unfold_owned_08 (펼침, 보유 말 + 미해방) | 13 | 12 / 12 / 1 · 20s | **13** / 13 / 0 · 24s |
| unfold_support_01 (펼침, 서포트) | 20 | 20 / 20 / 0 · 22s | 20 / 20 / 0 · 47s |
| unfold_support_11 (펼침, 서포트) | 20 | 19 / 19 / 0 · 29s | **20** / 20 / 0 · 56s |
| fold_owned_uma_01 (접음, 보유 말) | 35 | 35 / 35 / 1 · 42s | 35 / 35 / 1 · 40s |
| fold_owned_uma_12 (접음, 보유 말 + 미해방, 흐림) | 23 | 22 / 22 / 0 · 41s | 22 / 22 / 0 · 25s |
| fold_owned_card_01 (접음, 서포트) | 30 | 30 / 30 / 0 · 47s | 30 / 30 / 0 · 46s |
| fold_owned_card_11 (접음, 서포트, 흐림) | 21 | 20 / 20 / 0 · 42s | 20 / 20 / 0 · 49s |
| 합계 | 187 | 179 (95.7%) / 오탐 2 | **185 (98.9%)** / 오탐 2 |

- **돌파 정확도(서포트, 2026-12-15 추가)**: 사진에서도 서포트 돌파를 읽는다(아래). 정답은 접은 화면 프레임에서 카드마다 마름모 줄을 확대해 눈으로 센 값(`vision-fold-photo.json`의 `limitBreak`)이다. 서포트 4장의 대표 카드 90장 중 **90장**을 맞게 읽었다(fold_owned_card_01 30/30, unfold_support_01 20/20, fold_owned_card_11 20/20(흐림), unfold_support_11 20/20).
- 오탐 2개는 같은 칸에 다른 의상이 따로 묶인 것(108501, 106502)이다. 검토 목록에서 기본으로 선택되지 않는다. 확대만 넣었을 때(#76)는 미해방(회색) 카드 4개가 더 잡혀 6개였고, 미해방 띠 아래 제외(아래)로 2개로 되돌렸다.
- 접은 화면에서 놓친 2개는 흐린 프레임의 맨 아래 한 장(30008)과 id를 정하지 못한 한 칸이다(어느 배율로도 안 잡힘).

**펼친 화면이 약했던 원인과 개선**
- 원인: 펼친 화면은 게임이 높이 기준 9:16 열(원본 1080×1200에서 약 675px 폭)로 그려져 카드가 약 105px이다. 템플릿은 400px이고 ORB 피라미드(1.2배 8단)는 400 → 약 112px까지만 내려가며, 사진 쪽 피라미드는 줄이는 방향뿐이라 겹치는 단계가 거의 없다. 예전 사진 등록은 폭 1100 이하로 줄이기만 해서 키우지 않았다.
- 개선(이 PR): T04 #58과 같은 기준으로 게임 열 폭 = min(폭, 높이×9/16)을 1000px로 키운다(최대 3배, `photoMatchPlan`). 세로 화면(게임 열 = 사진 폭)은 예전과 같다. 키운 폭은 다시 줄이지 않고(maxWidth), 같은 위치 묶음 거리도 같은 배율로 키운다(원본 기준 35px 유지). 펼친 화면 78장 중 72 → 78장. 대가: 펼친 화면 한 장 처리 시간 약 2배(Node 20~29초 → 41~56초).
- 미해방 띠 아래 자동 제외(후속 PR): 육성 우마무스메 사진에서 초록 「미해방 육성 우마무스메」 띠(T04 `listStop`과 같은 색)를 찾아 그 위만 대조한다(`findUnreleasedBand`·`cutAboveUnreleased`, Worker `matchOwnership`의 `stopAtUnreleased`). 띠 폭은 사진 폭이 아니라 게임 열 폭의 60% 이상으로 본다(펼친 화면은 목록이 사진 폭의 약 57%). 4줄 이상 이어져야 띠로 본다. 실기기 목록 8장에서 띠가 있는 두 장만 ±15px로 찾고 나머지에서는 찾지 않는다(`tools/vision-check/src/unreleased.test.ts`). 인자·육성 화면에서는 다른 초록을 띠로 볼 수 있어 대상이 아니다. 채도로 거르는 방법은 회색 카드 위로 그림이 비쳐 정상 카드와 구분되지 않아 버렸다(정상 21~92, 회색 35~84).
- 사진에서 서포트 돌파 읽기(2026-12-15): 대조 homography로 템플릿 네 모서리를 사진에 옮겨 카드 사각형을 구한다(`MatchHit.box`). 사각형은 가끔 크게 어긋나므로 정상 사각형(크기 중앙값 ±12%)의 크기 중앙값과 같은 줄·열 중심 중앙값으로 다듬은 뒤(`photoCardRects`), 사진용 마름모 자리(`PHOTO_LIMIT_BREAK`: 첫 칸 0.09·0.89, 간격 0.1225, 반경 0.02)에서 ±1.5% 옮겨 가며 읽는다(`readPhotoLimitBreaks`). 카드 사각형이 템플릿 전체(바깥 테두리 포함)라 T04 프로필 값과 기준이 달라 따로 실측했다. 켜진 마름모는 왼쪽이 밝은 청록 그라데이션이라 켜짐 기준색을 4개, 꺼진 첫 칸의 푸른 회색을 꺼짐 기준색에 더 뒀다. 실기기 4장에서 첫 칸 0.083~0.09·0.89~0.897, 반경 0.015~0.025, 탐색 0~3% 모두 90/90이라 가운데 값을 골랐다. 가져오기 화면은 서포트 후보에 돌파 마름모를 보이고, 반영할 때 `limitBreak`로 보낸다(못 읽으면 null). 직접 추가한 카드는 null.

## 열린 질문

- 영수증(이어붙이기) 실기기 fixture는 아직 없다. 개인정보 없는 계승 인자·스킬 목록 스크롤 캡처를 받으면 같은 비교표를 다시 만든다(`tools/golden/src/vision.mjs`에 시나리오 추가). 보유 목록은 폴드 프레임으로 다시 만들었다(위 표).

## 결정 기록

- **현행 동작 유지**: ORB 파라미터, 그룹 규칙, 시프트 매칭 규칙은 현행과 같게 새로 작성했다(비교표로 확인). 출력 좌표는 축소 전 입력 기준으로 돌려준다.
- **stitch 통합**: 영수증(640 + 원본 정밀)과 인자 OCR(320, 정밀 없음) 두 구현을 영수증 방식 하나로 합쳤다. T12는 인자 화면도 이 경로를 쓴다. 오류는 코드(`StitchErrorCode`)로 돌려주고 기본 문구는 `STITCH_ERROR_MESSAGES`.
- **샘플링**: 캔버스 대신 면적 평균 리샘플(순수 함수, Worker·Node 공용).
- **vision은 순수**: OpenCV·tesseract는 주입. fixture·OpenCV를 쓰는 검증은 `tools/vision-check`로 분리(의존 규칙 `vision-pure` 유지).
- **템플릿 캐시**: Worker 메모리 + Cache Storage(키 = 종류 + binSha256, 받은 뒤 sha256 검사). 템플릿이 바뀌면 자동으로 새로 받는다.
- **OCR**: tesseract.js 7.0.0 + tesseract.js-core 7.0.0 + `@tesseract.js-data/kor` 4.0.0_best_int(1.6MB gz). 앱이 `assets/ocr/`로 함께 내보내고 외부 CDN을 쓰지 않는다. 라이선스(Apache-2.0)는 설정 > 정보(`ENGINE_LICENSES`). 총괄 확인.
- **사진에서 서포트 돌파(2026-12-15)**: IMP-01 명세에는 돌파 읽기가 없지만 지시서 남은 개선안이었고 총괄이 진행을 요청했다. 사진에서 읽은 값만 보내고, 읽지 못하면 예전처럼 null(합집합 규칙: 기존 돌파 유지). 검토 목록에서 돌파를 고치는 UI는 두지 않았다(보유 화면에서 고친다).
- **넓은 화면 사진 확대(2026-12-11)**: 사진 등록도 게임 열 폭 기준으로 키운다(`photoMatchPlan`, 위 실기기 비교표). 배율은 자르기 전 사진 크기로 정한다. 화면비만으로는 미리 잘라 가로로 넓어진 세로 화면 사진과 넓은 화면을 구별할 수 없어, 그런 사진도 키운다(시간은 더 들지만 정답 수는 같거나 늘고, 같은 칸에 다른 의상이 낮은 일치로 따로 잡힐 수 있다). e2e의 합성 사진(1080×848)이 그 경우라 후보 수를 '6개 이상, 정답 6장 포함'으로 바꿨다.
- **IMP-01 UI**: 필수 확인 체크박스는 없앴다(05 문서 2장). 자르기는 위·아래 %와 미리보기, 특징점 수는 [상세]를 켰을 때만. 자르기를 바꾼 사진만 다시 대조한다.
- **사진 제거**: 결과를 사진별로 보관하고 화면은 후보 id로 중복을 뺀다. 같은 후보가 다른 사진에도 있으면 사진을 빼도 다른 사진의 행이 남는다.
- **기능 id = `imports`**: 등록표 검사가 intent 접두어(`imports.openWithImages`)와 기능 id가 같기를 요구한다. 경로는 `/import`.
- **서포트 돌파**: 사진 인식은 돌파를 모르므로 `limitBreak: null`로 보낸다(총괄 확정 병합 규칙: null이면 기존 보유는 그대로).
- **후속 연결**: JSON 내보내기는 T02 병합 뒤 후속 PR에서 `ownershipToJson(ownership.all())`로 연결했다(파일 이름 `보유목록-<KST 날짜>.json`, SSR 서포트만). `imports.openWithImages`는 T10 병합 뒤 main merge에서 연결했다: `retain(id, 'imports:<사진 id>')` → `get` → 사진 빼기·화면 비우기 때 `release`.
- 2026-12-15 코드 리뷰 반영: OCR은 한 호출자가 취소하면 같은 언어 인스턴스를 끝내므로, 그 인스턴스의 진행·대기 요청은 `OcrResetError`로 끝낸다(멈춤 방지). `cropRect`는 양 끝을 반올림해 원본 밖으로 넘지 않는다. 종류를 바꾸면 모든 사진의 대조 결과를 지워 다시 대조한다. 앱 시작 때 남은 `imports:` media 참조를 정리한다(사진 목록은 저장하지 않음). 쓰이지 않던 `warmup` 호출을 지우고, 실시간 프로필은 Worker에서 같은 내용이면 같은 객체를 쓴다.
- 2026-12-16 UI/UX 점검 반영(#17·#19·#27·#28): 가져오기 첫 화면은 카드 대신 공용 `LinkList`·`LinkRow` 행 목록. 첫 화면 머리에 `‹ 보유`, 하위 화면은 `‹ 가져오기`. JSON 화면은 제목을 `보유 목록 파일`로 바꾸고 제목 반복 상자를 뺐다. 버튼은 복귀 버튼 `가져오기`와 겹치지 않게 `JSON 가져오기`·`JSON 내보내기`. 오류 문구에서 내부 형식 이름(kind, id 배열)을 뺐다.
- 2026-12-22 화면 점검 D57: 사진 등록은 `createPhotoMatcher`로 대조한다. 실시간용 대조기로 그냥 바꾸면 작은 카드와 비슷한 의상을 놓쳐서, 사진 특징점으로 만든 색인에 템플릿이 묻게 하고(전수 비교와 같은 방향) 가망 있는 템플릿만 전수 비교한다. 측정한 사진에서 결과(대안·일치 수 포함)가 `createOrbMatcher`와 모두 같았다(고르는 단계는 어림이라 겨우 통과하는 카드까지 보장하지는 않는다). `createOrbMatcher`는 비교 기준으로 남긴다.
- 2026-12-22 화면 점검 D4: 분석기는 프레임을 `await` 전에 한 번 꺼내 픽셀과 확대 배율을 함께 쓴다. 템플릿을 기다리는 동안 프레임이 버려져도 배율이 1로 떨어지지 않는다.
- 2026-12-22 전체 코드 리뷰 D71: 글자 인식 준비(엔진·학습 데이터)에 실패하면 만든 Worker를 끝내고, 같은 언어는 잠시(1초, 연달아 실패하면 2·4·5초) 다시 만들지 않고 같은 오류를 바로 돌려준다. 취소·종료한 것은 실패로 세지 않고, `dispose`하면 기다리지 않는다. tesseract.js가 실패한 Worker의 손잡이를 주지 않아, 부르는 순간에만 전역 `Worker`를 감싸 잡는다.
- 2026-12-22 전체 코드 리뷰 D78: 글자 인식을 취소하면 그 요청만 끝난다. 같은 인스턴스를 기다리는 요청이 더 없을 때만 인스턴스를 종료한다(2026-12-15의 "취소하면 다른 요청도 `OcrResetError`"를 바꿈). 취소한 뒤 30초 동안 끝난 요청이 하나도 없으면 워커가 멈춘 것으로 보고 인스턴스를 버린 뒤 기다리던 요청을 새 인스턴스에서 한 번 다시 읽는다. `OcrResetError`는 `dispose`했거나 다시 읽다가 또 멈췄을 때만 나온다.
