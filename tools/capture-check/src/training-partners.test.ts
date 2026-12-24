/**
 * 훈련 메뉴의 우정 게이지·유형·`!`와 무인도 칸(T03, TRN-13 3단계)을 실기기 프레임으로 지킨다.
 * 정답은 그림을 보고 적었다. 게이지는 눈으로 잰 값이라 6까지 어긋나도 맞는 것으로 본다. 모르는 것은 비워야 한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { ROOT } from './harness.ts';

type Menu = Extract<RecognitionEvent, { type: 'training-menu' }>;
type Partner = NonNullable<Menu['partners']>[number];
type Change = 'none' | 'small' | 'jpeg' | 'blur' | 'nearest';

async function load(name: string, change: Change = 'none'): Promise<RgbaImage> {
  let s = sharp(path.join(ROOT, 'fixtures/capture', name)).resize({
    width: change === 'small' ? 600 : 720,
    // 원본(1904×3040)을 앱이 처리하는 720×1148로. 720×1150으로 받은 것도 맞춘다
    ...(/menu130|island_training/.test(name)
      ? { height: change === 'small' ? 957 : 1148, fit: 'fill' as const }
      : {}),
    ...(change === 'nearest' ? { kernel: 'nearest' as const } : {}),
  });
  if (change === 'jpeg') s = sharp(await s.jpeg({ quality: 60 }).toBuffer());
  if (change === 'blur') s = sharp(await s.png().toBuffer()).blur(0.7);
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

async function menuOf(
  images: RgbaImage[],
  o: { fold?: boolean; occlusions?: NormRect[] } = {},
): Promise<Menu[]> {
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
    ocr: null,
    ...(o.fold ? { areaCandidates: () => [[0, 101 / 2520, 1, 1 - 101 / 2520]] } : {}),
    occlusions: () => o.occlusions ?? [],
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events.flatMap((e) => (e.type === 'training-menu' ? [e] : []));
}

const one = (type: Partner['type'], bond: number, hint: boolean | null = false): Partner => ({
  type,
  bond,
  band: bond ? 'blue' : null,
  hint,
  friendship: false,
});
interface Truth {
  partners: Partner[];
  /** 다섯 단추의 `!`(1 있음, 0 없음, ? 말풍선에 반쯤 가림) */
  marks: string;
  island?: NonNullable<Menu['island']>;
  /** 다섯 단추의 우정 테두리(1 있음, 0 없음) */
  rings?: string;
  /** 상승량·스킬 Pt·실패율(새 캡처만) */
  values?: Pick<Menu, 'selected' | 'gains' | 'skillPt' | 'failRate'>;
}
const isle = (gain: number, left: number, evalTurns: number) => ({
  gain,
  left,
  goal: 'ticket' as const,
  done: false,
  evalTurns,
});
/** truth-130에는 없는 것: '앞으로' 줄이 분홍(계획 완성까지)인 캡처. 나머지는 파랑(첫 섬 특훈권까지) */
const PINK = ['08', '09', '16'];
const TRUTH: Record<string, Truth> = {
  'tablet/tablet_training_menu.jpg': {
    partners: [one('power', 40, true)],
    marks: '01100',
    island: isle(75, 0, 3),
  },
  'tablet/tablet_train_a_speed.jpg': { partners: [], marks: '00010' },
  'tablet/tablet_train_a_stamina.jpg': { partners: [], marks: '00010' },
  'tablet/tablet_train_a_power.jpg': { partners: [], marks: '00010' },
  'tablet/tablet_train_a_guts.jpg': { partners: [one('power', 19, true)], marks: '000?0' },
  'tablet/tablet_train_a_wit.jpg': {
    partners: [one('wit', 32), one('guts', 26)],
    marks: '00010',
  },
  'tablet/tablet_train_b_speed.jpg': {
    partners: [one('power', 35)],
    marks: '00000',
    island: isle(84, 32, 8),
  },
  'tablet/tablet_train_b_stamina.jpg': {
    partners: [one('guts', 26)],
    marks: '00000',
    island: isle(66, 50, 8),
  },
  'tablet/tablet_train_b_power.jpg': {
    partners: [one('power', 37)],
    marks: '00000',
    island: isle(78, 38, 8),
  },
  'tablet/tablet_train_b_guts.jpg': {
    partners: [one('friend', 25), one('speed', 51)],
    marks: '00000',
    island: isle(78, 38, 8),
  },
  'tablet/tablet_train_b_wit.jpg': { partners: [], marks: '00000', island: isle(60, 56, 8) },
  'tablet/tablet_train_d_stamina.jpg': { partners: [one('speed', 40)], marks: '00000' },
  // 표시가 없는 얼굴: 덱에 없는 시나리오 인물
  'tablet/tablet_train_e_stamina.jpg': { partners: [one('none', 0)], marks: '00000' },
  'fold/fold_training_22.jpg': { partners: [one('speed', 35), one('wit', 24)], marks: '01000' },
};
/** APK 130 캡처: 정답은 truth-130.json */
const { menus } = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'fixtures/capture/tablet/truth-130.json'), 'utf8'),
) as {
  menus: Record<
    string,
    NonNullable<Truth['values']> & {
      partners: Partner[];
      hintButtons: boolean[];
      friendshipButtons: boolean[];
      island: NonNullable<Menu['island']> | null;
    }
  >;
};
const bits = (xs: boolean[]) => xs.map((v) => (v ? '1' : '0')).join('');
for (const [file, m] of Object.entries(menus))
  TRUTH[`tablet/${file}`] = {
    partners: m.partners,
    marks: bits(m.hintButtons),
    rings: bits(m.friendshipButtons),
    ...(m.island
      ? {
          island: {
            ...m.island,
            goal: m.island.done
              ? null
              : PINK.some((n) => file.includes(`_${n}.`))
                ? 'plan'
                : 'ticket',
          },
        }
      : {}),
    values: {
      selected: m.selected,
      gains: m.gains,
      skillPt: m.skillPt,
      failRate: m.failRate,
    },
  };
