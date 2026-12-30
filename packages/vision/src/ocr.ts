/**
 * OCR 엔진 계약과 tesseract.js 어댑터(FAC-03·SPB-02 공용, 안드로이드 ML Kit는 T19가 같은 계약으로).
 *
 * - tesseract.js의 createWorker는 호출하는 쪽이 주입한다(경로·학습 데이터 위치도 주입).
 * - 언어별 인스턴스를 한 번 만들어 재사용한다(현행은 인식마다 생성·종료).
 * - 페이지 분할 모드(PSM)는 요청마다 바꿀 수 있고, 바뀔 때만 setParameters를 부른다.
 * - 취소는 그 요청만 끝낸다. 같은 인스턴스를 기다리는 요청이 더 없을 때만 인스턴스를 종료하고 다음 요청 때 새로 만든다
 *   (tesseract는 중간 취소가 없다). 다른 요청이 있으면 읽던 것은 버릴 결과로 끝까지 읽는다.
 *   취소한 뒤 한참 아무것도 끝나지 않으면(워커가 멈춤) 인스턴스를 버리고 기다리던 요청을 새 인스턴스에서 한 번 다시 읽는다.
 */
import type { Rect, RgbaImage } from './image.ts';
import { AbortError } from './orb.ts';

export interface OcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrLine {
  text: string;
  /** 0~100 */
  confidence: number;
  bbox: OcrBox;
}

export interface OcrResult {
  text: string;
  /** 위→아래(y0) 순 */
  lines: OcrLine[];
}

export type OcrLang = 'kor' | 'eng' | 'kor+eng';

/** tesseract 페이지 분할 모드: 6 블록, 7 한 줄, 11 흩어진 글자(현행 기본) */
export type PageSegMode = 3 | 4 | 6 | 7 | 8 | 11 | 13;

export interface OcrOptions {
  lang?: OcrLang;
  /** 이 영역만 읽는다(원본 좌표) */
  rect?: Rect;
  psm?: PageSegMode;
  signal?: AbortSignal;
}

/** RGBA 버퍼 또는 tesseract가 직접 읽는 입력(Blob·ArrayBuffer·캔버스 등) */
export type OcrSource = RgbaImage | ArrayBuffer | Uint8Array | object;

export interface OcrEngine {
  /** 한 번에 한글과 영문을 모두 읽어 lang을 바꿔도 같다(안드로이드 ML Kit): 영문 때문에 다시 읽을 까닭이 없다 */
  readonly anyLang?: boolean;
  recognize(image: OcrSource, opts?: OcrOptions): Promise<OcrResult>;
  /** 인스턴스를 모두 종료한다 */
  dispose(): Promise<void>;
}

// ── tesseract.js 어댑터 ────────────────────────────────

/** 어댑터가 쓰는 tesseract.js 워커의 최소 모양 */
export interface TesseractWorkerLike {
  setParameters(params: Record<string, string>): Promise<unknown>;
  recognize(
    image: unknown,
    options?: { rectangle?: { left: number; top: number; width: number; height: number } },
    output?: Record<string, boolean>,
  ): Promise<{ data: TesseractPage }>;
  terminate(): Promise<unknown>;
}

interface TesseractPage {
  text?: string;
  blocks?:
    | {
        paragraphs?: { lines?: { text: string; confidence: number; bbox: OcrBox }[] }[];
      }[]
    | null;
}

export type TesseractCreateWorker = (
  lang: string,
  oem: number,
  options: Record<string, unknown>,
) => Promise<TesseractWorkerLike>;

export interface TesseractOcrOptions {
  createWorker: TesseractCreateWorker;
  /** workerPath·corePath·langPath·gzip 등 tesseract.js 옵션(로컬 경로로 넘긴다) */
  workerOptions?: Record<string, unknown>;
  defaultLang?: OcrLang;
  /** 기본 PSM(현행 11) */
  defaultPsm?: PageSegMode;
}

