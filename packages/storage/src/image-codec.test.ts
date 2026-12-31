import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserImageCodec, DEFAULT_THUMB } from './image-codec.ts';

/** 캔버스 그리기 순서와 인자를 고정한다(실제 디코딩은 e2e가 본다) */
const bitmap = { width: 1080, height: 2340, close: vi.fn() };
const out = new Blob(['thumb'], { type: 'image/webp' });
const context = () => ({ imageSmoothingQuality: 'low', drawImage: vi.fn() });

afterEach(() => {
  vi.unstubAllGlobals();
  bitmap.close.mockReset();
});

describe('browserImageCodec', () => {
  it('OffscreenCanvas로 썸네일을 만든다', async () => {
    const ctx = context();
    const convertToBlob = vi.fn(async () => out);
    const made: number[][] = [];
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(w: number, h: number) {
          made.push([w, h]);
        }
        getContext = () => ctx;
        convertToBlob = convertToBlob;
      },
    );
    const r = await browserImageCodec.analyze(new Blob(['x']), DEFAULT_THUMB);
    expect(r).toEqual({ width: 1080, height: 2340, thumb: out });
    expect(made).toEqual([[256, 555]]);
    expect(ctx.imageSmoothingQuality).toBe('high');
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 256, 555);
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/webp', quality: 0.82 });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('OffscreenCanvas가 없으면 canvas 요소를 쓴다', async () => {
    const ctx = context();
    let result: Blob | null = out;
    const args: unknown[] = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toBlob: (cb: (b: Blob | null) => void, ...rest: unknown[]) => {
        args.push(rest);
        cb(result);
      },
    };
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('document', { createElement: () => canvas });
    const r = await browserImageCodec.analyze(new Blob(['x']), DEFAULT_THUMB);
    expect(r.thumb).toBe(out);
    expect([canvas.width, canvas.height]).toEqual([256, 555]);
    expect(ctx.imageSmoothingQuality).toBe('high');
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 256, 555);
    expect(args).toEqual([['image/webp', 0.82]]);

    result = null;
    await expect(browserImageCodec.analyze(new Blob(['x']), DEFAULT_THUMB)).rejects.toThrow(
      '썸네일을 만들지 못했습니다',
    );
    expect(bitmap.close).toHaveBeenCalledTimes(2); // 실패해도 닫는다
  });

  it('쓸 수 없는 환경이면 예외', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    await expect(browserImageCodec.analyze(new Blob(['x']), DEFAULT_THUMB)).rejects.toThrow(
      '이 환경에서는 이미지를 해석할 수 없습니다',
    );
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => null;
      },
    );
    await expect(browserImageCodec.analyze(new Blob(['x']), DEFAULT_THUMB)).rejects.toThrow(
      'canvas를 쓸 수 없습니다',
    );
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
});
