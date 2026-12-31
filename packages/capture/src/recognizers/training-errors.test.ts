/** 한 곳을 읽다가 난 오류가 다른 결과나 다음 시도를 없애지 않는다(D68): 이벤트·시작 화면 */
import { describe, expect, it } from 'vitest';
import type { ScreenKind, ScreenLayout } from '@uma/schema/capture';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { trainingEventRecognizer } from './training-event.ts';
import { trainingHintRecognizer } from './training-hint.ts';
import { trainingHudRecognizer } from './training-hud.ts';
import { trainingStartRecognizer } from './training-start.ts';

const area = { x: 0, y: 0, width: 1000, height: 2000 };
const frameOf = (kind: ScreenKind, regions: ScreenLayout['regions'], index: number) =>
  ({
    index,
    at: index * 500,
    kindChanged: index === 0,
    info: { id: index, kind, width: 1000, height: 2000, area, layout: { regions }, list: null },
  }) as unknown as AnalyzedFrame;

/** 글자가 있는 것처럼 줄무늬만 있는 그림 */
const stripes = () => {
  const data = new Uint8ClampedArray(64 * 16 * 4);
  for (let i = 0; i < 64 * 16; i++) data.fill((i >> 2) % 2 ? 255 : 0, i * 4, i * 4 + 4);
  return { width: 64, height: 16, data };
};
const contextOf = (o: {
  ocr?: (psm: number) => string;
  match?: (kind: string) => unknown;
}): RecognizerContext =>
  ({
    analyzer: {
      crop: async () => stripes(),
      match: async (_id: number, _r: unknown, kind: string) => o.match?.(kind) ?? [],
    } as unknown as FrameAnalyzerPort,
    ocr: {
      recognize: async (_img: unknown, { psm }: { psm: number }) => {
        const text = o.ocr?.(psm) ?? '';
        return { text, lines: [{ text, confidence: 90 }] };
      },
    },
    signal: new AbortController().signal,
    options: {},
  }) as unknown as RecognizerContext;

const EVENT = {
  title: [0.1, 0.1, 0.6, 0.04],
  choice0: [0.1, 0.4, 0.8, 0.05],
  choice1: [0.1, 0.5, 0.8, 0.05],
} as unknown as ScreenLayout['regions'];

describe('이벤트 화면', () => {
  it('결과 창을 읽다가 오류가 나도 제목은 나오고, 힌트는 다음 프레임에 다시 읽는다', async () => {
    const r = trainingEventRecognizer();
    let fails = 1;
    const ctx = contextOf({
      ocr: (psm) => {
        if (psm !== 6) return '모퉁이에선 조심';
        if (fails-- > 0) throw new Error('ocr');
        return '외장 탱크의 힌트 Lv이 1 올랐다';
      },
    });
    const run = (i: number) => r.recognize(frameOf('training-event', EVENT, i), ctx);
    await run(0);
    expect((await run(1)).map((e) => e.type)).toEqual(['training-event']);
    expect((await run(2)).map((e) => e.type)).toContain('training-hint');
  });

  it('결과 창을 한동안 못 읽어도 되살아나면 힌트를 읽는다(D79)', async () => {
    const r = trainingEventRecognizer();
    let works = false;
    const ctx = contextOf({
      ocr: (psm) => {
        if (psm !== 6) return '모퉁이에선 조심';
        if (!works) throw new Error('ocr');
        return '외장 탱크의 힌트 Lv이 1 올랐다';
      },
    });
    const run = (i: number) => r.recognize(frameOf('training-event', EVENT, i), ctx);
    for (let i = 0; i < 10; i++) await run(i);
    works = true;
    expect((await run(10)).map((e) => e.type)).toEqual(['training-hint']);
  });

  it('선택지를 읽다가 오류가 나도 제목은 나오고, 선택지는 다음 프레임에 다시 읽는다', async () => {
    const r = trainingEventRecognizer();
    let n = 0;
    // 첫 프레임: 제목(밝기·흰빛 두 번). 둘째 프레임: 제목 두 번 뒤 첫 선택지에서 실패
    const ctx = contextOf({
      ocr: (psm) => {
        if (psm === 6) return '';
        if (++n === 5) throw new Error('ocr');
        return '모퉁이에선 조심';
      },
    });
    const run = (i: number) => r.recognize(frameOf('training-event', EVENT, i), ctx);
    await run(0);
    expect((await run(1))[0]).toMatchObject({ title: '모퉁이에선 조심', choices: [] });
    const next = (await run(2))[0]!;
    expect(next.type === 'training-event' && next.choices.length).toBeGreaterThan(0);
  });
});

