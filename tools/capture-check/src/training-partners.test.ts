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
  // 얼굴의 서명은 training-faces.test.ts가 본다
  const bare = ({ face: _face, ...p }: Partner): Partner => p;
  return events.flatMap((e) =>
    e.type === 'training-menu'
      ? [{ ...e, ...(e.partners && { partners: e.partners.map(bare) }) }]
      : [],
  );
}

/** 큰 숫자와 그 위의 작은 추가분(D371)을 더한 상승량 */
const totals = (m: {
  gains: (number | null)[];
  skillPt: number | null;
  extraGains?: number[];
  extraSkillPt?: number;
}) => ({
  gains: m.gains.map((v, i) => v! + (m.extraGains?.[i] ?? 0)),
  skillPt: m.skillPt! + (m.extraSkillPt ?? 0),
});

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
  'tablet/tablet_train_e_stamina.jpg': {
    partners: [{ ...one('none', 0), npc: 'director' }],
    marks: '00000',
  },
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
      ...totals(m),
      failRate: m.failRate,
    },
  };
const names = Object.keys(TRUTH);
/** 우정 테두리가 없다는 것까지 정해지는 만큼 이어진 프레임(400ms 간격) */
const long = (image: RgbaImage) => Array.from({ length: 7 }, () => image);
/** 네모 안의 색을 뺀 그림 */
function grey(img: RgbaImage, x0: number, y0: number, x1: number, y1: number): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      const v = (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
      data.set([v, v, v], i);
    }
  return { ...img, data };
}
const textOf = (xs?: (boolean | null)[]) =>
  xs?.map((v) => (v === null ? '?' : v ? '1' : '0')).join('');
const marksOf = (m: Menu) => textOf(m.hintButtons);

