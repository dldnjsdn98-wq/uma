/**
 * 분석기의 프레임 보관. 메모리에만 두고, 흐름(stream)마다 최근 keep장만 남긴다.
 */
import type { RgbaImage } from './image.ts';

interface StoredFrame {
  pixels: RgbaImage;
  stream: string;
  /** 확대 배율(게임 영역 폭 기준, 1 이상) */
  upscale: number;
  /** 보유 말 카드 대조용 확대 배율(게임 열 폭 기준) */
  cardUpscale: number;
}

export interface FrameStore {
  /** 프레임을 넣고 그 흐름의 오래된 프레임을 버린다 */
  add(id: number, frame: StoredFrame): void;
  /** 버린 프레임이면 오류 */
  pixels(id: number): RgbaImage;
  /** 버린 프레임이면 1 */
  scale(id: number, of: 'upscale' | 'cardUpscale'): number;
  release(id: number): void;
  /** stream을 주면 그 흐름만 비운다 */
  clear(stream?: string): void;
}

export function createFrameStore(keep: number): FrameStore {
  const frames = new Map<number, StoredFrame>();
  return {
    add(id, frame) {
      frames.set(id, frame);
      // 보관 상한은 흐름마다(다른 파이프라인이 쓰는 중인 프레임을 지우지 않게)
      const mine = [...frames.keys()].filter((k) => frames.get(k)!.stream === frame.stream);
      for (const k of mine.slice(0, Math.max(0, mine.length - keep)))
        if (k !== id) frames.delete(k);
    },
    pixels(id) {
      const f = frames.get(id);
      if (!f) throw new Error(`frame ${id} released`);
      return f.pixels;
    },
    scale: (id, of) => frames.get(id)?.[of] ?? 1,
    release(id) {
      frames.delete(id);
    },
    clear(stream) {
      if (stream === undefined) frames.clear();
      else for (const [k, f] of frames) if (f.stream === stream) frames.delete(k);
    },
  };
}
