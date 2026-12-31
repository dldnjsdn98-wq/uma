import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCanvas2d, imagesFromClipboard, readPixel, readRegion } from './image-io.ts';

const drawn: unknown[][] = [];

/** 그리기 인자를 기록하고 getImageData로 크기에 맞는 버퍼를 주는 가짜 캔버스 */
class FakeCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext(kind: string, opts: unknown) {
    expect([kind, opts]).toEqual(['2d', { willReadFrequently: true }]);
    return {
      imageSmoothingQuality: 'low',
      drawImage(this: { imageSmoothingQuality: string }, ...args: unknown[]) {
        drawn.push([...args.slice(1), this.imageSmoothingQuality]);
      },
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i),
      }),
    };
  }
}

const bitmap = {} as ImageBitmap;

beforeEach(() => {
  drawn.length = 0;
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
});
afterEach(() => vi.unstubAllGlobals());

describe('이미지 읽기·자르기', () => {
  it('영역을 지정한 크기로 그려 RGBA와 캔버스를 준다', () => {
    const r = readRegion(bitmap, { x: 10, y: 20, width: 300, height: 400 }, 3, 4);
    expect(drawn).toEqual([[10, 20, 300, 400, 0, 0, 3, 4, 'high']]);
    expect(r.image).toMatchObject({ width: 3, height: 4 });
    expect(r.image.data).toHaveLength(3 * 4 * 4);
    expect(r.canvas).toMatchObject({ width: 3, height: 4 });
  });

  it('한 점의 색을 읽는다', () => {
    expect(readPixel(bitmap, 7, 8)).toEqual([0, 1, 2]);
    expect(drawn[0]!.slice(0, 8)).toEqual([7, 8, 1, 1, 0, 0, 1, 1]);
  });

  it('OffscreenCanvas가 없으면 canvas 요소를 쓴다', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const createElement = vi.fn(() => ({ getContext: () => ({}) }));
    vi.stubGlobal('document', { createElement });
    expect(createCanvas2d(5, 6).canvas).toMatchObject({ width: 5, height: 6 });
    expect(createElement).toHaveBeenCalledWith('canvas');
  });

  it('2D 컨텍스트를 못 만들면 오류를 낸다', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    expect(() => createCanvas2d(1, 1)).toThrow();
  });
});

describe('클립보드', () => {
  const item = (kind: string, type: string, file: unknown) => ({
    kind,
    type,
    getAsFile: () => file,
  });
  const paste = (items: unknown[]) => ({ clipboardData: { items } }) as unknown as ClipboardEvent;

  it('이미지 파일만 순서대로 꺼낸다', () => {
    const items = [
      item('string', 'text/plain', null),
      item('file', 'image/png', 'a'),
      item('file', 'application/pdf', 'b'),
      item('file', 'image/webp', null),
      item('file', 'image/jpeg', 'c'),
    ];
    expect(imagesFromClipboard(paste(items))).toEqual(['a', 'c']);
  });

  it('클립보드 자료가 없으면 빈 목록', () => {
    expect(imagesFromClipboard({ clipboardData: null } as ClipboardEvent)).toEqual([]);
  });
});
