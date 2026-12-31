import { beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  kind: 'factor-detail' as string,
  fail: false,
  asked: 0,
  crops: [] as unknown[],
}));
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({
    reset() {},
    release() {},
    ingest: async (f: { width: number; height: number }) => {
      fake.asked++;
      if (fake.fail) throw new Error('worker');
      const list = { x: 208, y: 1256, width: 820, height: 728 };
      return { id: 1, kind: fake.kind, list, width: f.width, height: f.height };
    },
  }),
}));
vi.mock('./image-io.ts', () => ({
  cropForRecognize: (_b: unknown, crop: unknown) => {
    fake.crops.push(crop);
    return { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  },
}));
const { photoForRecognize } = await import('./photo-input.ts');
const { ORIGINAL_FACTOR_CROP } = await import('./recognize/pixels.ts');

const NONE = { top: 0, bottom: 0, left: 0, right: 0 };
const bmp = { width: 1080, height: 2520 } as ImageBitmap;
const run = async (crop: typeof NONE) => {
  const { detail } = await photoForRecognize(bmp, crop, new AbortController().signal);
  return { detail, crop: fake.crops.at(-1) as typeof NONE };
};
beforeEach(() => {
  Object.assign(fake, { kind: 'factor-detail', fail: false, asked: 0, crops: [] });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1080, height: 2520 }));
});

it('자르지 않은 계승 상세 화면이면 인자 목록만 자른다. 자동으로 맞춘 자르기도 같다', async () => {
  for (const crop of [NONE, { ...ORIGINAL_FACTOR_CROP }]) {
    const r = await run(crop);
    expect(r.detail).toBe(true);
    expect(r.crop.left).toBeCloseTo((208 / 1080) * 100);
    expect(r.crop.top).toBeCloseTo(((1256 - 820 * 0.11) / 2520) * 100);
    expect(r.crop.bottom).toBeCloseTo(((2520 - 1984) / 2520) * 100);
  }
});
it('직접 자른 사진은 판별하지 않고 그대로 읽는다', async () => {
  const crop = { ...NONE, top: 40 };
  expect(await run(crop)).toEqual({ detail: false, crop });
  expect(fake.asked).toBe(0);
});
it('다른 화면이거나 판별하지 못하면 전처럼 읽는다', async () => {
  fake.kind = 'other';
  expect(await run(NONE)).toEqual({ detail: false, crop: NONE });
  fake.fail = true;
  expect(await run(NONE)).toEqual({ detail: false, crop: NONE });
});
