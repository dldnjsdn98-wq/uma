/**
 * 스킬 화면의 '현재 스킬 Pt'(B13)를 저장소의 태블릿 캡처 전부로 지킨다. 앱이 처리하는 크기와 압축으로 줄인 프레임이고,
 * 모양으로만 읽으므로 글자 인식 엔진은 주지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadPhoneProfiles,
  loadScreenProfiles,
  localAnalyzer,
  mergeProfiles,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { deviceFrames, WIDTH, type Phase } from './device-frames.ts';
import { ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
type Truth = Record<string, Record<string, { skillPt?: number; pt?: number }>>;
/** 파일 이름 → 화면에 적힌 Pt */
const WANT = new Map(
  ['', '-129', '-130', '-132'].flatMap((n) => {
    const t = JSON.parse(fs.readFileSync(path.join(DIR, `truth${n}.json`), 'utf8')) as Truth;
    return Object.entries({ ...t['skills'], ...t['skillBuy'] }).flatMap(([file, s]) => {
      const pt = s.skillPt ?? s.pt;
      return pt === undefined ? [] : [[file, pt] as const];
    });
  }),
);
/** 줄일 때 픽셀이 놓이는 자리 */
const PHASES: readonly Phase[] = [
  [0, 0],
  [0.5, 0.5],
  [0.3, 0.8],
  [0.75, 0.25],
];
const frames = (file: string, phases = PHASES) => deviceFrames(path.join(DIR, file), phases);

/** 숫자가 놓이는 자리(정규화). 네 자리까지 */
const NUMBER: NormRect = [528 / 720, 364 / 1148, 61 / 720, 24 / 1148];
/** 숫자 하나가 차지하는 폭과 맨 끝 숫자의 오른쪽 끝(720×1148 px) */
const PITCH = 15;
const RIGHT = 588;

type Rows = Extract<RecognitionEvent, { type: 'training-skill-rows' }>;
interface Shot {
  image: RgbaImage;
  occlusions?: NormRect[];
}
/** 프레임마다 그때까지 마지막으로 낸 사건 */
async function read(shots: readonly Shot[]): Promise<(Rows | undefined)[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  let shown = 0;
  let last: Rows | undefined;
  const out: (Rows | undefined)[] = [];
  await createCapturePipeline({
    source: arraySource(
      shots.map(({ image }, i) => async () => {
        shown = i;
        return { ...image, data: new Uint8ClampedArray(image.data) };
      }),
      { intervalMs: 500 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    ),
    profiles: mergeProfiles(loadScreenProfiles(), loadPhoneProfiles()),
    registry,
    ocr: null,
    sampler: { fps: 2, skipSimilar: false },
    occlusions: () => shots[shown]?.occlusions ?? [],
    onEvent: (e) => {
      if (e.type === 'training-skill-rows') last = e;
    },
    onFrame: ({ kind }) => out.push(kind === 'training-skills' ? last : undefined),
  }).run();
  return out;
}

/** 우리 창을 칠한다: 어두운 바탕에 밝은 글자 줄 */
function painted(img: RgbaImage, [x, y, w, h]: NormRect): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  for (let v = Math.round(y * img.height); v < Math.min(img.height, (y + h) * img.height); v++)
    for (let u = Math.round(x * img.width); u < Math.min(img.width, (x + w) * img.width); u++) {
      const text = v % 20 < 8 && u % 9 < 4;
      data.set(text ? [255, 190, 90] : [24, 32, 30], (v * img.width + u) * 4);
    }
  return { ...img, data };
}

/** 다른 캡처의 숫자 칸을 옮겨 붙여 새 수를 만든다. from = [캡처, 오른쪽에서 몇째 칸] */
function withDigits(base: RgbaImage, from: readonly (readonly [RgbaImage, number])[]): RgbaImage {
  const data = new Uint8ClampedArray(base.data);
  from.forEach(([src, slot], i) => {
    const to = RIGHT - PITCH * (from.length - i);
    const at = RIGHT - PITCH * (slot + 1);
    for (let y = 360; y < 394; y++)
      data.set(
        src.data.subarray((y * WIDTH + at) * 4, (y * WIDTH + at + PITCH) * 4),
        (y * WIDTH + to) * 4,
      );
  });
  return { ...base, data };
}

const overlaps = (a: NormRect, b: NormRect) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

