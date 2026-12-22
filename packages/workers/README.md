# @uma/workers — Worker 프로토콜·풀·비전 Worker·OCR 서비스(T03)

```ts
// 1) 일반: 요청 id·진행률·취소·오류 코드
import { createWorkerClient, exposeWorker, pool, createPool, withTransfer, isAbort } from '@uma/workers';
// Worker 안
exposeWorker({ async heavy(args: { n: number }, ctx) { ctx.progress({ done: 1 }); if (ctx.signal.aborted) …; return 42; } }, self);
// 메인
const p = pool<MyApi>('my', () => new Worker(new URL('./my.worker.ts', import.meta.url), { type: 'module' }), 1);
const v = await p.call('heavy', { n: 1 }, { onProgress, signal, transfer: [buf] }); // 오류는 WorkerError(code)

// 2) 비전 Worker(OpenCV.js + ORB 템플릿, 앱 전체에서 하나 재사용)
import { visionWorker, absoluteAssetBase } from '@uma/workers/vision';
const r = await visionWorker().call('matchOwnership', { image, kind: 'cards', assetBase: absoluteAssetBase(ASSET_BASE) },
  { onProgress: (p) => p.stage /* engine | templates | match(done,total) */, signal, transfer: [image.data.buffer] });
await visionWorker().call('stitch', { inputs, opts }); // @uma/vision stitch를 Worker에서

// 실시간 인식(T04): @uma/capture의 FrameAnalyzerPort. 프레임(ImageBitmap)은 Worker로 소유권 이전,
// 판별·스크롤·LSH ORB 대조·돌파·인자 카드 찾기는 Worker 안(OffscreenCanvas). 최근 3장만 메모리에.
const analyzer = frameAnalyzerClient(absoluteAssetBase(ASSET_BASE));

// 3) OCR(메인에서 호출, tesseract.js가 자체 Worker에서 인식)
import { ocrEngine } from '@uma/workers/ocr';
const { lines } = await ocrEngine(absoluteAssetBase(ASSET_BASE)).recognize(rgba, { psm: 11, signal });

// 4) 이미지 읽기·자르기(캔버스, 화면 공용)
import { imagesFromClipboard, readPixel, readRegion } from '@uma/workers/image-io';
const { image, canvas } = readRegion(bitmap, { x, y, width, height }, outWidth, outHeight);
```

| 동작        | 내용                                                                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 취소        | `signal` abort → 즉시 `WorkerError('aborted')`로 끝나고 Worker에 cancel 전달. 처리기가 1.5초 안에 끝내지 않으면 Worker를 종료하고 다음 요청에서 새로 만든다                                               |
| 오류        | `{ code, message }`. `aborted`, `unknown-method`, `crashed`, 처리기가 단 코드(`templates-unavailable`, `templates-corrupt`)                                                                               |
| 템플릿 캐시 | Worker 메모리(같은 세션) + Cache Storage(`uma-vision-v1`, 키 = 종류 + binSha256). sha 검사 후 저장, 바뀌면 옛 항목 삭제 → 두 번째 실행·새로고침 뒤에도 `.bin`을 다시 받지 않는다                          |
| OCR 파일    | `assets/ocr/`(worker.min.js, tesseract-core-*-lstm.wasm.js, kor·eng.traineddata.gz = tessdata 4.0.0_best_int, eng는 `kor+eng`로 읽을 때만 내려받는다). `tools/vite-static`이 내보낸다. 외부 CDN 접속 없음 |
| 라이선스    | `ENGINE_LICENSES`(OpenCV.js·tesseract.js·Tesseract/tessdata, Apache-2.0) → 설정 > 정보                                                                                                                    |

- OCR 준비(엔진·학습 데이터)에 실패하면 그 Worker를 끝내고, 같은 언어는 잠시(1초, 연달아 실패하면 5초까지) 같은 오류를 바로 돌려준다. 그 뒤 요청에서 다시 만든다.
- 사진은 Worker로 소유권을 넘겨(transfer) 복사 없이 처리하며, 어디로도 보내지 않는다.
