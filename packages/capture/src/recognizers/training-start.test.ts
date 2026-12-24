/** 육성 시작 화면의 대조 순서(D138): 대조기는 한 종류의 색인만 들고 있어, 종류를 바꿀 때마다 다시 만든다 */
import { expect, it } from 'vitest';
import type { FrameInfo } from '@uma/vision';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { trainingStartRecognizer } from './training-start.ts';

const SLOTS = [
  'trainee',
  ...[0, 1, 2, 3, 4, 5].map((i) => `support${i}`),
  ...[0, 1].map((i) => `parent${i}`),
];

it('종류끼리 묶어 대조하고, 다음 프레임은 앞에서 끝난 종류부터 한다', async () => {
  const kinds: string[] = [];
  const ctx = {
    analyzer: {
      match: async (_id: number, r: { x: number; y: number }, kind: string) => {
        kinds.push(kind);
        return [{ x: r.x, y: r.y, hits: [{ id: `${kind}-${r.y}`, count: 60 }] }];
      },
    } as unknown as FrameAnalyzerPort,
    ocr: null,
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  const regions = Object.fromEntries(SLOTS.map((s, i) => [s, [0.1, i / 10, 0.1, 0.05]]));
  const r = trainingStartRecognizer();
  let last;
  for (let index = 0; index < 4; index++) {
    const info = {
      id: index,
      kind: 'training-start',
      area: { x: 0, y: 0, width: 100, height: 1000 },
      layout: { regions },
    } as unknown as FrameInfo;
    [last = last] = await r.recognize(
      { index, at: index, info, kindChanged: index === 0 } as AnalyzedFrame,
      ctx,
    );
  }
  // 세 프레임만 대조한다
  expect(kinds).toHaveLength(SLOTS.length * 3);
  const switches = kinds.filter((k, i) => i > 0 && k !== kinds[i - 1]).length;
  expect(switches).toBe(3);
  // 순서가 달라도 칸은 섞이지 않는다
  expect(last).toMatchObject({
    trainee: [{ id: 'cards-0' }],
    supports: [1, 2, 3, 4, 5, 6].map((i) => [{ id: `supports-${i * 100}` }]),
    parents: [7, 8].map((i) => [{ id: `cards-${i * 100}` }]),
  });
});
