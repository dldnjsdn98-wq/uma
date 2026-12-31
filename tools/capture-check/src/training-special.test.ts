/**
 * 무인도 훈련 메뉴의 [섬 특훈] 단추(TRN-13)를 태블릿 실기기 캡처로 지킨다: 잠김·특훈권, `우정 n명`, `!`.
 * 정답은 캡처를 보고 적었다. 모르는 것은 비워야 하고, 0명이나 다른 수로 적으면 안 된다.
 */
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
import type { IslandSpecial, NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { ROOT } from './harness.ts';

const LOCKED: IslandSpecial = { state: 'locked', friends: null, hint: null };
const NONE: IslandSpecial = { state: 'none', friends: null, hint: null };
const ready = (friends: number, hint = false): IslandSpecial => ({ state: 'ready', friends, hint });
const TRUTH: Record<string, IslandSpecial | undefined> = {
  menu130_01: LOCKED,
  menu130_05: NONE,
  menu130_08: ready(0),
  menu130_09: ready(0),
  menu130_10: ready(0),
  menu130_11: ready(0, true),
  menu130_14: ready(0, true),
  menu130_16: ready(0, true),
  menu130_18: ready(2),
  menu130_19: ready(2),
  menu130_22: ready(0, true),
  menu130_23: ready(1, true),
  menu130_24: ready(1, true),
  menu130_25: ready(3, true),
  menu130_26: ready(2),
  menu130_27: ready(2),
  menu132_25_power_a: ready(2),
  menu132_25_power_b: ready(2),
  menu132_28_guts: NONE,
  menu132_28_power: NONE,
  menu132_29_power: ready(1, true),
  menu132_30_power: NONE,
  menu132_33_speed: NONE,
  menu132_35_guts: NONE,
  menu132_35_power: NONE,
  menu132_35_speed: NONE,
  // 섬 합숙에는 단추가 없다
  menu132_37_camp: undefined,
  menu132_46_wit: ready(1, true),
  menu132_48_wit: ready(1, true),
  menu132_50_power: NONE,
  menu132_50_speed: NONE,
  menu132_51_guts: NONE,
  train_a_guts: LOCKED,
  train_a_power: LOCKED,
  train_a_speed: LOCKED,
  train_a_stamina: LOCKED,
  train_a_wit: LOCKED,
  train_b_guts: NONE,
  train_b_power: NONE,
  train_b_speed: NONE,
  train_b_stamina: NONE,
  train_b_wit: NONE,
  'train_c_stamina.png': NONE,
  train_d_stamina: LOCKED,
  train_e_stamina: LOCKED,
  training_menu: ready(0, true),
};
const names = Object.keys(TRUTH);
type Change = 'none' | 'small' | 'blur' | 'nearest' | 'jpeg';

async function load(name: string, change: Change = 'none'): Promise<RgbaImage> {
  const small = change === 'small';
  const file = name.includes('.') ? name : `${name}.jpg`;
  let s = sharp(path.join(ROOT, 'fixtures/capture/tablet', `tablet_${file}`)).resize({
    width: small ? 600 : 720,
    height: small ? 957 : 1148,
    fit: 'fill',
    ...(change === 'nearest' ? { kernel: 'nearest' as const } : {}),
  });
  if (change === 'blur') s = sharp(await s.png().toBuffer()).blur(0.7);
  if (change === 'jpeg') s = sharp(await s.jpeg({ quality: 60 }).toBuffer());
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
/** 배지가 없다는 것까지 정해지는 만큼 이어진 프레임 */
const long = (image: RgbaImage) => Array.from({ length: 7 }, () => image);

async function menuOf(
  images: RgbaImage[],
  windowsAt: (frame: number) => NormRect[] = () => [],
  /** 프레임마다 그림을 자른 횟수를 여기에 센다 */
  crops: number[] = [],
) {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = -1;
  const analyzer = localAnalyzer(
    createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    }),
  );
  await createCapturePipeline({
    source: arraySource(
      images.map((image, k) => async () => {
        index = k;
        return image;
      }),
      { intervalMs: 400 },
    ),
    analyzer: {
      ...analyzer,
      crop: (...args) => {
        crops[index] = (crops[index] ?? 0) + 1;
        return analyzer.crop(...args);
      },
    },
    profiles: loadScreenProfiles(),
    registry,
    ocr: null,
    occlusions: () => windowsAt(index),
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events.flatMap((e) => (e.type === 'training-menu' ? [e] : []));
}

/** 네모 안을 같은 프레임의 다른 색으로 칠한다 */
function painted(img: RgbaImage, [x0, y0, x1, y1]: number[], color: number[]): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  for (let y = y0!; y < y1!; y++)
    for (let x = x0!; x < x1!; x++) data.set([...color, 255], (y * img.width + x) * 4);
  return { ...img, data };
}
/** 단추 위의 `우정 n명` 배지 */
const BADGE = [566, 872, 690, 914];

describe('섬 특훈 단추: 실기기 캡처', () => {
  it.each(names)('%s', async (name) => {
    const events = await menuOf(long(await load(name)));
    expect(events.length).toBeGreaterThan(0);
    expect(events.at(-1)!.islandSpecial).toEqual(TRUTH[name]);
    // 처음 내는 값에서 배지가 없다고 서두르지 않는다
    if (TRUTH[name]?.friends === 0) expect(events[0]!.islandSpecial!.friends).toBeNull();
  });

  it.each(['small', 'blur', 'nearest', 'jpeg'] as const)(
    '%s: 못 읽으면 비우고, 틀린 값은 내지 않는다',
    async (change) => {
      let empty = 0;
      for (const name of names) {
        const got = (await menuOf(long(await load(name, change)))).at(-1)?.islandSpecial;
        const want = TRUTH[name];
        if (!want) {
          expect(got, name).toBeUndefined();
          continue;
        }
        if (!got) {
          empty++;
          continue;
        }
        expect(got.state, name).toBe(want.state);
        if (got.friends !== null) expect(got.friends, name).toBe(want.friends);
        else if (want.friends !== null) empty++;
        if (got.hint !== null) expect(got.hint, name).toBe(want.hint);
      }
      expect(empty / names.length).toBeLessThan(0.05);
    },
    60_000,
  );

  it('섬 특훈을 고른 화면은 훈련 메뉴의 값으로 내지 않는다', async () => {
    for (const n of ['15', '21'])
      expect(await menuOf(long(await load(`island_training_${n}`)))).toEqual([]);
  });
});

describe('섬 특훈 단추: 이어서 볼 때', () => {
  it('배지가 두 프레임 안 보여도 0명으로 굳히지 않고, 본 수를 메뉴에 있는 동안 지킨다', async () => {
    const shown = await load('menu130_18');
    const hidden = painted(shown, BADGE, [90, 90, 110]);
    const first = await menuOf([hidden, hidden, shown, shown, shown]);
    expect(first[0]!.islandSpecial).toEqual({ state: 'ready', friends: null, hint: false });
    expect(first.at(-1)!.islandSpecial!.friends).toBe(2);
    // 다른 훈련을 고른 뒤 배지가 옅어진 때
    const other = painted(await load('menu130_19'), BADGE, [235, 225, 220]);
    const later = await menuOf([shown, shown, ...long(other)]);
    for (const e of later) expect(e.islandSpecial!.friends).toBe(2);
    expect(new Set(later.map((e) => e.selected)).size).toBe(2);
  });

  it('우리 창이 단추를 덮으면 칸이 없고, 배지만 덮으면 그 수만 모름이다', async () => {
    const image = await load('menu130_25');
    const button: NormRect = [0.88, 0.82, 0.07, 0.045];
    const badge: NormRect = [0.88, 0.765, 0.07, 0.02];
    expect((await menuOf(long(image), () => [button])).at(-1)).not.toHaveProperty('islandSpecial');
    const [partly] = (await menuOf(long(image), () => [badge])).slice(-1);
    expect(partly!.islandSpecial).toEqual({ state: 'ready', friends: null, hint: true });
  });

  const COVERED: NormRect[] = [[0.88, 0.82, 0.07, 0.045]];
  it('처음 열 프레임을 가렸다가 치우면 그때 읽는다(D410)', async () => {
    const image = await load('menu130_08');
    const frames = Array.from({ length: 18 }, () => image);
    const events = await menuOf(frames, (k) => (k < 10 ? COVERED : []));
    expect(events[0]).not.toHaveProperty('islandSpecial');
    expect(events.at(-1)!.islandSpecial).toMatchObject({ state: 'ready' });
  });

  it('한 프레임씩 가려도 앞에서 센 것을 잃지 않는다(D431)', async () => {
    const image = await load('menu130_08');
    // 0명은 여러 번 보아야 정한다: 가릴 때마다 처음부터 세면 끝내 모른다
    const frames = Array.from({ length: 11 }, () => image);
    const events = await menuOf(frames, (k) => (k % 3 === 2 ? COVERED : []));
    expect(events.at(-1)!.islandSpecial).toEqual({ state: 'ready', friends: 0, hint: false });
  });

  it('오래 가려 더 읽지 않게 된 뒤에도, 치우면 다시 읽는다(D468)', async () => {
    const image = await load('menu130_08');
    // [섬 특훈] 단추와 오르는 건설 Pt를 함께 덮는다
    const panel: NormRect[] = [...COVERED, [0.22, 0.51, 0.1, 0.05]];
    const frames = Array.from({ length: 38 }, () => image);
    const crops: number[] = [];
    const events = await menuOf(frames, (k) => (k < 30 ? panel : []), crops);
    // 가린 채로는 끝없이 읽지 않는다: 다 읽은 뒤와 같은 만큼만 본다
    expect(crops[28]).toBeLessThan(crops[4]!);
    expect(crops[28]).toBe(crops.at(-1));
    const at = (n: number) => events.at(n)!;
    expect(at(0)).not.toHaveProperty('islandSpecial');
    expect(at(0).island!.gain).toBeNull();
    expect(at(-1).islandSpecial).toMatchObject({ state: 'ready' });
    expect(at(-1).island!.gain).toBeGreaterThan(0);
  });
});
