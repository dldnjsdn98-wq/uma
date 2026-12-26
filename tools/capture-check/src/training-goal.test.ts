/**
 * 육성 HUD의 `목표` 칸(TRN-13 4단계)을 태블릿·폴드 실기기 캡처로 지킨다. 정답은 캡처를 보고 적은 truth-goal.json.
 * 못 읽으면 비워야 하고, 'none'이나 다른 팬 수로 적으면 안 된다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { HudGoal, NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type OcrEngine, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture');
const { goals } = JSON.parse(fs.readFileSync(path.join(DIR, 'truth-goal.json'), 'utf8')) as {
  goals: Record<string, HudGoal>;
};
const names = Object.keys(goals);
type Change = 'none' | 'small' | 'blur' | 'nearest' | 'jpeg';

async function load(name: string, change: Change = 'none'): Promise<RgbaImage> {
  const width = change === 'small' ? 600 : 720;
  let s = sharp(path.join(DIR, name)).resize({
    width,
    ...(name.startsWith('tablet/')
      ? { height: Math.round((width * 1148) / 720), fit: 'fill' as const }
      : {}),
    ...(change === 'nearest' ? { kernel: 'nearest' as const } : {}),
  });
  if (change === 'blur') s = sharp(await s.png().toBuffer()).blur(0.7);
  if (change === 'jpeg') s = sharp(await s.jpeg({ quality: 60 }).toBuffer());
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 앱이 프레임을 넘길 때처럼 압축했다 푼 그림 */
async function pressed({ width, height, data }: RgbaImage, quality: number): Promise<RgbaImage> {
  const jpeg = await sharp(data, { raw: { width, height, channels: 4 } })
    .removeAlpha()
    .jpeg({ quality })
    .toBuffer();
  const out = await sharp(jpeg).ensureAlpha().raw().toBuffer();
  return { width, height, data: new Uint8ClampedArray(out) };
}

const blueAt = (img: RgbaImage, x: number, y: number) => img.data[(y * img.width + x) * 4 + 2]!;
/** 열 x0~x1에서 글자가 시작하는 줄 */
function topOf(img: RgbaImage, x0: number, x1: number, from: number, to: number): number {
  for (let y = from; y < to; y++)
    for (let x = x0; x <= x1; x++) if (blueAt(img, x, y) < 110) return y;
  throw new Error('글자가 없다');
}
/** 스탯 칸 아랫줄의 숫자 하나를 주황으로 물들여 x(소수 가능)에 놓는다 */
function stamp(
  to: Uint8ClampedArray,
  from: RgbaImage,
  [x0, x1]: readonly [number, number],
  x: number,
  top: number,
) {
  let bottom = 809;
  while (
    !Array.from({ length: x1 - x0 + 1 }, (_, i) => blueAt(from, x0 + i, bottom)).some(
      (b) => b < 110,
    )
  )
    bottom--;
  const ink = (u: number, v: number) =>
    u < x0 || u > x1 ? 0 : Math.min(1, (255 - blueAt(from, u, v)) / 235);
  const left = Math.floor(x);
  for (let v = -1; v < 17; v++)
    for (let u = 0; u <= x1 - x0 + 1; u++) {
      const at = x0 + u - (x - left);
      const t = at - Math.floor(at);
      const a =
        ink(Math.floor(at), bottom - 11 + v) * (1 - t) +
        ink(Math.floor(at) + 1, bottom - 11 + v) * t;
      const i = ((top + v) * 720 + left + u) * 4;
      if (a > 0.02)
        [254, 94, 0].forEach((c, k) => (to[i + k] = Math.min(to[i + k]!, 255 - a * (255 - c))));
    }
}