describe("스킬 화면의 '현재 스킬 Pt'(B13)", () => {
  it('정답이 있는 스킬 화면 전부: 틀리게 읽은 칸도 못 읽은 칸도 없다', async () => {
    expect(WANT.size).toBe(9);
    const wrong: string[] = [];
    for (const [file, pt] of WANT)
      for (const [i, image] of (await frames(file)).entries()) {
        const [got] = await read([{ image }]);
        if (got?.skillPt !== pt) wrong.push(`${file}/${i}: ${got?.skillPt} ≠ ${pt}`);
      }
    expect(wrong).toEqual([]);
  }, 120_000);

  it('우리 창이 숫자를 덮으면 칸이 없고, 다른 곳을 덮으면 그대로 읽는다', async () => {
    // 패널은 위아래로, 버블은 숫자 둘레로 옮긴다
    const panels = Array.from({ length: 17 }, (_, i): NormRect => [0.1, i * 0.05, 0.85, 0.2]);
    const bubbles = [470, 500, 515, 530, 545, 560, 575, 590, 620].flatMap((x) =>
      [330, 350, 372, 385, 400].map((y): NormRect => [x / 720, y / 1148, 52 / 720, 52 / 1148]),
    );
    const wrong: string[] = [];
    let kept = 0;
    for (const file of ['tablet_skill_top.jpg', 'tablet_skills_brief_mid.jpg']) {
      const pt = WANT.get(file)!;
      const [image] = await frames(file, [[0.3, 0.8]]);
      for (const o of [...panels, ...bubbles]) {
        const [first, second] = await read([
          { image: image! },
          { image: painted(image!, o), occlusions: [o] },
        ]);
        expect(first?.skillPt).toBe(pt);
        const got = second?.skillPt;
        const hidden = overlaps(o, NUMBER);
        if (hidden ? got !== undefined : got !== undefined && got !== pt)
          wrong.push(`${file} ${o.join()}: ${got}`);
        if (!hidden && got === pt) kept++;
      }
    }
    expect(wrong).toEqual([]);
    expect(kept).toBeGreaterThan(40);
  }, 120_000);

  it('스킬을 배워 Pt가 줄면 바로 새 값을 낸다', async () => {
    const [before] = await frames('tablet_skill132_circle_before.jpg', [[0, 0]]);
    const [after] = await frames('tablet_skill132_circle_after.jpg', [[0, 0]]);
    const got = await read([{ image: before! }, { image: before! }, { image: after! }]);
    expect(got.map((e) => e?.skillPt)).toEqual([596, 596, 505]);
  }, 60_000);

  it('네 자리도 읽는다(캡처의 숫자 칸을 옮겨 만든 그림)', async () => {
    const one = async (file: string) => (await frames(file, [[0, 0]]))[0]!;
    const [a, b, c] = [
      await one('tablet_skill132_circle_before.jpg'), // 596
      await one('tablet_skill132_max.jpg'), // 188
      await one('tablet_skill_top.jpg'), // 401
    ];
    const made: [number, readonly (readonly [RgbaImage, number])[]][] = [
      [1596, [[b, 2], [a, 2], [a, 1], [a, 0]]],
      [1188, [[b, 2], [b, 2], [b, 1], [b, 0]]],
      [4019, [[c, 2], [c, 1], [c, 0], [a, 1]]],
      [40, [[c, 2], [c, 1]]],
    ]; // prettier-ignore
    for (const [pt, digits] of made) {
      // 남은 숫자가 비치지 않게 두 자리 밑으로 줄일 때는 빈 바탕(한 자리 캡처)에 붙인다
      const base = digits.length < 3 ? await one('tablet_skill_buy_after.jpg') : a;
      const [got] = await read([{ image: withDigits(base, digits) }]);
      expect(got?.skillPt, String(pt)).toBe(pt);
    }
  }, 60_000);

  it('숫자 하나를 잃으면 남은 숫자만으로 내지 않는다', async () => {
    const [image] = await frames('tablet_skill132_circle_before.jpg', [[0, 0]]); // 596
    for (const slot of [0, 1]) {
      const data = new Uint8ClampedArray(image!.data);
      const x = RIGHT - PITCH * (slot + 1);
      for (let y = 360; y < 394; y++)
        for (let u = x; u < x + PITCH; u++) data.set([216, 216, 222], (y * WIDTH + u) * 4);
      const [got] = await read([{ image: { ...image!, data } }]);
      expect(got, String(slot)).toBeDefined();
      expect(got, String(slot)).not.toHaveProperty('skillPt');
    }
  }, 60_000);

  describe('앞자리가 흐리거나 덮였는데 occlusions가 아직 오지 않았다', () => {
    const GREY = [216, 216, 222] as const;
    type Pixel = (x: number, y: number) => number;
    /** 자리마다 color를 섞는다. amount = 섞는 비율 */
    const mixed = (img: RgbaImage, color: readonly number[], amount: Pixel): RgbaImage => {
      const data = new Uint8ClampedArray(img.data);
      for (let y = 300; y < 450; y++)
        for (let x = 450; x < 660; x++) {
          const a = amount(x, y);
          const i = (y * WIDTH + x) * 4;
          for (let c = 0; c < 3; c++) data[i + c] = data[i + c]! * (1 - a) + color[c]! * a;
        }
      return { ...img, data };
    };
    const box =
      (x0: number, x1: number, a: number): Pixel =>
      (x, y) =>
        x >= x0 && x <= x1 && y >= 360 && y <= 393 ? a : 0;
    const disc =
      (cx: number, cy: number, r: number): Pixel =>
      (x, y) =>
        Math.hypot(x - cx, y - cy) <= r ? 1 : 0;
    /** 이어서 낸 사건의 값. 사건은 있어야 한다: 스킬 화면인 줄은 안다 */
    const values = async (images: readonly RgbaImage[]) => {
      const got: (number | undefined)[] = [];
      for (const image of images) {
        const [e] = await read([{ image }]);
        expect(e).toBeDefined();
        got.push(e!.skillPt);
      }
      return got;
    };
    const none = PHASES.map(() => undefined);
    const BEFORE = 'tablet_skill132_circle_before.jpg'; // 596

    it.each([0.3, 0.5, 0.7, 0.8])(
      '596의 첫 자리가 %f만큼 흐려지면 96으로 내지 않는다',
      async (a) => {
        const images = (await frames(BEFORE)).map((im) => mixed(im, GREY, box(543, 557, a)));
        for (const v of await values(images)) expect([undefined, 596]).toContain(v);
        if (a === 0.5) expect(await values(images)).toEqual(none);
      },
      60_000,
    );

    it('40의 첫 자리가 흐려지면 0으로 내지 않는다', async () => {
      const top = await frames('tablet_skill_top.jpg'); // 401
      const blank = await frames('tablet_skill_buy_after.jpg'); // 2
      const made = top.map((im, i) =>
        withDigits(blank[i]!, [
          [im, 2],
          [im, 1],
        ]),
      );
      expect(await values(made)).toEqual(PHASES.map(() => 40));
      const faded = made.map((im) => mixed(im, GREY, box(558, 572, 0.55)));
      expect(await values(faded)).toEqual(none);
    }, 60_000);

    it.each([
      ['어두운', [24, 32, 30]],
      ['흰', [255, 255, 255]],
    ] as const)(
      '%s 버블이 첫 자리를 덮으면 96으로 내지 않는다',
      async (_, color) => {
        const images = await frames(BEFORE);
        expect(await values(images.map((im) => mixed(im, color, disc(532, 376, 26))))).toEqual(
          none,
        );
        // 버블이 어디에 걸치든 틀린 값은 없다
        for (let x = 490; x <= 620; x += 5)
          for (const y of [340, 358, 376, 394, 412]) {
            const [v] = await values([mixed(images[0]!, color, disc(x, y, 26))]);
            expect([undefined, 596], `${x},${y}`).toContain(v);
          }
      },
      60_000,
    );

    it('숫자의 획을 가린 작은 점 때문에 188을 138로 내지 않는다', async () => {
      const images = await frames('tablet_skill132_max.jpg');
      const dotted = images.map((im) => mixed(im, [24, 32, 30], disc(560, 376, 6)));
      expect(await values(dotted)).toEqual(none);
    }, 60_000);
  });

  it('스킬 획득 확인·완료 창에서는 내지 않는다', async () => {
    for (const name of ['skill_buy_confirm', 'skill_buy_done', 'learn143_confirm', 'learn143_done'])
      for (const image of await frames(`tablet_${name}.jpg`))
        expect((await read([{ image }]))[0], name).toBeUndefined();
  }, 60_000);
});
