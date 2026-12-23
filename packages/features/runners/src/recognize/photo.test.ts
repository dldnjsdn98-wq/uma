import { expect, it } from 'vitest';
import type { OcrEngine } from '@uma/vision';
import { readPhoto } from './photo.ts';

const names = {
  names: { byId: () => undefined, match: () => null },
  index: { byId: () => undefined },
  uniqueIds: [],
};
const blank = { width: 300, height: 200, data: new Uint8ClampedArray(300 * 200 * 4).fill(255) };
const engine = (confidence: number): OcrEngine => ({
  recognize: () =>
    Promise.resolve({
      text: '',
      lines: [{ text: '모르는 이름', confidence, bbox: { x0: 10, y0: 10, x1: 120, y1: 34 } }],
    }),
  dispose: () => Promise.resolve(),
});

it('못 찾은 줄은 흐릿하게 읽은 것만 버린다. 확신도를 모르면(-1) 알린다', async () => {
  const unknown = async (c: number) =>
    (await readPhoto(blank, { ocr: engine(c), names })).skills.unknown;
  expect(await unknown(95)).toEqual(['모르는 이름']);
  expect(await unknown(-1)).toEqual(['모르는 이름']);
  expect(await unknown(30)).toEqual([]);
});