describe('시작 화면', () => {
  it('대조하다가 오류가 난 프레임은 세지 않고 다음 프레임에서 다시 한다', async () => {
    const r = trainingStartRecognizer();
    let fails = 3;
    const ctx = contextOf({
      match: (kind) => {
        if (kind === 'supports' && fails-- > 0) throw new Error('match');
        return [{ hits: [{ id: kind === 'cards' ? '100101' : '30001', count: 40 }] }];
      },
    });
    const regions = {
      trainee: [0.1, 0.1, 0.2, 0.1],
      support0: [0.1, 0.3, 0.2, 0.1],
    } as unknown as ScreenLayout['regions'];
    const run = (i: number) => r.recognize(frameOf('training-start', regions, i), ctx);
    for (let i = 0; i < 3; i++) await expect(run(i)).rejects.toThrow('match');
    const e = (await run(3))[0]!;
    expect(e).toMatchObject({
      type: 'training-start',
      trainee: [{ id: '100101' }],
    });
    expect(e.type === 'training-start' && e.supports[0]![0]!.id).toBe('30001');
  });
});

describe('육성 메인(1-B2)', () => {
  const regions = {
    date: [0.2, 0.03, 0.3, 0.02],
    stat0: [0.1, 0.66, 0.1, 0.02],
  } as unknown as ScreenLayout['regions'];
  /** 첫 프레임에서 그 칸(y로 가른다)을 읽을 때만 오류가 난다 */
  const twoFrames = async (broken: (y: number) => boolean) => {
    const r = trainingHudRecognizer();
    let y = 0;
    let fails = true;
    const ctx = contextOf({
      ocr: () => {
        if (fails && broken(y)) throw new Error('ocr');
        return y > 1000 ? '300' : '클래식급 4월 후반';
      },
    });
    const crop = ctx.analyzer.crop;
    ctx.analyzer.crop = (id, rect, w) => {
      y = rect.y;
      return crop(id, rect, w);
    };
    const [first] = await r.recognize(frameOf('training-hud', regions, 0), ctx);
    fails = false;
    const [second] = await r.recognize(frameOf('training-hud', regions, 1), ctx);
    return [first, second];
  };
  const date = '클래식급 4월 후반';
  const stats = [300, null, null, null, null];

  it('시기를 읽다가 오류가 나도 스탯은 나오고, 시기는 다음 프레임에 다시 읽는다', async () => {
    const [first, second] = await twoFrames((y) => y < 1000);
    expect(first).toMatchObject({ type: 'training-hud', dateText: null, stats });
    expect(second).toMatchObject({ dateText: date, stats });
  });

  it('스탯을 읽다가 오류가 나도 시기는 나오고, 스탯은 다음 프레임에 다시 읽는다', async () => {
    const [first, second] = await twoFrames((y) => y > 1000);
    expect(first).toMatchObject({ dateText: date, stats: stats.map(() => null) });
    expect(second).toMatchObject({ dateText: date, stats });
  });
});

describe('힌트 문구', () => {
  it('한 문구를 끝내 못 정했어도 이어서 뜬 다음 문구는 읽는다(D319)', async () => {
    const r = trainingHintRecognizer();
    let text = '';
    let look = 2;
    const ctx = contextOf({ ocr: () => text });
    ctx.analyzer.crop = async () => {
      const data = new Uint8ClampedArray(64 * 16 * 4);
      for (let i = 0; i < 64 * 16; i++) data.fill((i >> look) % 2 ? 255 : 0, i * 4, i * 4 + 4);
      return { width: 64, height: 16, data };
    };
    const regions = { hint: [0.1, 0.4, 0.8, 0.05] } as unknown as ScreenLayout['regions'];
    const run = (i: number) => r.recognize(frameOf('training-hint', regions, i), ctx);
    for (let i = 0; i < 7; i++) expect(await run(i)).toEqual([]);
    text = '외장 탱크 힌트 Lv UP';
    look = 4;
    expect((await run(7))[0]).toMatchObject({ type: 'training-hint', text });
  });
});