const names = Object.keys(TRUTH);
const textOf = (xs?: (boolean | null)[]) =>
  xs?.map((v) => (v === null ? '?' : v ? '1' : '0')).join('');
const marksOf = (m: Menu) => textOf(m.hintButtons);

describe('훈련 메뉴의 우정·힌트·무인도: 실기기 프레임', () => {
  it.each(names)('%s', async (name) => {
    const want = TRUTH[name]!;
    const image = await load(name);
    const events = await menuOf([image, image, image], { fold: name.startsWith('fold/') });
    expect(events).toHaveLength(1);
    const [m] = events;
    expect(m!.partners).toEqual(
      want.partners.map((p) => ({ ...p, bond: expect.any(Number) as number })),
    );
    m!.partners!.forEach((p, i) =>
      expect(Math.abs(p.bond! - want.partners[i]!.bond!), `${i}`).toBeLessThanOrEqual(6),
    );
    expect(marksOf(m!)).toBe(want.marks);
    expect(textOf(m!.friendshipButtons)).toBe(want.rings ?? '00000');
    expect(m!.island).toEqual(want.island);
    if (want.values) expect(m).toMatchObject(want.values);
  });

  it.each(['small', 'jpeg', 'blur', 'nearest'] as const)(
    '%s: 못 읽으면 비우고, 틀린 값은 내지 않는다',
    async (change) => {
      let cells = 0;
      let empty = 0;
      const check = (got: unknown, want: unknown, what: string) => {
        cells++;
        if (got === null || got === undefined) empty++;
        else expect(got, what).toEqual(want);
      };
      for (const name of names) {
        const want = TRUTH[name]!;
        const image = await load(name, change);
        const [m] = await menuOf([image, image], { fold: name.startsWith('fold/') });
        check(m!.partners?.length, want.partners.length, `${name} 인원`);
        m!.partners?.forEach((p, i) => {
          const w = want.partners[i]!;
          check(p.type, w.type, `${name} 유형 ${i}`);
          check(p.hint, w.hint, `${name} ! ${i}`);
          check(p.band, w.band, `${name} 색 ${i}`);
          check(p.friendship, w.friendship, `${name} 우정 ${i}`);
          check(
            p.bond === null ? null : Math.abs(p.bond - w.bond!) <= 7,
            true,
            `${name} 게이지 ${i}`,
          );
        });
        [...want.marks].forEach((w, i) => {
          if (w !== '?') check(m!.hintButtons?.[i], w === '1', `${name} 단추 ${i}`);
        });
        [...(want.rings ?? '00000')].forEach((w, i) =>
          check(m!.friendshipButtons?.[i], w === '1', `${name} 테두리 ${i}`),
        );
        if (!want.island) expect(m!.island, name).toBeUndefined();
        for (const k of ['gain', 'goal', 'done', 'evalTurns'] as const)
          if (want.island) check(m!.island?.[k], want.island[k], `${name} 무인도 ${k}`);
        if (want.island && !want.island.done)
          check(m!.island?.left, want.island.left, `${name} 무인도 left`);
        else expect(m!.island?.left ?? null, name).toBeNull();
      }
      expect(empty / cells).toBeLessThan(0.1);
    },
    30_000,
  );
});

