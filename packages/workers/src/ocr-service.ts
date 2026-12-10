/**
 * 앱 공용 OCR 엔진(메인 스레드에서 호출, 인식은 tesseract.js가 만든 자체 Worker에서).
 * 런타임·학습 데이터는 앱이 함께 내보낸 로컬 파일을 쓰고 외부 CDN에 접속하지 않는다.
 * 경로: `<base>/ocr/` 아래 worker.min.js, tesseract-core-*.wasm(.js), kor.traineddata.gz (tools/vite-static)
 *
 *   const ocr = ocrEngine(absoluteAssetBase(ASSET_BASE));
 *   const { lines } = await ocr.recognize(imageData, { psm: 7, signal });
 */
import { createWorker } from 'tesseract.js';
import { createTesseractOcr, type OcrEngine, type TesseractCreateWorker } from '@uma/vision';
import { joinUrl } from '@uma/assets';

let engine: { base: string; ocr: OcrEngine } | null = null;

export function ocrEngine(assetBase: string): OcrEngine {
  if (engine?.base === assetBase) return engine.ocr;
  void engine?.ocr.dispose();
  const dir = joinUrl(assetBase, 'ocr');
  const ocr = createTesseractOcr({
    createWorker: createWorker as unknown as TesseractCreateWorker,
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
