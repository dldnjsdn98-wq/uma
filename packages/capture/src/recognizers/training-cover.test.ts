/** 우리 패널·버블이 덮은 자리(D85): 읽지 않고 앞의 값을 지키며, 가렸다고 알릴 수 있게 한다 */
import { describe, expect, it } from 'vitest';
import type { FrameInfo } from '@uma/vision';
import type { ScreenKind } from '@uma/schema/capture';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { loadScreenProfiles } from '../profiles.ts';
import { trainingCover } from './training-cover.ts';
import { trainingEventRecognizer } from './training-event.ts';
import { trainingHudRecognizer } from './training-hud.ts';

const area = { x: 0, y: 0, width: 1000, height: 2000 };
type Box = { x: number; y: number; width: number; height: number };
const infoOf = (kind: ScreenKind, regions: unknown, occlusions?: Box[]) =>
  ({
    id: 1,
    kind,
    width: 1000,
    height: 2000,
    area,
    layout: { regions },
    occlusions,
    list: null,
  }) as unknown as FrameInfo;

const HUD = {
  date: [0.2, 0.03, 0.3, 0.02],
  turns: [0.05, 0.05, 0.14, 0.04],
  mood: [0.8, 0.11, 0.1, 0.02],
  energy: [0.3, 0.11, 0.4, 0.02],
  stat0: [0.1, 0.66, 0.1, 0.02],
  pt: [0.83, 0.67, 0.12, 0.03],
};
/** 읽은 자리의 y로 글자를 정한다 */
function context(textAt: (y: number, x: number) => string) {
  let at = { x: 0, y: 0 };
  const read: number[] = [];
  const ctx = {
    analyzer: {
      crop: async (_id: number, r: Box) => {
        at = r;
        const data = new Uint8ClampedArray(64 * 16 * 4);
        for (let i = 0; i < 64 * 16; i++)
          data.fill((i >> 2) % 2 ? 255 : (r.y + r.x) % 200, i * 4, i * 4 + 4);
        return { width: 64, height: 16, data };
      },
    } as unknown as FrameAnalyzerPort,
    ocr: {
      recognize: async () => {
        read.push(at.y);
        const text = textAt(at.y, at.x);
        return { text, lines: [{ text, confidence: 90 }] };
      },
    },
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  return { ctx, read };
}
const frame = (index: number, info: FrameInfo) =>
  ({ index, at: index * 500, info, kindChanged: index === 0 }) as AnalyzedFrame;

describe('육성 HUD', () => {
  it('패널이 덮은 칸은 읽지 않고 앞의 값을 지킨다', async () => {
    const r = trainingHudRecognizer();
    let stat = '300';
    let mood = '호조';
    const { ctx } = context((y) => (y > 1300 ? stat : y > 200 ? mood : '클래식급 4월 후반'));
    const before = (await r.recognize(frame(0, infoOf('training-hud', HUD)), ctx))[0]!;
    expect(before).toMatchObject({ moodText: '호조', skillPt: 300 });
    // 위쪽을 패널이 덮음: 덮인 자리의 글자는 우리 패널의 것이다
    mood = '외장 탱크 Lv';
    stat = '320';
    const panel = { x: 250, y: 0, width: 750, height: 400 };
    const { energy, dateText } = before as { energy: number; dateText: string };
    const after = (await r.recognize(frame(1, infoOf('training-hud', HUD, [panel])), ctx))[0];
    // 덮이지 않은 칸은 그대로 읽는다(그림이 같으면 다시 읽지 않아 사건이 없을 수도 있다)
    if (after) expect(after).toMatchObject({ moodText: '호조', energy, dateText });
    const fresh = trainingHudRecognizer();
    const only = (await fresh.recognize(frame(0, infoOf('training-hud', HUD, [panel])), ctx))[0]!;
    expect(only).toMatchObject({ moodText: null, energy: null, dateText: null, skillPt: 320 });
  });
  it('덮은 채 턴이 넘어가면 앞 턴의 의욕과 체력을 새 턴의 것으로 내지 않는다(D350)', async () => {
    const r = trainingHudRecognizer();
    let date = '클래식급 4월 후반';
    const { ctx } = context((y) => (y > 1300 ? '300' : y > 200 ? '호조' : date));
    const at = async (i: number, over?: Box[]) =>
      (await r.recognize(frame(i, infoOf('training-hud', HUD, over)), ctx))[0];
    const panel = { x: 250, y: 200, width: 750, height: 60 };
    expect(await at(0)).toMatchObject({ moodText: '호조' });
    // 시기 칸은 보인다. 그림이 달라야 다시 읽는다
    date = '클래식급 5월 전반';
    const crop = ctx.analyzer.crop;
    ctx.analyzer.crop = async (id, b, w) => {
      const img = await crop(id, b, w);
      if (b.y < 100) img.data.forEach((_, i) => i % 4 < 3 && (img.data[i] = i % 24 < 12 ? 0 : 255));
      return img;
    };
    expect(await at(1, [panel])).toMatchObject({
      dateText: '클래식급 5월 전반',
      moodText: null,
      energy: null,
    });
  });
});

/** 추천을 두를 자리(T26)는 빼고, 이벤트에서 읽은 것만 본다 */
function eventRecognizer() {
  const r = trainingEventRecognizer();
  const recognize: typeof r.recognize = async (...a) =>
    (await r.recognize(...a)).filter((e) => e.type !== 'training-spots');
  return { ...r, recognize };
}

describe('이벤트 화면', () => {
  const EVENT = {
    title: [0.15, 0.19, 0.8, 0.03],
    choice0: [0.1, 0.4, 0.8, 0.03],
    choice1: [0.1, 0.5, 0.8, 0.03],
  };
  it('제목이 덮이면 읽지 않는다. 오른쪽 끝에 걸친 버블 하나는 괜찮다', async () => {
    const r = eventRecognizer();
    const { ctx, read } = context(() => '모퉁이에선 조심');
    const panel = { x: 100, y: 300, width: 600, height: 400 };
    expect(await r.recognize(frame(0, infoOf('training-event', EVENT, [panel])), ctx)).toEqual([]);
    expect(read).toEqual([]);
    const bubble = { x: 860, y: 360, width: 140, height: 140 };
    // 패널을 접은 프레임은 패널이 아직 찍혀 있을 수 있어 건너뛴다(D131)
    expect(await r.recognize(frame(1, infoOf('training-event', EVENT, [bubble])), ctx)).toEqual([]);
    const e = await r.recognize(frame(2, infoOf('training-event', EVENT, [bubble])), ctx);
    expect(e[0]).toMatchObject({ type: 'training-event', title: '모퉁이에선 조심' });
  });

  /** 버블 하나가 이렇게 걸쳤을 때 글자를 읽으려고 자른 제목 자리(제목은 x 150~950, y 380~440) */
  const titleCut = async (bubble: Box) => {
    const { ctx } = context(() => '모퉁이에선 조심');
    const crop = ctx.analyzer.crop;
    let at: Box | null = null;
    const cuts: Box[] = [];
    ctx.analyzer.crop = async (id, r, w) => {
      at = r;
      return crop(id, r, w);
    };
    const recognize = ctx.ocr!.recognize;
    ctx.ocr!.recognize = async (img, o) => {
      if (at && at.y > 350 && at.y < 450) cuts.push(at);
      return recognize(img, o);
    };
    const info = infoOf('training-event', EVENT, [bubble]);
    const e = await eventRecognizer().recognize(frame(0, info), ctx);
    return { cut: cuts[0], e };
  };

  it('버블이 왼쪽 끝에 닿으면 버블 오른쪽의 글자를 읽는다(D316)', async () => {
    for (const x of [60, 90, 150]) {
      const { cut, e } = await titleCut({ x, y: 340, width: 140, height: 140 });
      expect(cut).toEqual({ x: x + 140, y: 380, width: 810 - x, height: 60 });
      expect(e[0]).toMatchObject({ type: 'training-event', title: '모퉁이에선 조심' });
    }
    // 첫 글자만 보이는 자리
    const near = await titleCut({ x: 200, y: 340, width: 140, height: 140 });
    expect(near.cut).toEqual({ x: 340, y: 380, width: 610, height: 60 });
  });

  it('왼쪽에 걸쳤어도 제목의 처음이 넉넉히 보이면 처음부터 읽는다', async () => {
    const { cut } = await titleCut({ x: 450, y: 340, width: 140, height: 140 });
    expect(cut).toEqual({ x: 150, y: 380, width: 300, height: 60 });
    // 위 끝을 스치기만 했으면 아래로 남은 줄을 읽는다
    const top = await titleCut({ x: 100, y: 250, width: 140, height: 140 });
    expect(top.cut).toEqual({ x: 150, y: 390, width: 800, height: 50 });
  });

  it('제목을 모두 가리면 읽지 않고, 비켜나면 바로 읽는다(D316)', async () => {
    const whole = { x: 150, y: 380, width: 800, height: 60 };
    const { cut, e } = await titleCut(whole);
    expect(cut).toBeUndefined();
    expect(e).toEqual([]);

    const r = eventRecognizer();
    const { ctx, read } = context(() => '모퉁이에선 조심');
    for (let i = 0; i < 8; i++)
      expect(await r.recognize(frame(i, infoOf('training-event', EVENT, [whole])), ctx)).toEqual(
        [],
      );
    expect(read).toEqual([]);
    const got = [];
    for (let i = 8; i < 11; i++)
      got.push(...(await r.recognize(frame(i, infoOf('training-event', EVENT)), ctx)));
    expect(got[0]).toMatchObject({ type: 'training-event', title: '모퉁이에선 조심' });
  });
});

describe('패널을 옮기는 중(D131)', () => {
  const EVENT = {
    title: [0.15, 0.19, 0.8, 0.03],
    choice0: [0.1, 0.4, 0.8, 0.03],
    choice1: [0.1, 0.5, 0.8, 0.03],
  };
  /** 제목은 y 380~440 */
  const at = (y: number, height = 300) => ({ x: 100, y, width: 600, height });
  const titles = async (steps: [title: string, ...windows: Box[]][]) => {
    const r = eventRecognizer();
    let title = '';
    const { ctx } = context((y) => (y > 350 && y < 450 ? title : ''));
    // 글자가 다르면 그림도 다르다
    const plain = ctx.analyzer.crop;
    ctx.analyzer.crop = async (id, r, w) => {
      const img = await plain(id, r, w);
      if (r.y > 350 && r.y < 450)
        for (let i = 0; i < img.width * img.height; i++) {
          const v = (i >> (title.startsWith('외장') ? 4 : 1)) % 2 ? 255 : 0;
          img.data.fill(v, i * 4, i * 4 + 3);
        }
      return img;
    };
    const out: string[] = [];
    for (const [i, [text, ...windows]] of steps.entries()) {
      title = text;
      const got = await r.recognize(frame(i, infoOf('training-event', EVENT, windows)), ctx);
      for (const e of got)
        if (e.type === 'training-event' && e.title) out.push(`${e.key} ${e.title}`);
    }
    return [...new Set(out)];
  };

  it('알려 준 자리가 화면보다 한 박자 빨라도 패널 글자를 제목으로 읽지 않는다', async () => {
    // 패널이 제목 위(y 0)에서 아래(y 1000)로: 둘째 프레임에는 아직 제목 자리에 찍혀 있다
    expect(
      await titles([
        ['모퉁이에선 조심', at(0)],
        ['모퉁이에선 조심', at(0)],
        ['외장 탱크 필수', at(1000)],
        ['모퉁이에선 조심', at(1000)],
        ['모퉁이에선 조심', at(1000)],
      ]),
    ).toEqual(['e1 모퉁이에선 조심']);
    // 패널이 새로 열린 프레임, 닫힌 프레임도
    expect(
      await titles([
        ['모퉁이에선 조심'],
        ['모퉁이에선 조심'],
        ['외장 탱크 필수', at(300)],
        ['외장 탱크 필수'],
        ['모퉁이에선 조심'],
      ]),
    ).toEqual(['e1 모퉁이에선 조심']);
  });

  it('패널을 띄운 채 다른 화면에서 오면 제목이 두 번 같아야 알린다. 버블만 있으면 바로 알린다', async () => {
    expect(await titles([['외장 탱크 필수', at(1000)]])).toEqual([]);
    expect(
      await titles([
        ['모퉁이에선 조심', at(1000)],
        ['모퉁이에선 조심', at(1000)],
      ]),
    ).toEqual(['e1 모퉁이에선 조심']);
    const bubble = { x: 860, y: 900, width: 140, height: 140 };
    expect(await titles([['모퉁이에선 조심', bubble]])).toEqual(['e1 모퉁이에선 조심']);
  });

  it('제목에서 먼 곳에서 옮기면 그대로 읽는다', async () => {
    expect(
      await titles([
        ['모퉁이에선 조심'],
        ['모퉁이에선 조심', at(900)],
        ['모퉁이에선 조심', at(1200)],
      ]),
    ).toEqual(['e1 모퉁이에선 조심']);
  });
});

describe('가렸는지 알리기', () => {
  const profiles = loadScreenProfiles();
  const EVENT: ScreenKind[] = ['training-event'];
  it('제목 자리를 덮으면 화면을 못 알아봐도(other) event', () => {
    const panel = { x: 100, y: 200, width: 600, height: 700 };
    const other = (...o: Box[]) => ({ ...infoOf('other', undefined, o), partial: EVENT });
    expect(trainingCover(other(panel), profiles)).toBe('event');
    expect(
      trainingCover(
        infoOf('training-event', { title: [0.15, 0.19, 0.8, 0.03] }, [panel]),
        profiles,
      ),
    ).toBe('event');
    const below = { x: 100, y: 1200, width: 600, height: 500 };
    expect(trainingCover(other(below), profiles)).toBeNull();
    expect(trainingCover(infoOf('other', undefined), profiles)).toBeNull();
  });
  it('보이는 자리가 이벤트와 맞지 않으면 제목 자리를 덮어도 알리지 않는다(D488)', () => {
    const panel = { x: 100, y: 200, width: 600, height: 700 };
    const info = infoOf('other', undefined, [panel]);
    for (const from of [null, 'hud'] as const) {
      expect(trainingCover(info, profiles, from)).toBeNull();
      expect(trainingCover({ ...info, partial: ['training-hud'] }, profiles, from)).toBeNull();
    }
  });
  it('스탯 줄을 덮어 화면을 못 알아봐도, 육성 화면을 읽다가 그랬으면 hud(D102)', () => {
    const wide = { x: 70, y: 1050, width: 860, height: 680 };
    const other = (...o: Box[]) => ({ ...infoOf('other', undefined, o), partial: EVENT });
    expect(trainingCover(other(wide), profiles, 'hud')).toBe('hud');
    // 홈·레이스 등에서 패널을 연 것이면 알리지 않는다
    expect(trainingCover(other(wide), profiles)).toBeNull();
    // 제목 자리까지 함께 덮으면 읽던 화면으로
    const both = { x: 70, y: 0, width: 860, height: 1500 };
    expect(trainingCover(other(both), profiles, 'hud')).toBe('hud');
    expect(trainingCover(other(both), profiles)).toBe('event');
    // 화면을 알아보는 자리를 덮지 않았으면 패널 때문이 아니다
    const middle = { x: 70, y: 700, width: 860, height: 300 };
    expect(trainingCover(other(middle), profiles, 'hud')).toBeNull();
  });
  it('이벤트를 읽다가 화면을 알아보는 자리만 덮어도 event(D111)', () => {
    // 제목 띠의 위쪽만 덮음: 제목 글자는 거의 남는다
    const edge = { x: 100, y: 100, width: 800, height: 290 };
    const info = infoOf('other', undefined, [edge]);
    expect(trainingCover(info, profiles)).toBeNull();
    expect(trainingCover(info, profiles, 'event')).toBe('event');
    // 보이는 자리가 이벤트와 다르면 다음 화면으로 넘어간 것이다(D488)
    const gone: FrameInfo = { ...info, ruledOut: ['training-event'] };
    expect(trainingCover(gone, profiles, 'event')).toBeNull();
    // 덮은 자리가 상관없으면 이벤트가 끝난 것이다
    const below = { x: 100, y: 1200, width: 600, height: 500 };
    expect(trainingCover(infoOf('other', undefined, [below]), profiles, 'event')).toBeNull();
  });
  it('버블만 있으면 알리지 않는다', () => {
    const bubble = { x: 850, y: 1290, width: 150, height: 150 };
    expect(trainingCover(infoOf('other', undefined, [bubble]), profiles, 'hud')).toBeNull();
    expect(trainingCover(infoOf('training-hud', HUD, [bubble]), profiles)).toBeNull();
  });
  it('턴·스탯 칸을 덮으면 hud. 다른 화면은 알리지 않는다', () => {
    const panel = { x: 0, y: 1300, width: 600, height: 300 };
    expect(trainingCover(infoOf('training-hud', HUD, [panel]), profiles)).toBe('hud');
    expect(trainingCover(infoOf('training-skills', HUD, [panel]), profiles)).toBeNull();
  });
});