describe('훈련 메뉴의 우정·힌트·무인도: 실기기 프레임', () => {
  it.each(names)('%s', async (name) => {
    const want = TRUTH[name]!;
    const image = await load(name);
    const events = await menuOf(long(image), { fold: name.startsWith('fold/') });
    // 값은 바로 내고, 우정이 없다는 것이 정해지면 같은 key로 한 번 더 낸다
    expect(events).toHaveLength(2);
    expect(events[1]!.key).toBe(events[0]!.key);
    expect(textOf(events[0]!.friendshipButtons)).toBe((want.rings ?? '00000').replaceAll('0', '?'));
    const m = events.at(-1);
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
        const m = (await menuOf(long(image), { fold: name.startsWith('fold/') })).at(-1);
        check(m!.partners?.length, want.partners.length, `${name} 인원`);
        m!.partners?.forEach((p, i) => {
          const w = want.partners[i]!;
          check(p.type, w.type, `${name} 유형 ${i}`);
          // 칸이 없으면 모름이다
          if (p.npc) expect(p.npc, `${name} 인물 ${i}`).toBe(w.npc);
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
    const dim = grey(lit, 30, 868, 170, 955);
    const [flicker] = await menuOf([dim, lit]);
    expect(flicker!.friendshipButtons![0]).toBe(true);
    // 두 번 연달아 옅은 것으로도 모른다(D201). 오래 보아도 없으면 없는 것이다
    const gone = await menuOf(long(dim));
    expect(gone[0]!.friendshipButtons![0]).toBeNull();
    expect(gone.at(-1)!.friendshipButtons![0]).toBe(false);
    // 값을 낸 뒤에 다시 밝아져도 안다
    const late = await menuOf([dim, dim, dim, lit]);
    expect(late.map((e) => e.friendshipButtons![0])).toEqual([null, true]);
  });

  it('다른 훈련을 골라도 앞서 본 단추의 우정은 그대로다(D201)', async () => {
    const speed = await load('tablet/tablet_menu130_18.jpg');
    // 같은 턴에 스태미나를 고른 화면. 스피드 단추의 테두리가 옅어진 때로 만든다
    const stamina = grey(await load('tablet/tablet_menu130_19.jpg'), 10, 900, 150, 1040);
    const events = await menuOf([speed, speed, ...long(stamina)]);
    const after = events.filter((e) => e.selected === 'stamina');
    expect(after.length).toBeGreaterThan(0);
    for (const e of after) expect(e.friendshipButtons![0]).toBe(true);
    expect(textOf(after.at(-1)!.friendshipButtons)).toBe('10000');
  });

  it('섬 특훈을 고른 화면은 훈련 메뉴의 값으로 내지 않는다', async () => {
    for (const n of ['15', '21']) {
      const image = await load(`tablet/tablet_island_training_${n}.jpg`);
      expect(await menuOf([image, image, image])).toEqual([]);
    }
  });
});

describe('건설 계획을 채운 화면(D202)', () => {
  const file = path.join(ROOT, 'fixtures/capture/tablet/tablet_menu130_19.jpg');

  it('거칠게 압축된 그림에서도 계획 달성을 안다', async () => {
    const rough = await sharp(file)
      .resize({ width: 720, height: 1148, fit: 'fill' })
      .jpeg({ quality: 50 })
      .toBuffer();
    const { data, info } = await sharp(rough)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const image = {
      width: info.width,
      height: info.height,
      data: new Uint8ClampedArray(data),
    };
    expect((await menuOf([image, image]))[0]!.island).toMatchObject({ gain: 63, done: true });
  });

  it('버블이 머리글에 걸쳐도 무인도 칸을 잃지 않는다', async () => {
    const image = await load('tablet/tablet_menu130_19.jpg');
    const [m] = await menuOf([image, image], { occlusions: [APK132.occlusions.bubble!] });
    expect(m!.island).toEqual({ gain: 63, left: null, goal: null, done: true, evalTurns: 7 });
  });

  it('첫 두 프레임에 글자가 아직 없으면, 나타난 뒤에 붙여서 다시 낸다', async () => {
    const image = await load('tablet/tablet_menu130_19.jpg');
    const data = new Uint8ClampedArray(image.data);
    for (let y = 632; y < 654; y++)
      for (let x = 16; x < 134; x++) data.set([255, 255, 255, 255], (y * image.width + x) * 4);
    const early = { ...image, data };
    const events = await menuOf([early, early, image, image, image]);
    expect(events[0]!.island!.done).toBeNull();
    expect(events.at(-1)!.island!.done).toBe(true);
    expect(events.at(-1)!.gains).toEqual(events[0]!.gains);
  });
});

/** APK 132 캡처(이미 720×1148): 정답은 truth-132.json */
const APK132 = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'fixtures/capture/tablet/truth-132.json'), 'utf8'),
) as {
  occlusions: Record<string, NormRect>;
  menus: Record<
    string,
    NonNullable<Truth['values']> & {
      partners: Partner[];
      hintButtons: boolean[];
      friendshipButtons: boolean[];
      island: NonNullable<Menu['island']>;
      occlusions: string[];
      camp?: boolean;
    }
  >;
};

/**
 * 한 장으로는 알 수 없는 칸. 우정 테두리는 숨 쉬듯 옅어져 한 장에서는 안 보이기도 하고(D201), 한 장은 `!`가 말풍선에 반쯤
 * 가렸으며, 한 장은 실패율 말풍선이 튀어나오는 중이다
 */
const FAINT_RINGS: Record<string, string> = {
  '25_power_a': '00000',
  '25_power_b': '00000',
  '28_guts': '0?100',
  '28_power': '00100',
  '29_power': '00000',
  '50_speed': '10000',
  '50_power': '?0000',
  '51_guts': '0000?',
};