describe('우정 테두리', () => {
  it('한 프레임에서 옅어도 없는 것으로 굳히지 않는다', async () => {
    const lit = await load('tablet/tablet_menu130_18.jpg');
    // 첫 단추와 두 얼굴의 테두리를 지운 그림: 색을 빼서 회색 고리로 만든다
    const data = new Uint8ClampedArray(lit.data);
    const grey = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * lit.width + x) * 4;
          const v = (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
          data.set([v, v, v], i);
        }
    };
    grey(30, 868, 170, 955);
    const dim = { ...lit, data };
    const [flicker] = await menuOf([dim, lit]);
    expect(flicker!.friendshipButtons![0]).toBe(true);
    const [gone] = await menuOf([dim, dim]);
    expect(gone!.friendshipButtons![0]).toBe(false);
  });

  it('섬 특훈을 고른 화면은 훈련 메뉴의 값으로 내지 않는다', async () => {
    for (const n of ['15', '21']) {
      const image = await load(`tablet/tablet_island_training_${n}.jpg`);
      expect(await menuOf([image, image, image])).toEqual([]);
    }
  });
});

describe('가려진 자리는 모름이다', () => {
  it('패널이 얼굴과 건설 계획을 덮으면 인원을 내지 않고, 보이는 칸만 읽는다', async () => {
    const image = await load('tablet/tablet_train_c_stamina.png');
    const [m] = await menuOf([image, image], { occlusions: [[0.07, 0.275, 0.86, 0.335]] });
    expect(m!.partners).toBeUndefined();
    expect(marksOf(m!)).toBe('10011');
    expect(m!.island).toEqual({
      gain: null,
      left: null,
      goal: null,
      done: null,
      evalTurns: 9,
    });
    // 상승량은 전과 같다
    expect(m!.gains).toEqual([0, 14, 0, 6, 0]);
  });

  it('버블이 덮은 것만 비운다: `!`만 덮이면 그 칸만, 얼굴들 아래를 덮으면 그대로, 단추는 그 단추만', async () => {
    const image = await load('tablet/tablet_train_a_wit.jpg');
    const [corner] = await menuOf([image, image], { occlusions: [[0.935, 0.11, 0.065, 0.05]] });
    expect(corner!.partners!.map((p) => [p.type, p.hint])).toEqual([
      ['wit', null],
      ['guts', false],
    ]);
    const [below] = await menuOf([image, image], { occlusions: [[0.9, 0.5, 0.1, 0.06]] });
    expect(below!.partners).toHaveLength(2);
    const [button] = await menuOf([image, image], { occlusions: [[0.02, 0.78, 0.2, 0.05]] });
    expect(marksOf(button!)).toBe('?0010');
  });
});

describe('사건이 나오는 때와 다른 값은 그대로다', () => {
  it('얼굴이 바뀌는 중이어도 상승량이 정해지면 한 번만 내고, 얼굴은 비운다', async () => {
    const a = await load('tablet/tablet_train_b_stamina.jpg');
    // 첫 프레임에는 얼굴이 아직 없다
    const data = new Uint8ClampedArray(a.data);
    for (let y = 150; y < 270; y++)
      for (let x = 595; x < 715; x++) data.set([180, 200, 240, 255], (y * a.width + x) * 4);
    const early = { ...a, data };
    const events = await menuOf([early, a, a, a]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ gains: [0, 12, 0, 6, 0], skillPt: 7, failRate: 1 });
    expect(events[0]!.partners).toBeUndefined();
    expect((await menuOf([a, a, a]))[0]!.partners).toHaveLength(1);
  });
});
