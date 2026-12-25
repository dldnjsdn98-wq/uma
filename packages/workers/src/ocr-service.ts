/**
 * 앱 공용 OCR 엔진(메인 스레드에서 호출, 인식은 tesseract.js가 만든 자체 Worker에서).
 * 런타임·학습 데이터는 앱이 함께 내보낸 로컬 파일을 쓰고 외부 CDN에 접속하지 않는다.
 * 경로: `<base>/ocr/` 아래 worker.min.js, tesseract-core-*.wasm(.js), kor·eng.traineddata.gz (tools/vite-static)
 *
 *   const ocr = ocrEngine(absoluteAssetBase(ASSET_BASE));
 *   const { lines } = await ocr.recognize(imageData, { psm: 7, signal });
 */
import { createWorker } from 'tesseract.js';
import { createTesseractOcr, type OcrEngine, type TesseractCreateWorker } from '@uma/vision';
import { joinUrl } from '@uma/assets';

let engine: { base: string; ocr: OcrEngine } | null = null;

/** 앱이 넣어 주는 OCR 엔진 공급자(안드로이드 ML Kit 등, T19). 있으면 tesseract 대신 이것을 쓴다 */
export type OcrProvider = (assetBase: string) => OcrEngine;
let provider: OcrProvider | null = null;

/**
 * 앱 진입점이 실행 중에 OCR 엔진 공급자를 넣는다(T19 결정: 앱 주입, Platform 계약은 그대로).
 * 기능 코드는 계속 `ocrEngine(base)`로 받는다. null을 넣으면 기본(tesseract.js)으로 돌아간다.
 */
export function setOcrProvider(next: OcrProvider | null): void {
  provider = next;
}

/**
 * tesseract.js 7은 학습 데이터를 못 받으면 createWorker가 성공도 실패도 하지 않아 인식이 끝없이 기다리고,
 * 만들어 둔 Worker도 끝내지 않는다(손잡이를 주지 않는다). 오류를 받으면 Worker를 끝내고 실패로 끝낸다.
 * 다시 만드는 간격은 createTesseractOcr가 정한다.
 */
export const settling =
  (create: TesseractCreateWorker): TesseractCreateWorker =>
  (lang, oem, options) =>
    new Promise((resolve, reject) => {
      let settled = false;
      let workers: Worker[] = [];
      // 준비가 끝난 뒤의 인식 오류도 errorHandler로 온다: 그때는 요청마다 따로 실패하므로 여기서는 무시한다
      const fail = (e: unknown) => {
        if (settled) return;
        settled = true;
        for (const w of workers) w.terminate();
        reject(
          e instanceof Error
            ? e
            : new Error(`OCR 준비 실패: ${e ? String(e) : '파일을 받지 못함'}`),
        );
      };
      const made = catchWorkers(() => create(lang, oem, { ...options, errorHandler: fail }));
      workers = made.workers;
      // 부르는 도중에 실패했으면(위 fail이 먼저 돌았으면) 이제 끝낸다
      if (settled) for (const w of workers) w.terminate();
      made.result.then((worker) => {
        settled = true;
        resolve(worker);
      }, fail);
    });

/**
 * run이 부르는 즉시 만드는 Worker를 함께 돌려준다. tesseract.js는 createWorker를 부르는 즉시 Worker를 만든다.
 * 전역 Worker는 run이 돌아오면 바로 되돌리므로 다른 코드가 만드는 Worker는 섞이지 않는다.
 */
function catchWorkers<T>(run: () => T): { result: T; workers: Worker[] } {
  const workers: Worker[] = [];
  const Original = globalThis.Worker;
  if (typeof Original === 'undefined') return { result: run(), workers };
  globalThis.Worker = class extends Original {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      workers.push(this);
    }
  };
  try {
    return { result: run(), workers };
  } finally {
    globalThis.Worker = Original;
  }
}

export function ocrEngine(assetBase: string): OcrEngine {
  if (provider) return provider(assetBase);
  if (engine?.base === assetBase) return engine.ocr;
  void engine?.ocr.dispose();
  const dir = joinUrl(assetBase, 'ocr');
  const ocr = createTesseractOcr({
    createWorker: settling(createWorker as unknown as TesseractCreateWorker),
    workerOptions: {
      workerPath: `${dir}/worker.min.js`,
      corePath: dir,
      langPath: dir,
      gzip: true,
      workerBlobURL: false,
      // 학습 데이터는 브라우저 IndexedDB에 캐시(tesseract.js 기본 동작)
      cacheMethod: 'write',
    },
    defaultLang: 'kor',
  });
  engine = { base: assetBase, ocr };
  return ocr;
}

/** OCR 인스턴스를 모두 종료한다(화면을 떠날 때 메모리를 돌려받고 싶을 때) */
export async function disposeOcr(): Promise<void> {
  const e = engine;
  engine = null;
  await e?.ocr.dispose();
}