describe('훈련 메뉴: APK 132 캡처(D201~D205)', () => {
  it.each(Object.keys(APK132.menus))('%s', async (name) => {
    const want = APK132.menus[name]!;
    const id = /132_(.*)\.jpg/.exec(name)![1]!;
    const image = await load(`tablet/${name}`);
    const occlusions = want.occlusions.map((k) => APK132.occlusions[k]!);
    const events = await menuOf(long(image), { occlusions });
    const m = events.at(-1)!;
    expect(m).toMatchObject({
      selected: want.selected,
      ...totals(want),
      failRate: id === '50_speed' ? null : want.failRate,
    });
    expect(m.partners).toEqual(
      want.partners.map((p) => ({ ...p, bond: expect.any(Number) as number })),
    );
    m.partners!.forEach((p, i) =>
      expect(Math.abs(p.bond! - want.partners[i]!.bond!), `${i}`).toBeLessThanOrEqual(6),
    );
    expect(m.hintButtons).toEqual(
      want.hintButtons.map((v, i) => (id === '28_guts' && i === 1 ? null : v)),
    );
    // 패널이 덮은 상승량은 모름이다
    const { gain, ...island } = want.island;
    expect(m.island).toEqual({ ...island, gain: want.occlusions.includes('panel') ? null : gain });
    // 처음 내는 값에서는 안 보이는 테두리를 없다고 하지 않는다
    expect(events[0]!.friendshipButtons).not.toContain(false);
    expect(textOf(m.friendshipButtons)).toBe(
      want.camp ? '?????' : (FAINT_RINGS[id] ?? bits(want.friendshipButtons)),
    );
  });

  it('같은 턴에 다른 훈련을 눌러도 앞서 본 우정이 남는다(턴 35, 스피드 → 파워 → 근성)', async () => {
    const images = await Promise.all(
      ['35_speed', '35_power', '35_guts'].map((n) => load(`tablet/tablet_menu132_${n}.jpg`)),
    );
    const events = await menuOf(images.flatMap((i) => [i, i, i]));
    expect(new Set(events.map((e) => e.selected))).toEqual(new Set(['speed', 'power', 'guts']));
    for (const e of events) expect(e.friendshipButtons![0], e.selected).toBe(true);
  });
});

describe('게이지가 없는 얼굴 자리', () => {
  it('노란 나무 바닥을 MAX 게이지로 보지 않는다(D205)', async () => {
    const a = await load('tablet/tablet_menu130_23.jpg');
    const data = new Uint8ClampedArray(a.data);
    // 셋째 자리부터 아래로 띠와 같은 색의 바닥을 깐다. 널빤지 사이에는 옅은 금이 있다
    for (let y = 360; y < 680; y++)
      for (let x = 595; x < 720; x++)
        data.set((x + y) % 40 ? [250, 226, 128, 255] : [214, 178, 96, 255], (y * a.width + x) * 4);
    const m = (await menuOf(long({ ...a, data }))).at(-1)!;
    expect(m.partners!.map((p) => [p.type, p.band])).toEqual([
      ['group', 'blue'],
      ['speed', 'max'],
    ]);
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
  it('얼굴이 바뀌는 중이어도 상승량이 정해지면 바로 내고, 얼굴은 정해진 뒤에 붙인다', async () => {
    const a = await load('tablet/tablet_train_b_stamina.jpg');
    // 첫 프레임에는 얼굴이 아직 없다
    const data = new Uint8ClampedArray(a.data);
    for (let y = 150; y < 270; y++)
      for (let x = 595; x < 715; x++) data.set([180, 200, 240, 255], (y * a.width + x) * 4);
    const early = { ...a, data };
    const events = await menuOf([early, a, a, a]);
    // 상승량은 기다리지 않고 내고, 다음 프레임에 얼굴이 정해지면 붙여서 다시 낸다
    expect(events).toHaveLength(2);
    for (const e of events)
      expect(e).toMatchObject({ gains: [0, 12, 0, 6, 0], skillPt: 7, failRate: 1 });
    expect(events[0]!.partners).toBeUndefined();
    expect(events[1]!.partners).toHaveLength(1);
    expect((await menuOf([a, a, a]))[0]!.partners).toHaveLength(1);
  });
});