const isRgba = (v: unknown): v is RgbaImage =>
  !!v &&
  typeof v === 'object' &&
  'width' in v &&
  'height' in v &&
  'data' in v &&
  (v as RgbaImage).data.length === (v as RgbaImage).width * (v as RgbaImage).height * 4;

/**
 * 준비에 연달아 count번 실패한 언어를 다시 만들기까지 쉬는 시간: 1초, 2초, 4초, 그 뒤로 5초.
 * 실시간 인식은 초당 여러 번 부르므로 그때마다 만들지 않게 하되, 한 번 끊긴 것은 곧바로 다시 되게 짧게 시작한다.
 */
const retryDelay = (count: number): number => Math.min(5_000, 1_000 * 2 ** (count - 1));

/** 취소가 있은 뒤 이만큼 지나도 끝난 요청이 하나도 없으면 멈춘 것으로 본다. 느린 기기의 큰 사진보다 넉넉히 길게 */
const STALL_MS = 30_000;

export function createTesseractOcr(o: TesseractOcrOptions): OcrEngine {
  interface Slot {
    worker: Promise<TesseractWorkerLike>;
    psm: PageSegMode | null;
    queue: Promise<unknown>;
    /** 종료됨(모두 취소·멈춤·dispose) */
    dead: boolean;
    /** 끝난 요청 수(취소·실패 포함): 멈췄는지 볼 때 쓴다 */
    settled: number;
    /** 멈춰서 버렸다: 기다리던 요청은 새 인스턴스에서 다시 읽는다 */
    stalled: boolean;
    /** 진행·대기 중인 요청의 reject: 슬롯을 종료하면 모두 끝낸다(종료한 워커는 응답하지 않는다) */
    waiters: Set<(e: Error) => void>;
  }
  const slots = new Map<OcrLang, Slot>();
  /** 언어별 준비 실패(성공하면 지운다) */
  const failures = new Map<OcrLang, { at: number; error: unknown; count: number }>();
  const defaultPsm = o.defaultPsm ?? 11;

  const slotFor = (lang: OcrLang): Slot => {
    let s = slots.get(lang);
    if (!s) {
      const failed = failures.get(lang);
      const elapsed = failed ? Date.now() - failed.at : Infinity;
      // 시계가 뒤로 가면(음수) 기다리지 않는다
      if (failed && elapsed >= 0 && elapsed < retryDelay(failed.count)) throw failed.error;
      const worker = o.createWorker(lang, 1, { ...o.workerOptions });
      const slot: Slot = {
        worker,
        psm: null,
        queue: Promise.resolve(),
        dead: false,
        settled: 0,
        stalled: false,
        waiters: new Set(),
      };
      worker.then(
        () => failures.delete(lang),
        (error: unknown) => {
          // 이미 취소·종료한 슬롯이면 실패로 세지 않는다(그 뒤에 새로 만든 슬롯도 건드리지 않는다)
          if (slot.dead) return;
          slots.delete(lang);
          failures.set(lang, { at: Date.now(), error, count: (failed?.count ?? 0) + 1 });
        },
      );
      slots.set(lang, slot);
      s = slot;
    }
    return s;
  };

  const kill = (lang: OcrLang, s: Slot) => {
    if (slots.get(lang) === s) slots.delete(lang);
    s.dead = true;
    for (const fail of [...s.waiters]) fail(new OcrResetError());
    s.waiters.clear();
    void s.worker.then((w) => w.terminate()).catch(() => undefined);
  };

  const read = async (image: OcrSource, opts: OcrOptions, retried: boolean): Promise<OcrResult> => {
    const lang = opts.lang ?? o.defaultLang ?? 'kor';
    const psm = opts.psm ?? defaultPsm;
    const signal = opts.signal;
    if (signal?.aborted) throw new AbortError();
    const s = slotFor(lang);
    const job = s.queue.then(async () => {
      if (signal?.aborted) throw new AbortError();
      if (s.dead) throw new OcrResetError();
      const w = await s.worker;
      if (signal?.aborted) throw new AbortError();
      if (s.psm !== psm) {
        await w.setParameters({
          tessedit_pageseg_mode: String(psm),
          preserve_interword_spaces: '1',
        });
        s.psm = psm;
      }
      const input = isRgba(image) ? encodeBmp(image) : image;
      const rectangle = opts.rect && {
        left: opts.rect.x,
        top: opts.rect.y,
        width: opts.rect.width,
        height: opts.rect.height,
      };
      const { data } = await w.recognize(input, rectangle ? { rectangle } : {}, {
        text: true,
        blocks: true,
      });
      return toResult(data);
    });
    s.queue = job.catch(() => undefined).then(() => void s.settled++);
    const result = new Promise<OcrResult>((resolve, reject) => {
      const fail = (e: Error) => {
        done();
        reject(e);
      };
      const done = () => {
        s.waiters.delete(fail);
        signal?.removeEventListener('abort', onAbort);
      };
      s.waiters.add(fail);
      // 다른 호출자가 아직 기다리면 인스턴스를 남긴다: 취소한 것이 대기 중이면 차례가 와도 읽지 않고 넘어간다
      const onAbort = () => {
        done();
        reject(new AbortError());
        if (!s.waiters.size) return kill(lang, s);
        const seen = s.settled;
        setTimeout(() => {
          if (s.dead || !s.waiters.size || s.settled !== seen) return;
          s.stalled = true;
          kill(lang, s);
        }, STALL_MS);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      job.then(
        (v) => {
          done();
          resolve(v);
        },
        (e: unknown) => {
          done();
          reject(e);
        },
      );
    });
    return result.catch((e: unknown) => {
      if (e instanceof OcrResetError && s.stalled && !retried) return read(image, opts, true);
      throw e;
    });
  };

  return {
    recognize: (image, opts = {}) => read(image, opts, false),
    async dispose() {
      const all = [...slots.entries()];
      slots.clear();
      failures.clear();
      for (const [lang, s] of all) kill(lang, s);
      await Promise.all(all.map(([, s]) => s.worker.then(() => 0).catch(() => 0)));
    },
  };
}

/** 인스턴스를 종료(dispose)했거나 두 번 이어 멈춰서 끝난 요청(다시 시도하면 새 인스턴스로 읽는다) */
export class OcrResetError extends Error {
  override name = 'OcrResetError';
  readonly code = 'ocr-reset';
  constructor() {
    super('OCR 인스턴스가 다시 시작되었습니다');
  }
}

export function toResult(page: TesseractPage): OcrResult {
  const lines: OcrLine[] = [];
  for (const b of page.blocks ?? [])
    for (const p of b.paragraphs ?? [])
      for (const l of p.lines ?? [])
        lines.push({ text: l.text.trim(), confidence: l.confidence, bbox: { ...l.bbox } });
  lines.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  return { text: page.text ?? lines.map((l) => l.text).join('\n'), lines };
}

/**
 * RGBA → 24비트 BMP(무압축). tesseract(Leptonica)가 환경과 관계없이 읽는 형식이다.
 * 알파는 흰 배경에 합성한다.
 */
export function encodeBmp(img: RgbaImage): Uint8Array {
  const { width, height, data } = img;
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const size = 54 + rowBytes * height;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  out[0] = 0x42; // B
  out[1] = 0x4d; // M
  v.setUint32(2, size, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, width, true);
  v.setInt32(22, height, true); // 양수 = 아래에서 위로
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, rowBytes * height, true);
  v.setInt32(38, 2835, true);
  v.setInt32(42, 2835, true);
  for (let y = 0; y < height; y++) {
    let o = 54 + (height - 1 - y) * rowBytes;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3]! / 255;
      const blend = (c: number) => Math.round(c * a + 255 * (1 - a));
      out[o++] = blend(data[i + 2]!);
      out[o++] = blend(data[i + 1]!);
      out[o++] = blend(data[i]!);
    }
  }
  return out;
}
