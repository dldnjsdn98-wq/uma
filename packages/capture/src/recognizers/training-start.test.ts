/** 육성 시작 화면의 대조 순서(D138): 대조기는 한 종류의 색인만 들고 있어, 종류를 바꿀 때마다 다시 만든다 */
import { describe, expect, it } from 'vitest';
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

it('가렸던 칸은 보인 프레임만으로 평균을 내고, 세 번 볼 때까지 이어서 대조한다(D318)', async () => {
  let matches = 0;
  const ctx = {
    analyzer: {
      match: async (_id: number, r: { x: number; y: number }, kind: string) => {
        matches++;
        return [{ x: r.x, y: r.y, hits: [{ id: `${kind}-${r.y}`, count: 30 }] }];
      },
    } as unknown as FrameAnalyzerPort,
    ocr: null,
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  const regions = { trainee: [0.1, 0, 0.1, 0.05], support0: [0.1, 0.5, 0.1, 0.05] };
  const hide = { x: 0, y: 490, width: 50, height: 80 };
  const r = trainingStartRecognizer();
  /** 프레임마다 support0을 가렸는지 */
  const run = async (hidden: boolean[]) => {
    const scores: (number | undefined)[] = [];
    for (const [index, h] of hidden.entries()) {
      const info = {
        id: index,
        kind: 'training-start',
        area: { x: 0, y: 0, width: 100, height: 1000 },
        layout: { regions },
        occlusions: h ? [hide] : [],
      } as unknown as FrameInfo;
      for (const e of await r.recognize(
        { index, at: index, info, kindChanged: index === 0 } as AnalyzedFrame,
        ctx,
      ))
        if (e.type === 'training-start') scores.push(e.supports[0]![0]?.score);
    }
    return scores;
  };
  const [full] = await run([false]);
  expect(full).toBeGreaterThan(0);
  expect(await run([true, true, false, false])).toEqual([undefined, undefined, full, full]);
  // 처음 세 프레임을 모두 가렸다가 비켜난 경우
  expect((await run([true, true, true, false])).at(-1)).toBe(full);
  // 다 본 칸은 다시 대조하지 않는다
  matches = 0;
  await run([true, true, true, false, false, false, false, false]);
  expect(matches).toBe(6);
});

describe('SR·R 서포트(D353)', () => {
  /** 칸(support0~2)마다 종류별로 맞는 카드. Error면 그 종류를 읽지 못한다 */
  async function read(at: Partial<Record<string, [id: string, count: number][] | Error>>[]) {
    const asked: string[] = [];
    const ctx = {
      analyzer: {
        match: async (_id: number, r: { x: number; y: number }, kind: string) => {
          const slot = r.y / 100;
          asked.push(`${kind}:${slot}`);
          const hits = at[slot]![kind] ?? [];
          if (hits instanceof Error) throw hits;
          return hits.length
            ? [{ x: r.x, y: r.y, hits: hits.map(([id, count]) => ({ id, count })) }]
            : [];
        },
      } as unknown as FrameAnalyzerPort,
      ocr: null,
      signal: new AbortController().signal,
      options: {},
    } as unknown as RecognizerContext;
    const regions = Object.fromEntries(at.map((_, i) => [`support${i}`, [0.1, i / 10, 0.1, 0.05]]));
    const info = {
      id: 0,
      kind: 'training-start',
      area: { x: 0, y: 0, width: 100, height: 1000 },
      layout: { regions },
    } as unknown as FrameInfo;
    const [e] = await trainingStartRecognizer().recognize(
      { index: 0, at: 0, info, kindChanged: true } as AnalyzedFrame,
      ctx,
    );
    const supports = e?.type === 'training-start' ? e.supports : [];
    return { asked, ids: supports.slice(0, at.length).map((s) => s.map((a) => a.id)) };
  }

  it('SSR로 찾은 칸은 SR·R과 견주지 않고, 못 찾은 칸만 견준다', async () => {
    const { asked, ids } = await read([
      { supports: [['30001', 12]], 'low-supports': [['20001', 90]] },
      { 'low-supports': [['20002', 60]] },
    ]);
    expect(ids).toEqual([['30001'], ['20002']]);
    expect(asked).toEqual(['supports:0', 'supports:1', 'low-supports:1']);
  });

  it('조금만 맞으면 비우고, SR·R 자료를 못 읽어도 나머지 칸은 낸다', async () => {
    const low = new Error('templates-unavailable');
    expect((await read([{ 'low-supports': [['10041', 14]] }])).ids).toEqual([[]]);
    expect((await read([{ supports: [['30001', 80]] }, { 'low-supports': low }])).ids).toEqual([
      ['30001'],
      [],
    ]);
  });
});