type Hud = Extract<RecognitionEvent, { type: 'training-hud' }>;
async function hudOf(
  images: RgbaImage[],
  ocr: OcrEngine | null,
  o: { fold?: boolean; windowsAt?: (frame: number) => NormRect[] } = {},
): Promise<Hud[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = -1;
  await createCapturePipeline({
    source: arraySource(
      images.map((image, k) => async () => {
        index = k;
        return image;
      }),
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
    ocr,
    ...(o.fold ? { areaCandidates: () => [[0, 101 / 2520, 1, 1 - 101 / 2520]] } : {}),
    occlusions: () => o.windowsAt?.(index) ?? [],
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events.flatMap((e) => (e.type === 'training-hud' ? [e] : []));
}
/** 멈춘 화면: 목표는 다른 값이 그대로인 프레임에서 읽는다 */
const still = (image: RgbaImage) => [image, image, image];
const fold = (name: string) => name.startsWith('fold/fold_');
/** 이 시험의 글자 인식 엔진은 작은 '벚'을 '벌'로 읽는다. 기기의 엔진과는 다르다 */
const known = (text: string | null) => text?.replace('벌꽃상', '벚꽃상') ?? null;

describe.skipIf(!hasKoreanFont)('목표 칸: 실기기 캡처', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it.each(names)('%s', async (name) => {
    const goal = (await hudOf(still(await load(name)), ocr, { fold: fold(name) })).at(-1)!.goal!;
    expect({ ...goal, text: known(goal.text) }).toEqual(goals[name]);
  });

  it('우리 패널이 목표 칸을 덮으면 칸을 내지 않는다', async () => {
    const image = await load('tablet/tablet_menu130_14.jpg');
    const over: NormRect[] = [
      [0.3, 0.02, 0.6, 0.06],
      [0.75, 0.09, 0.07, 0.045],
    ];
    for (const window of over) {
      const events = await hudOf(still(image), ocr, { windowsAt: () => [window] });
      expect(events.length).toBeGreaterThan(0);
      for (const e of events) expect(e).not.toHaveProperty('goal');
    }
    // 치우면 읽는다
    const later = await hudOf([...still(image), image], ocr, {
      windowsAt: (k) => (k ? [] : [over[0]!]),
    });
    expect(later.at(-1)!.goal).toEqual(goals['tablet/tablet_menu130_14.jpg']);
  });

  it('턴과 스탯이 바뀐 프레임에서는 목표를 읽지 않아 늦추지 않고, 앞의 목표를 새 값에 붙이지도 않는다', async () => {
    const [short, done] = [
      await load('tablet/tablet_menu130_24.jpg'),
      await load('tablet/tablet_menu130_25.jpg'),
    ];
    const events = await hudOf([...still(short), ...still(done)], ocr);
    expect(events[0]).not.toHaveProperty('goal');
    const before = events.filter((e) => e.turnsLeft === events[0]!.turnsLeft);
    expect(before.at(-1)!.goal).toEqual(goals['tablet/tablet_menu130_24.jpg']);
    const after = events.filter((e) => e.turnsLeft === events.at(-1)!.turnsLeft);
    expect(after[0]).not.toHaveProperty('goal');
    expect(after.at(-1)!.goal).toEqual(goals['tablet/tablet_menu130_25.jpg']);
  });

  it('그림이 그대로면 글자를 다시 읽지 않고, 사건도 다시 내지 않는다', async () => {
    const image = await load('tablet/tablet_menu130_14.jpg');
    let calls = 0;
    const counted: OcrEngine = {
      ...ocr,
      recognize: (...a) => (calls++, ocr.recognize(...a)),
    };
    await hudOf(still(image), counted);
    const first = calls;
    const events = await hudOf(
      Array.from({ length: 8 }, () => image),
      counted,
    );
    expect(calls - first).toBe(first);
    const goalsSeen = events.map((e) => JSON.stringify(e.goal));
    expect(goalsSeen[0]).toBeUndefined();
    // 한 번 읽은 뒤에는 그대로다
    const from = goalsSeen.findIndex((g) => g);
    expect(from).toBeGreaterThan(0);
    expect(new Set(goalsSeen.slice(from)).size).toBe(1);
  });
});

/** 윗줄은 늘 같게 읽히는 가짜 글자 인식: 상태와 팬 수는 엔진 없이 읽는다 */
const fake = {
  recognize: async () => ({ text: '목표', confidence: 90, lines: [], words: [] }),
  dispose: async () => {},
} as unknown as OcrEngine;

describe('목표 칸: 화질이 나쁠 때', () => {
  it.each(['small', 'blur', 'nearest', 'jpeg'] as const)(
    '%s: 못 읽으면 비우고, 틀린 상태나 팬 수는 내지 않는다',
    async (change) => {
      let empty = 0;
      for (const name of names) {
        const events = await hudOf(still(await load(name, change)), fake, { fold: fold(name) });
        const goal = events.at(-1)?.goal;
        const want = goals[name]!;
        if (goal?.status == null) {
          empty++;
          continue;
        }
        expect(goal.status, name).toBe(want.status);
        if (goal.fansLeft !== null || want.fansLeft === null)
          expect(goal.fansLeft, name).toBe(want.fansLeft);
      }
      expect(empty / names.length).toBeLessThan(0.02);
    },
    60_000,
  );

  it('앱이 넘기는 압축(JPEG 90)과 그보다 거친 85에서도 상태와 팬 수를 읽는다(D331)', async () => {
    for (const quality of [90, 85])
      for (const name of ['menu130_14', 'menu130_18', 'menu130_25', 'menu132_37_camp']) {
        const key = `tablet/tablet_${name}.jpg`;
        const goal = (await hudOf(still(await pressed(await load(key), quality)), fake)).at(
          -1,
        )!.goal!;
        const { status, fansLeft } = goals[key]!;
        expect(goal, `${name} ${quality}`).toMatchObject({ status, fansLeft });
      }
  }, 60_000);

  it('둥근 숫자가 이어져 붙은 3,798명도 읽는다(D331)', async () => {
    const base = await load('tablet/tablet_menu130_14.jpg');
    const [max, camp] = [
      await load('tablet/tablet_menu130_18.jpg'),
      await load('tablet/tablet_menu132_37_camp.jpg'),
    ];
    let read = 0;
    const shifts = [-0.5, -0.25, 0, 0.25, 0.5];
    for (const shift of shifts) {
      // 스탯 칸의 작은 "/1850"과 "/1739"에서 8과 9를 주황으로 물들여, 팬 수의 5와 2 자리에 놓는다
      const data = new Uint8ClampedArray(base.data);
      for (let y = 97; y < 113; y++) data.fill(255, (y * 720 + 540) * 4, (y * 720 + 558) * 4);
      const top = topOf(base, 530, 537, 94, 116);
      stamp(data, camp, [251, 258], 541 + shift, top);
      stamp(data, max, [130, 138], 549 + shift, top);
      const image = await pressed({ ...base, data }, 90);
      const goal = (await hudOf(still(image), fake)).at(-1)!.goal!;
      expect(goal.status).toBe('short');
      expect([3798, null]).toContain(goal.fansLeft);
      if (goal.fansLeft !== null) read++;
    }
    expect(read).toBe(shifts.length);
  }, 60_000);

  it("숫자 뒤가 '명'이 아니면 팬 수로 내지 않는다", async () => {
    const image = await load('tablet/tablet_menu130_14.jpg');
    // '명'(x 560~572)의 자리를 좌우로 뒤집은 글자나 앞의 숫자 '2'로 바꾼다
    const swapped = (from: (x: number) => number): RgbaImage => {
      const data = new Uint8ClampedArray(image.data);
      for (let y = 98; y < 118; y++)
        for (let x = 559; x < 574; x++) {
          const at = (y * 720 + from(x)) * 4;
          data.set(image.data.subarray(at, at + 4), (y * 720 + x) * 4);
        }
      return { ...image, data };
    };
    for (const other of [swapped((x) => 1132 - x), swapped((x) => x - 10)]) {
      const goal = (await hudOf(still(other), fake)).at(-1)!.goal!;
      expect(goal).toMatchObject({ status: 'short', fansLeft: null });
    }
  });

  it('글자 인식 엔진이 없으면 윗줄은 비우고, 아랫줄이 없다고 하지 않는다', async () => {
    const short = await hudOf(still(await load('tablet/tablet_menu130_14.jpg')), null);
    expect(short.at(-1)!.goal).toEqual({ text: null, status: 'short', fansLeft: 3752 });
    const single = await hudOf(still(await load('tablet/tablet_hud_left05.jpg')), null);
    expect(single.at(-1)).not.toHaveProperty('goal');
  });
});
