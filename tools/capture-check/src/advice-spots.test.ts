/**
 * 추천 테두리를 둘 자리(T26): 그 자리에 그려도 훈련 메뉴와 이벤트에서 읽는 값이 그대로인지, 화면을 나오면 바로 지우라고
 * 하는지. 실기기 캡처를 기기 프레임(720×1148)으로 줄인 것과 다른 화면비로 옮긴 것(T24)에 다섯 자리를 한꺼번에 그린다. 실제로는
 * 하나만 그리므로 더 나쁜 경우다.
 */
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect, TrainingSpot } from '@uma/schema/capture';
import { createFrameAnalyzer, type OcrEngine } from '@uma/vision';
import { drawAdvice, eraseAdvice } from './advice-spots.ts';
import { deviceFrames, type Phase } from './device-frames.ts';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';
import { TARGETS } from './reframe-read.ts';
import { p, reframe, TABLET, type Image, type Screen } from './reframe.ts';

type Spots = Extract<RecognitionEvent, { type: 'training-spots' }>;
const COLOR = [20, 150, 110] as const;

async function run(
  images: readonly Image[],
  o: { ocr?: OcrEngine; safe?: readonly NormRect[]; occlusions?: NormRect[] } = {},
): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  await createCapturePipeline({
    source: arraySource(
      images.map((image) => async () => image),
      { intervalMs: 400 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    ),
    profiles: loadScreenProfiles(),
    registry,
    ocr: o.ocr ?? null,
    areaCandidates: () => o.safe ?? [],
    occlusions: () => o.occlusions ?? [],
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const still = (image: Image, n = 6) => Array.from({ length: n }, () => image);
const device = async (name: string): Promise<Image> => {
  const file = path.join(ROOT, `fixtures/capture/tablet/tablet_${name}.jpg`);
  return (await deviceFrames(file, [[0.5, 0.5]]))[0]!;
};
const spotsIn = (events: readonly RecognitionEvent[]) =>
  events.filter((e): e is Spots => e.type === 'training-spots');
/** 종류마다 마지막 사건. 자리 사건까지 견주어, 그린 뒤에 자리가 흔들리지 않는지도 본다 */
const read = (events: readonly RecognitionEvent[]) =>
  Object.fromEntries(events.map((e) => [e.type, { ...e, at: 0 }]));
const all = (e: Spots) => e.spots.filter((s): s is TrainingSpot => !!s);

/** 그린 것과 메운 것 모두 처음부터 끝까지 그려진 채로 읽어도 그대로인지 */
async function expectSame(image: Image, o: Parameters<typeof run>[1], screen: 'menu' | 'event') {
  const before = await run(still(image), o);
  const at = spotsIn(before).at(-1)!;
  expect(at.screen).toBe(screen);
  const drawn = drawAdvice(image, all(at), COLOR);
  expect(read(await run(still(eraseAdvice(drawn, all(at))), o)), '메운 뒤').toEqual(read(before));
  expect(read(await run(still(drawn), o)), '메우지 않음').toEqual(read(before));
  return { before, at };
}

const WIDE = ['16:9', '20:9 노치·막대', '21:9', '펼친 폴드 0.90'];

it('자리를 내느라 새로 보는 화면이 없다: 보유 목록에서는 가져오기에 분석기를 양보한다', () => {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const all = registry.instantiate();
  const seen = new Set(all.filter((r) => r.id !== 'training:spots').flatMap((r) => r.kinds));
  expect(all.find((r) => r.id === 'training:spots')!.kinds.filter((k) => !seen.has(k))).toEqual([]);
});

describe('훈련 단추의 자리(T26)', () => {
  // 우정 테두리(143_38, 132_25), `!`, 고른 훈련마다, 섬 합숙(143_38, 132_37), 섬 특훈을 고름(148_17_special)
  it.each([
    'menu143_38_power',
    'menu132_37_camp',
    'menu132_25_power_a',
    'menu148_17_guts',
    'menu148_13_speed',
    'menu130_01',
    'menu132_46_wit',
    'train_b_stamina',
    'island148_17_special',
  ])('%s: 다섯 단추에 그려도 읽는 값이 그대로다', async (name) => {
    const { at, before } = await expectSame(await device(name), {}, 'menu');
    expect(all(at)).toHaveLength(5);
    if (!name.endsWith('special')) expect(read(before)['training-menu']).toBeDefined();
  });

  it('섬 합숙이 아닌 단추 둘레를 모두 두르면 값이 달라진다(시험이 가려진 것을 잡는지)', async () => {
    const image = await device('menu148_17_guts');
    const before = await run(still(image));
    const wide = all(spotsIn(before).at(-1)!).map(({ rect: [x, y, w, h], tag }) => ({
      rect: [x - 0.03, y - 0.03, w + 0.06, h + 0.03] as NormRect,
      tag: [tag[0], tag[1] - 0.035, tag[2] + 0.02, tag[3]] as NormRect,
    }));
    const after = read(await run(still(drawAdvice(image, wide, COLOR))));
    expect(after['training-menu']).not.toEqual(read(before)['training-menu']);
  });

  it('옮긴 화면비에서도 단추를 따라가고 값이 그대로다', async () => {
    for (const [name, screen] of [
      ['menu143_48_speed', TABLET.menu],
      ['menu143_38_power', TABLET.menu],
    ] as const) {
      const from = spotsIn(await run(still(await device(name)))).at(-1)!;
      for (const target of WIDE) {
        const made = await reframe(`tablet/tablet_${name}.jpg`, screen, TARGETS[target]!);
        const { at } = await expectSame(made.image, { safe: made.safe }, 'menu');
        from.spots.forEach((s, i) => {
          const [x, y, w, h] = s!.rect;
          const want = made.place(p('center', 'bottom', x, y, x + w, y + h));
          const got = at.spots[i]!.rect;
          const off = [
            got[0] * made.image.width - want.x,
            got[1] * made.image.height - want.y,
            got[2] * made.image.width - want.width,
            got[3] * made.image.height - want.height,
          ];
          for (const d of off) expect(Math.abs(d), `${name} ${target} ${i}`).toBeLessThan(4);
        });
      }
    }
  }, 120_000);

  it('버블이 걸친 단추만 비우고, 메뉴를 나오면 그 프레임에서 지운다', async () => {
    const [menu, main] = [await device('menu148_17_guts'), await device('hud_left04')];
    const [x, y, w, h] = spotsIn(await run(still(menu, 2))).at(-1)!.spots[0]!.rect;
    const events = await run([menu, menu, main, main], { occlusions: [[x, y, w / 2, h * 0.4]] });
    const seen = spotsIn(events);
    expect(seen.find((e) => e.screen)!.spots.map((s) => !!s)).toEqual([
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(seen.find((e) => e.at === 800)).toMatchObject({ screen: null, spots: [] });
    // 그 뒤로 건설 Pt의 자리가 더해져도(D385) 테두리는 돌아오지 않는다
    expect(seen.filter((e) => e.at > 800 && e.screen)).toEqual([]);
    // 메인 화면에서도 한 줄이 피할 자리는 있다
    expect(seen.at(-1)!.avoid.length).toBeGreaterThan(8);
  });
});

describe.skipIf(!hasKoreanFont)('선택지의 자리(T26)', () => {
  const ocr = nodeOcr();
  let three: Image;
  beforeAll(async () => {
    three = await device('event_legend_dinner');
  });
  afterAll(() => ocr.dispose());
  const choices = (events: readonly RecognitionEvent[]) =>
    events.findLast((e) => e.type === 'training-event')!;

  it.each(['event_legend_dinner', 'event_support_sr', 'event_support_r'])(
    '%s: 선택지마다 그려도 제목과 선택지가 그대로다',
    async (name) => {
      const { at, before } = await expectSame(await device(name), { ocr }, 'event');
      const e = choices(before);
      expect(all(at)).toHaveLength(e.choices.length);
      expect(at.key).toBe(e.key);
    },
    60_000,
  );

  it('옮긴 화면비에서도 그대로다', async () => {
    const screen: Screen = TABLET.event;
    for (const target of WIDE) {
      const file = 'tablet/tablet_event_legend_dinner.jpg';
      const { image, safe } = await reframe(file, screen, TARGETS[target]!);
      const { at } = await expectSame(image, { ocr, safe }, 'event');
      expect(all(at), target).toHaveLength(3);
    }
  }, 120_000);

  it('단추의 밝은 띠가 1~2px 흔들려도 깜박이지 않는다(D383)', async () => {
    const at = spotsIn(await run(still(three, 4), { ocr })).at(-1)!;
    /** 단추 바로 바깥 줄이 밝아진 그림: 테두리를 메우면 이렇게 된다 */
    const grown = (above: number, below: number): Image => {
      const data = new Uint8ClampedArray(three.data);
      const row = three.width * 4;
      for (const s of at.spots) {
        const [, y, , h] = s!.rect;
        const [top, bottom] = [Math.round(y * three.height), Math.round((y + h) * three.height)];
        // 테두리 자리(단추 바깥 0.006)까지가 띠 바깥이다: 안쪽의 밝은 줄로 덮는다
        for (let k = 0; k < 4 + above; k++)
          data.copyWithin((top + 4 - k) * row, (top + 7) * row, (top + 8) * row);
        for (let k = 0; k < 4 + below; k++)
          data.copyWithin((bottom - 4 + k) * row, (bottom - 8) * row, (bottom - 7) * row);
      }
      return { ...three, data };
    };
    for (const [above, below] of [
      [-3, -4],
      [-4, -3],
      [-2, -2],
    ] as const) {
      const moved = grown(above, below);
      const events = await run([...still(three, 4), moved, three, moved, moved, three], { ocr });
      const after = spotsIn(events).filter((e) => e.at >= at.at);
      expect(after, `${above} ${below}`).toEqual([at]);
    }
  }, 120_000);

  it('실기기 캡처: 테두리가 찍히고 화면이 1px 미만으로 밀려도 자리가 그대로다(D383)', async () => {
    const phases: Phase[] = [
      [0, 0],
      [0.25, 0.25],
      [0.5, 0.5],
      [0.75, 0.75],
      [0, 0.99],
    ];
    const frames = (name: string) =>
      deviceFrames(path.join(ROOT, `fixtures/capture/tablet/tablet_${name}.jpg`), phases);
    const plain = await frames('event152_choice');
    const lined = await frames('event152_choice_outline');
    const events = await run(
      [plain[0]!, plain[0]!, plain[0]!, ...phases.flatMap((_, i) => [lined[i]!, plain[4 - i]!])],
      { ocr },
    );
    const seen = spotsIn(events);
    expect(seen.map((e) => e.screen)).toEqual([null, 'event']);
    expect(seen[1]!.spots.map((s) => !!s)).toEqual([true, true]);
  }, 60_000);

  it('선택지를 눌러 단추가 사라지거나 다른 글자로 바뀌면 이벤트가 이어져도 지운다', async () => {
    const at = spotsIn(await run(still(three, 4), { ocr })).at(-1)!;
    /** 단추들을 메운다. 글자만 지우면 단추 수는 같다 */
    const wiped = (buttons: number[], whole: boolean): Image => {
      const data = new Uint8ClampedArray(three.data);
      for (const i of buttons) {
        const [x, y, w, h] = at.spots[i]!.rect;
        const from = whole ? x : x + w * 0.1;
        const color = whole ? [60, 50, 50, 255] : [255, 255, 255, 255];
        const bottom = (y + h * 0.85) * three.height;
        for (let j = Math.round((y + h * 0.15) * three.height); j < bottom; j++)
          for (let k = Math.round(from * three.width); k < (x + w * 0.8) * three.width; k++)
            data.set(color, (j * three.width + k) * 4);
      }
      return { ...three, data };
    };
    for (const next of [wiped([1], true), wiped([0, 1, 2], true), wiped([0, 1, 2], false)]) {
      const events = await run([...still(three, 4), next], { ocr });
      expect(spotsIn(events).at(-1)).toMatchObject({ screen: null, spots: [], at: 1600 });
    }
    // 단추는 그대로인데 하나의 그림만 다르면 한 프레임 기다린다(반짝임). 이어지면 지운다
    const one = wiped([1], false);
    const blink = await run([...still(three, 4), one, three, three], { ocr });
    expect(spotsIn(blink).at(-1)).toEqual(at);
    const kept = await run([...still(three, 4), one, one], { ocr });
    expect(spotsIn(kept).at(-1)).toMatchObject({ screen: null, spots: [], at: 2000 });
  }, 120_000);

  it('제자리에서 다음 이벤트로 바뀌면 새 key로 먼저 지우고, 그 뒤에 이벤트와 새 자리를 낸다', async () => {
    const next = await device('event_support_r');
    const events = await run([...still(three, 4), ...still(next, 6)], { ocr });
    const seen = events.filter((e) => e.type === 'training-spots' || e.type === 'training-event');
    const keys = [...new Set(seen.map((e) => e.key))];
    expect(keys.length).toBeGreaterThanOrEqual(2);
    for (const key of keys) {
      const mine = seen.filter((e) => e.key === key);
      expect(mine[0], key).toMatchObject({ type: 'training-spots', screen: null, spots: [] });
      // 자리는 그 이벤트의 선택지가 나간 뒤에만 낸다
      const placed = mine.findIndex((e) => e.type === 'training-spots' && e.screen);
      const told = mine.findIndex((e) => e.type === 'training-event' && e.choices.length > 0);
      expect(told, key).toBeGreaterThan(0);
      expect(placed, key).toBeGreaterThan(told);
    }
    // 앞 이벤트의 단추가 사라진 프레임부터는 그 자리가 없다
    expect(spotsIn(events).filter((e) => e.key === keys[0] && e.at >= 1600 && e.screen)).toEqual(
      [],
    );
  }, 60_000);

  it('다른 화면으로 가면 그 프레임에서 지우고, 피할 자리도 없다', async () => {
    const events = await run([...still(three, 4), await device('skill_top')], { ocr });
    expect(spotsIn(events).at(-1)).toMatchObject({ screen: null, spots: [], avoid: [], at: 1600 });
  }, 60_000);
});
