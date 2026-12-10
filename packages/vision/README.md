# @uma/vision — 이미지 엔진(T03)

순수 계산 패키지다. OpenCV.js·tesseract.js는 **호출하는 쪽이 주입**한다(의존 규칙: schema·core만). 실제 실행은 보통 `@uma/workers`의 Worker 안에서 한다.

```ts
import { createOrbMatcher, resolveOpenCv, planStitch, stitch, createTesseractOcr } from '@uma/vision';

// ORB 대조(IMP-01, 현행 파라미터: 폭 1100 · 특징점 6000~16000 · kNN 0.72 · RANSAC 4px · inlier 8개·0.4 · 35px 묶음)
const { cv } = await resolveOpenCv(cvModule); // @techstark/opencv-js 5.x(Promise) / 4.x 모두
const matcher = createOrbMatcher(cv);          // 재사용하면 템플릿 기술자 Mat도 재사용
const { groups } = await matcher.match(rgba, templates, { signal, onProgress: (done, total) => {} });
// groups: [{ x, y, hits: [{ id, count, ratio, x, y }, …] }]  hits[0]=대표, 나머지=같은 위치의 대안. 좌표는 입력 기준

// 이어붙이기(RCP·FAC-03): 640px 시프트 매칭 → 전체쌍 순서(유일한 해밀턴 경로) → 원본 ±5px 정밀
const plan = planStitch([{ image, crop: { top, bottom, left, right } }, …]); // 픽셀은 안 그림
const r = stitch(inputs);  // plan + image(RGBA). 실패: { ok:false, code, images? } → STITCH_ERROR_MESSAGES[code]
// 수동(T11): 순서를 주면 자동 순서 찾기를 건너뛰고, cuts[k]로 k번째 이음매에서 잘라 낼 원본 높이를 직접 준다(null = 자동)
planStitch(inputs, { order: [0, 2, 1], cuts: [480, null] }); // seams[k].manual

// OCR: tesseract.js createWorker를 주입. 언어별 인스턴스 재사용, PSM 바뀔 때만 setParameters, 취소 시 인스턴스 교체
const ocr = createTesseractOcr({ createWorker, workerOptions: { workerPath, corePath, langPath, gzip: true } });
const { lines } = await ocr.recognize(rgba, { psm: 7, rect, signal }); // lines: [{ text, confidence, bbox }] y순
```

| 공개 이름                                                                                                         | 설명                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `createOrbMatcher(cv, params?)` → `FeatureMatcher`                                                                | `match(image, templates, { signal, onProgress, params })`, `dispose()` |
| `DEFAULT_MATCH_PARAMS`, `featureCount(w, h)`                                                                      | 현행 파라미터, 특징점 개수 규칙                                        |
| `groupByPosition(hits, radius)`                                                                                   | inlier 순 대표 + 반경 안 대안 묶기                                     |
| `matchOverlap`, `checkSequencePair`, `orderScreens`                                                               | 시프트 매칭·순서(현행 receipt-matcher 규칙과 같음)                     |
| `sampleScreen`, `planStitch`, `renderStitch`, `stitch`, `STITCH_ERROR_MESSAGES`                                   | 샘플링·계획·합성                                                       |
| `createTesseractOcr`, `OcrEngine`, `encodeBmp`, `toResult`                                                        | OCR 계약·어댑터                                                        |
| `RgbaImage`, `GrayImage`, `Rect`, `CropPercent`, `cropRect`, `toGray`, `cropRgba`, `resizeRgba`, `resampleRegion` | 이미지 버퍼 유틸                                                       |
| `AbortError`, `resolveOpenCv`                                                                                     | 취소 오류, OpenCV 모듈 준비                                            |

- 테스트: 순수 부분은 `src/*.test.ts`. OpenCV·fixture를 쓰는 검증은 `tools/vision-check`(현행 대비 비교표 포함).
- 이미지는 기기 안에서만 처리한다. 이 패키지는 네트워크·저장소를 쓰지 않는다.
