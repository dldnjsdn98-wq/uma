/** 데뷔 전 기록 나누기(D106)와 새로 읽은 횟수(D108) */
import { describe, expect, it } from 'vitest';
import type { FrameInfo } from '@uma/vision';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { trainingHudRecognizer } from './training-hud.ts';

const area = { x: 0, y: 0, width: 1000, height: 2000 };
const regions = {
  date: [0.2, 0.03, 0.3, 0.02],
  turns: [0.05, 0.05, 0.14, 0.04],
  stat0: [0.1, 0.66, 0.1, 0.02],
  pt: [0.83, 0.67, 0.12, 0.03],
};
/** 칸마다 글자와 그림(무늬 번호). 그림이 같으면 다시 읽지 않는다 */
interface Cell {
  text: string;
  look: number;
}
function setup() {
  const cells: Record<'date' | 'turns' | 'stat0' | 'pt', Cell> = {
    date: { text: '주니어급 데뷔 이전', look: 0 },
    turns: { text: '10', look: 0 },
    stat0: { text: '135', look: 0 },
    pt: { text: '190', look: 0 },
  };
  let cur: Cell = cells.date;
  const analyzer = {
    crop: async (_id: number, r: { x: number; y: number }) => {
      cur = r.y < 80 ? cells.date : r.y < 300 ? cells.turns : r.x < 500 ? cells.stat0 : cells.pt;
      const data = new Uint8ClampedArray(64 * 16 * 4);
      for (let i = 0; i < 64 * 16; i++)
        data.fill((i >> (1 + (cur.look % 5))) % 2 ? 255 : 0, i * 4, i * 4 + 4);
      return { width: 64, height: 16, data };
    },
  } as unknown as FrameAnalyzerPort;
  const ctx = {
    analyzer,
    ocr: {
      recognize: async () => ({ text: cur.text, lines: [{ text: cur.text, confidence: 90 }] }),
    },
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  const r = trainingHudRecognizer();
  let index = 0;
  const frame = async () => {
    const info = {
      id: index,
      kind: 'training-hud',
      width: 1000,
      height: 2000,
      area,
      layout: { regions },
      list: null,
    };
    const [e] = await r.recognize(
      {
        index,
        at: index++ * 500,
        info: info as unknown as FrameInfo,
        kindChanged: false,
      } as AnalyzedFrame,
      ctx,
    );
    return e?.type === 'training-hud' ? e : null;
  };
  return { cells, frame };
}

describe('데뷔 전 HUD 기록 나누기(D106)', () => {
  it('시기 글자가 같아도 남은 턴이 바뀌면 새 key. 못 읽으면 앞의 값으로 메우지 않는다', async () => {
    const { cells, frame } = setup();
    expect(await frame()).toMatchObject({ key: 'h0', turnsLeft: 10 });
    cells.turns = { text: '9', look: 1 };
    expect(await frame()).toMatchObject({ key: 'h1', turnsLeft: 9 });
    cells.turns = { text: 'z', look: 2 };
    expect(await frame()).toMatchObject({ key: 'h2', turnsLeft: null });
  });

  it('데뷔 뒤에는 남은 턴이 바뀌어도 시기 글자로만 가른다', async () => {
    const { cells, frame } = setup();
    cells.date = { text: '주니어급 7월 전반', look: 1 };
    expect(await frame()).toMatchObject({ key: 'h0' });
    cells.turns = { text: '9', look: 1 };
    expect(await frame()).toMatchObject({ key: 'h0', turnsLeft: 9 });
  });
});

describe('새로 읽어 같게 나온 횟수(D108)', () => {
  it('그림이 바뀌었거나 같은 그림을 다른 전처리로 읽어 값이 같을 때만 늘고, 2에서 멈춘다', async () => {
    const { cells, frame } = setup();
    expect((await frame())!.agree).toMatchObject({ skillPt: 1 });
    cells.stat0 = { text: '140', look: 1 }; // Pt는 멈춘 그림: 전처리를 바꿔 한 번 더 읽는다
    const e = (await frame())!;
    expect([e.agree!.stats[0], e.agree!.skillPt]).toEqual([1, 2]);
    cells.pt = { text: '193', look: 3 };
    expect((await frame())!.agree!.skillPt).toBe(1);
    cells.pt = { text: '193', look: 4 };
    expect((await frame())!.agree!.skillPt).toBe(2);
  });

  it('크게 다른 값은 확인될 때까지 앞의 값을 agree 0으로 내고, 멈춘 화면에서도 확인을 마친다', async () => {
    const { cells, frame } = setup();
    cells.pt = { text: '472', look: 0 };
    await frame();
    cells.pt = { text: '100', look: 3 };
    const held = (await frame())!;
    expect([held.skillPt, held.agree!.skillPt]).toEqual([472, 0]);
    const done = (await frame())!;
    expect([done.skillPt, done.agree!.skillPt]).toEqual([100, 2]);
  });
});
