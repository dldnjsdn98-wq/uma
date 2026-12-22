/** 한 곳을 읽다가 난 오류가 다른 결과나 다음 시도를 없애지 않는다(D68): 이벤트·시작 화면 */
import { describe, expect, it } from 'vitest';
import type { ScreenKind, ScreenLayout } from '@uma/schema/capture';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { trainingEventRecognizer } from './training-event.ts';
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
