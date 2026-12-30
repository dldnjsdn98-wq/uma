import { describe, expect, it } from 'vitest';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { readRegion } from './training-region.ts';

/** 연두 띠 위의 흰 획 */
const width = 40;
const height = 10;
const data = new Uint8ClampedArray(width * height * 4);
for (let i = 0; i < width * height; i++)
  data.set(i % width === 10 ? [255, 255, 255, 255] : [121, 213, 28, 255], i * 4);

/** 읽을 때마다 차례로 답하는 글자 인식 */
async function read(...answers: [text: string, confidence: number][]) {
  let n = 0;
  const ctx = {
    analyzer: { crop: async () => ({ width, height, data }) },
    ocr: {
      recognize: async () => {
        const [text, confidence] = answers[n++] ?? ['', 0];
        return { text, lines: text ? [{ text, confidence }] : [] };
      },
    },
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  const frame = { info: { id: 1 } } as unknown as AnalyzedFrame;
  const { text } = await readRegion(frame, ctx, { x: 0, y: 0, width, height }, { white: true });
  return { text, reads: n };
}

describe('흰 글씨 칸 읽기', () => {
  it('연두 띠를 읽었으면 그것으로 정한다', async () => {
    expect(await read(['호조', 40])).toEqual({ text: '호조', reads: 1 });
  });
  it('연두 띠로 못 읽었으면 밝기와 흰빛을 견줘 믿을 만한 쪽을 쓴다(D433)', async () => {
    expect(await read(['', 0], ['호즈', 30], ['호조', 90])).toEqual({ text: '호조', reads: 3 });
    expect(await read(['', 0], ['호조', 90], ['호즈', 30])).toEqual({ text: '호조', reads: 3 });
  });
});
