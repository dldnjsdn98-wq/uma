/**
 * 샘플러(CAP-02 성능): 초당 fps장만 통과시키고, 직전에 통과한 프레임과 거의 같으면 건너뛴다.
 * 건너뛴 프레임은 바로 close()해 메모리를 돌려준다. 시각은 프레임의 at(소스 기준)을 쓴다(영상·테스트에서도 결정적).
 */
import { isRgbaPixels, type Frame, type FrameSource } from '@uma/schema/capture';
import { closeFrame } from './frame.ts';

/** 프레임 서명: 작은 회색조(기본 16×16). 비교만 하므로 정밀할 필요 없다 */
export type Signature = Uint8Array;

export const SIGNATURE_SIZE = 16;

/** RGBA에서 서명(면적 평균) */
export function rgbaSignature(
  p: { width: number; height: number; data: ArrayLike<number> },
  size = SIGNATURE_SIZE,
): Signature {
  const out = new Uint8Array(size * size);
  const cw = p.width / size;
  const ch = p.height / size;
  const stepX = Math.max(1, Math.floor(cw / 4));
  const stepY = Math.max(1, Math.floor(ch / 4));
  for (let gy = 0; gy < size; gy++)
    for (let gx = 0; gx < size; gx++) {
      let s = 0;
      let n = 0;
      const x0 = Math.floor(gx * cw);
      const y0 = Math.floor(gy * ch);
      const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cw));
      const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * ch));
      for (let y = y0; y < y1; y += stepY)
        for (let x = x0; x < x1; x += stepX) {
          const o = (y * p.width + x) * 4;
          s += p.data[o]! * 0.299 + p.data[o + 1]! * 0.587 + p.data[o + 2]! * 0.114;
          n++;
        }
      out[gy * size + gx] = n ? Math.round(s / n) : 0;
    }
  return out;
}

/** 서명 차이: 칸별 밝기 차 평균(0~255) */
export function signatureDistance(a: Signature, b: Signature): number {
  if (a.length !== b.length) return 255;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
  return s / a.length;
}

/**
 * 브라우저 기본 서명: ImageBitmap을 작은 OffscreenCanvas에 그려 읽는다(16×16, GPU 축소라 1ms 안팎).
 * OffscreenCanvas가 없으면 null(건너뛰기 없이 모두 통과).
 */
export function defaultSignature(frame: Frame): Signature | null {
  if (isRgbaPixels(frame.pixels)) return rgbaSignature(frame.pixels);
  if (typeof OffscreenCanvas === 'undefined') return null;
  const c = new OffscreenCanvas(SIGNATURE_SIZE, SIGNATURE_SIZE);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(frame.pixels as unknown as CanvasImageSource, 0, 0, SIGNATURE_SIZE, SIGNATURE_SIZE);
  return rgbaSignature(ctx.getImageData(0, 0, SIGNATURE_SIZE, SIGNATURE_SIZE));
}

export interface SamplerOptions {
  /** 초당 최대 프레임(기본 3, 2~4 권장) */
  fps?: number;
  /** 직전 통과 프레임과 비슷하면 건너뛴다(기본 true). 함수면 프레임마다 다시 묻는다(화면에 따라 바꿀 때) */
  skipSimilar?: boolean | (() => boolean);
  /** 서명 차이가 이 값 미만이면 비슷함(기본 1.5) */
  threshold?: number;
  /** 비슷해도 이 시간(ms)이 지나면 한 장 통과(기본 2000, 다수결 표를 모으려고) */
  keepAliveMs?: number;
  signature?: (f: Frame) => Signature | null;
}

export interface SamplerStats {
  seen: number;
  passed: number;
  skippedRate: number;
  skippedSimilar: number;
}

export interface Sampler {
  frames(): AsyncIterable<Frame>;
  readonly stats: SamplerStats;
}

export function createSampler(source: FrameSource, opts: SamplerOptions = {}): Sampler {
  const fps = Math.max(0.1, opts.fps ?? 3);
  const interval = 1000 / fps;
  const skip = opts.skipSimilar ?? true;
  const skipping = typeof skip === 'function' ? skip : () => skip;
  const threshold = opts.threshold ?? 1.5;
  const keepAlive = opts.keepAliveMs ?? 2000;
  const sign = opts.signature ?? defaultSignature;
  const stats: SamplerStats = { seen: 0, passed: 0, skippedRate: 0, skippedSimilar: 0 };
  return {
    stats,
    async *frames() {
      let lastAt = -Infinity;
      let lastSig: Signature | null = null;
      for await (const f of source.frames()) {
        stats.seen++;
        // 반 프레임 간격 오차는 허용(30fps 소스에서 3fps를 고를 때 박자가 밀리지 않게)
        if (f.at - lastAt < interval - 1000 / 120) {
          stats.skippedRate++;
          closeFrame(f);
          continue;
        }
        if (skipping()) {
          const sig = sign(f);
          if (
            sig &&
            lastSig &&
            f.at - lastAt < keepAlive &&
            signatureDistance(sig, lastSig) < threshold
          ) {
            stats.skippedSimilar++;
            closeFrame(f);
            continue;
          }
          lastSig = sig;
        } else lastSig = null;
        lastAt = f.at;
        stats.passed++;
        yield f;
      }
    },
  };
}
