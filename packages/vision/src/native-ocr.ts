/**
 * 네이티브 OCR 어댑터(안드로이드 ML Kit 한국어 인식, T19) → OcrEngine.
 * 네이티브 다리는 `NativeOcrPort`로 주입한다(@uma/platform의 android 구현이 만든다).
 *
 * - 그림은 인코딩된 바이트로 넘긴다. RGBA는 BMP로 감싼다(안드로이드 BitmapFactory가 그대로 읽는다).
 * - rect는 네이티브가 잘라서 읽고 상자 좌표를 원본 기준으로 되돌려 준다.
 * - ML Kit는 언어 모델 하나(한국어, 라틴 문자 포함)라 lang·psm은 무시한다.
 * - 신뢰도는 ML Kit 0~1을 tesseract와 같은 0~100으로 바꾼다. 신뢰도를 주지 않는 기기는 -1.
 */
import type { Rect } from './image.ts';
import { encodeBmp, type OcrEngine, type OcrLine, type OcrResult, type OcrSource } from './ocr.ts';
import { AbortError } from './orb.ts';

export interface NativeOcrLine {
  text: string;
  /** 0~1(없으면 생략) */
  confidence?: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface NativeOcrPort {
  recognize(req: { bytes: Uint8Array; rect?: Rect }): Promise<{ lines: NativeOcrLine[] }>;
}

const isRgbaLike = (v: unknown): v is { width: number; height: number; data: Uint8Array } =>
  !!v &&
  typeof v === 'object' &&
  'width' in v &&
  'height' in v &&
  'data' in v &&
  (v as { data: ArrayLike<number> }).data?.length ===
    (v as { width: number }).width * (v as { height: number }).height * 4;

async function toBytes(image: OcrSource): Promise<Uint8Array> {
  if (isRgbaLike(image)) return encodeBmp(image);
  if (image instanceof Uint8Array) return image;
  if (image instanceof ArrayBuffer) return new Uint8Array(image);
  const blob = image as { arrayBuffer?: () => Promise<ArrayBuffer> };
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  throw new TypeError('네이티브 OCR: RGBA·바이트·Blob만 읽을 수 있습니다');
}

export function createNativeOcr(port: NativeOcrPort): OcrEngine {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    anyLang: true,
    async recognize(image, opts = {}) {
      const { signal, rect } = opts;
      if (signal?.aborted) throw new AbortError();
      const bytes = await toBytes(image);
      // ML Kit 인식기는 하나를 차례로 쓴다(동시에 여러 장을 넘기면 메모리만 늘어난다)
      const job = queue.then(async (): Promise<OcrResult> => {
        if (signal?.aborted) throw new AbortError();
        const r = await port.recognize(rect ? { bytes, rect } : { bytes });
        if (signal?.aborted) throw new AbortError();
        const lines: OcrLine[] = r.lines
          .map((l) => ({
            text: l.text.trim(),
            confidence: l.confidence == null ? -1 : Math.round(l.confidence * 1000) / 10,
            bbox: { ...l.bbox },
          }))
          .filter((l) => l.text.length > 0)
          .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
        return { text: lines.map((l) => l.text).join('\n'), lines };
      });
      queue = job.catch(() => undefined);
      return job;
    },
    async dispose() {
      await queue.catch(() => undefined);
    },
  };
}
