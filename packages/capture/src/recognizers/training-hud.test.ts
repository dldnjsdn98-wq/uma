/** 데뷔 전 기록 나누기(D106), 새로 읽은 횟수(D108), 훈련 미리보기 체력(D114) */
import { describe, expect, it } from 'vitest';
import { measureBar, type FrameInfo } from '@uma/vision';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { energyInPreview, trainingHudRecognizer } from './training-hud.ts';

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
  const reads = { date: 0, fail: false };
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
      recognize: async () => {
        if (cur === cells.date) {
          if (reads.fail) throw new Error('ocr');
          reads.date++;
        }
        return { text: cur.text, lines: [{ text: cur.text, confidence: 90 }] };
      },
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
  return { cells, frame, reads };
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

describe('훈련을 고른 화면의 지금 체력(D114)', () => {
  // 색과 폭을 왼쪽부터 늘어놓은 27px 높이 띠. 치수와 색은 태블릿 실기기
  const COLORS = {
    white: [255, 255, 255],
    line: [70, 70, 70],
    fill: [255, 180, 19],
    lost: [153, 80, 20],
    empty: [117, 117, 117],
    scene: [110, 60, 20],
  } as const;
  type Part = [keyof typeof COLORS, number];
  const energy = (...inner: Part[]) => {
    const parts: Part[] = [
      ['scene', 20],
      ['white', 8],
      ['line', 3],
      ['white', 2],
      ...inner,
      ['white', 2],
      ['line', 3],
      ['white', 6],
      // 막대 밖 배경이 줄어든 칸과 비슷한 갈색이어도 세지 않는다
      ['scene', 60],
    ];
    const row = parts.flatMap(([c, n]) => Array.from({ length: n }, () => COLORS[c]));
    const data = new Uint8ClampedArray(row.length * 27 * 4).fill(255);
    for (let y = 0; y < 27; y++) row.forEach((rgb, x) => data.set(rgb, (y * row.length + x) * 4));
    const img = { width: row.length, height: 27, data };
    return energyInPreview(img, measureBar(img)!);
  };
  it('채운 부분과 줄어들 부분을 더한다. 최대 체력이 100을 넘어 막대가 길어져도', () => {
    // 최대 100(안쪽 251px): 100 → 80
    expect(energy(['fill', 205], ['lost', 46])).toBe(100);
    // 최대 108(안쪽 272px): 98 → 78. 98/108 = 91
    expect(energy(['fill', 200], ['lost', 52], ['empty', 20])).toBe(91);
    // 최대 100: 62 → 45
    const now = energy(['fill', 115], ['lost', 44], ['empty', 92])!;
    expect(Math.abs(now - 62)).toBeLessThanOrEqual(1);
  });
  it('줄어들 부분이 없으면(메인) 미리보기가 아니다', () => {
    expect(energy(['fill', 251])).toBeNull();
    expect(energy(['fill', 100], ['empty', 151])).toBeNull();
    expect(energy(['empty', 251])).toBeNull();
    // 채운 부분 끝의 번진 열
    expect(energy(['fill', 100], ['lost', 3], ['empty', 148])).toBeNull();
  });
});

describe('처음에 못 읽은 시기(D317)', () => {
  it('그림이 그대로여도 다음 프레임에 다시 읽는다', async () => {
    const { cells, frame } = setup();
    cells.date.text = '';
    expect(await frame()).toMatchObject({ dateText: null });
    cells.date.text = '주니어급 7월 전반';
    expect(await frame()).toMatchObject({ dateText: '주니어급 7월 전반' });
  });

  it('끝내 못 읽으면 같은 그림은 다섯 번까지만 읽고, 그림이 바뀌면 다시 읽는다', async () => {
    const { cells, frame, reads } = setup();
    cells.date.text = '';
    for (let i = 0; i < 12; i++) await frame();
    expect(reads.date).toBe(5);
    cells.date = { text: '주니어급 7월 전반', look: 1 };
    expect(await frame()).toMatchObject({ dateText: '주니어급 7월 전반' });
  });
});

describe('화면이 바뀌는 중에 잘못 읽은 시기(D486)', () => {
  it('시기로 읽히지 않는 글자는 그림이 그대로여도 다시 읽는다', async () => {
    const { cells, frame } = setup();
    expect(await frame()).toMatchObject({ dateText: '주니어급 데뷔 이전', turnsLeft: 10 });
    cells.date = { text: '주니어급 데뷰 이전', look: 1 };
    cells.turns = { text: '9', look: 1 };
    expect(await frame()).toMatchObject({ dateText: '주니어급 데뷰 이전' });
    // 그림은 거의 그대로인데 이제 바로 읽힌다
    cells.date = { ...cells.date, text: '주니어급 데뷔 이전' };
    expect(await frame()).toMatchObject({ dateText: '주니어급 데뷔 이전', turnsLeft: 9 });
  });
  it('끝내 안 읽히면 같은 그림은 다섯 번까지만 읽고, 읽힌 시기는 다시 읽지 않는다', async () => {
    const { cells, frame, reads } = setup();
    for (let i = 0; i < 4; i++) await frame();
    expect(reads.date).toBe(1);
    cells.date = { text: '클래식급 14월 후반', look: 1 };
    for (let i = 0; i < 9; i++) await frame();
    expect(reads.date).toBe(1 + 5);
    cells.date = { text: 'URA 파이널즈 예선', look: 2 };
    for (let i = 0; i < 4; i++) await frame();
    expect(reads.date).toBe(1 + 5 + 1);
  });
});

describe('시기를 읽다가 난 오류(1-B2)', () => {
  it('아는 시기가 있으면 그 프레임은 버린다: 새 턴의 값을 앞 턴에 적지 않는다', async () => {
    const { cells, frame, reads } = setup();
    cells.date.text = '주니어급 7월 전반';
    expect(await frame()).toMatchObject({ key: 'h0', skillPt: 190 });
    cells.date = { text: '주니어급 7월 후반', look: 1 };
    cells.pt = { text: '210', look: 1 };
    reads.fail = true;
    await expect(frame()).rejects.toThrow('ocr');
    reads.fail = false;
    expect(await frame()).toMatchObject({ key: 'h1', dateText: '주니어급 7월 후반', skillPt: 210 });
  });
});
