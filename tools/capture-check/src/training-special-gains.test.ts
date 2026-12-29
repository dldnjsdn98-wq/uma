/**
 * [섬 특훈]을 고른 화면의 상승량, 건설 Pt, 시설 칸의 얼굴(`training-special`). 글자 인식 엔진은 쓰지 않는다. 정답은
 * truth-130·148.json의 islandSpecial(facilities = 스피드·스태미나·파워·근성·지능·별 칸의 얼굴). 틀린 값을 내느니 비워야 한다.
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
import type { NormRect, TrainingPartner } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { deviceFrames, type Phase } from './device-frames.ts';
import { ROOT } from './harness.ts';
import { TARGETS } from './reframe-read.ts';
import { p, reframe, type Image } from './reframe.ts';

const DIR = path.join(ROOT, 'fixtures/capture');
interface Special {
  gains: number[];
  extraGains: number[];
  skillPt: number;
  extraSkillPt: number;
  buildPt: number;
  facilities: Omit<TrainingPartner, 'bond'>[][];
}
const truth = Object.assign(
  {},
  ...['truth-130.json', 'truth-148.json'].map(
    (f) => JSON.parse(fs.readFileSync(path.join(DIR, 'tablet', f), 'utf8')).islandSpecial,
  ),
) as Record<string, Special>;

const PHASES: Phase[] = [
  [0, 0],
  [0.25, 0.25],
  [0.5, 0.5],
  [0.75, 0.75],
  [0, 0.5],
];
/** 원본은 기기처럼 줄이고, 이미 720 폭인 캡처는 그대로 */
async function load(name: string): Promise<Image[]> {
  const file = path.join(DIR, name);
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width > 1080) return deviceFrames(file, PHASES);
  return [{ width: info.width, height: info.height, data: new Uint8ClampedArray(data) }];
}

async function run(
  images: readonly Image[],
  occlusions: (frame: number) => NormRect[] = () => [],
  safe: readonly NormRect[] = [],
): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = 0;
  await createCapturePipeline({
    source: arraySource(
      images.map((image, i) => async () => {
        index = i;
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
    ocr: null,
    areaCandidates: () => safe,
    occlusions: () => occlusions(index),
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const specials = (events: readonly RecognitionEvent[]) =>
  events.filter((e) => e.type === 'training-special');
const still = (image: Image, n = 8) => Array.from({ length: n }, () => image);
const gainsOf = (t: Special) => t.gains.map((v, i) => v + t.extraGains[i]!);

describe('섬 특훈을 고른 화면(training-special)', () => {
  it.each(Object.entries(truth))(
    '%s: 상승량과 건설 Pt가 맞고, 얼굴은 수가 맞으며 틀린 유형이 없다',
    async (name, want) => {
      for (const image of await load(`tablet/${name}`)) {
        const events = await run(still(image));
        const got = specials(events);
        // 상승량은 두 번째 프레임에 나온다
        expect(got[0]).toMatchObject({ at: 400, gains: gainsOf(want) });
        const last = got.at(-1)!;
        expect(last).toMatchObject({
          key: 'm1:special',
          gains: gainsOf(want),
          skillPt: want.skillPt + want.extraSkillPt,
          buildPt: want.buildPt,
        });
        const faces = want.facilities.flat();
        expect(last.partners).toHaveLength(faces.length);
        last.partners!.forEach((p, i) => {
          const { type, band, hint, friendship } = faces[i]!;
          // 작아서 흐린 표시는 비운다
          expect([type, null], `${i} type`).toContain(p.type);
          expect([band, null], `${i} band`).toContain(p.band);
          expect([hint, friendship], `${i}`).toEqual([p.hint, p.friendship]);
        });
        expect(events.some((e) => e.type === 'training-menu')).toBe(false);
      }
    },
    60_000,
  );

  it('훈련 → 섬 특훈 → 같은 훈련: 서로의 값이 섞이지 않고, 돌아온 훈련도 다시 낸다', async () => {
    const [guts] = await load('tablet/tablet_menu148_17_guts.jpg');
    const [special] = await load('tablet/tablet_island148_17_special.jpg');
    const want = truth['tablet_island148_17_special.jpg']!;
    const events = await run([...still(guts!, 3), ...still(special!, 3), ...still(guts!, 3)]);
    const menus = events.filter((e) => e.type === 'training-menu');
    expect([...new Set(menus.map((e) => e.key))]).toEqual(['m1:guts']);
    expect(menus.some((e) => e.at < 1200)).toBe(true);
    expect(menus.some((e) => e.at >= 2400)).toBe(true);
    for (const e of menus) expect(e.gains).toEqual(menus[0]!.gains);
    const got = specials(events);
    expect(got.length).toBeGreaterThan(0);
    for (const e of got) {
      expect(e).toMatchObject({ key: 'm1:special', gains: gainsOf(want) });
      expect(e.at >= 1600 && e.at < 2400).toBe(true);
    }
  }, 60_000);

  it('앞 훈련의 숫자가 남았거나 숫자가 덜 나타난 프레임은 내지 않는다', async () => {
    const [guts] = await load('tablet/tablet_menu148_17_guts.jpg');
    const [special] = await load('tablet/tablet_island148_17_special.jpg');
    /** 상승량이 뜨는 줄만 다른 화면의 것으로 */
    const mixed = { ...special!, data: new Uint8ClampedArray(special!.data) };
    const [from, to] = [600 * mixed.width * 4, 750 * mixed.width * 4];
    mixed.data.set(guts!.data.subarray(from, to), from);
    const events = await run([...still(mixed, 3), ...still(special!, 3)]);
    const want = gainsOf(truth['tablet_island148_17_special.jpg']!);
    expect(specials(events).map((e) => e.gains)).toEqual(specials(events).map(() => want));
    expect(specials(events)[0]!.at).toBe(1600);
  }, 60_000);

  it('버블이 화살표 줄에 걸친 채 다른 훈련으로 바꾸면 그 훈련의 값을 섬 특훈으로 내지 않는다', async () => {
    const [guts] = await load('tablet/tablet_menu148_17_guts.jpg');
    const [special] = await load('tablet/tablet_island148_17_special.jpg');
    const want = truth['tablet_island148_17_special.jpg']!;
    // '결정' 화살표가 뜨는 줄의 왼쪽 끝과 오른쪽 끝(섬 특훈의 화살표)
    const left: NormRect = [0.02, 0.86, 0.12, 0.05];
    const right: NormRect = [0.82, 0.86, 0.12, 0.05];
    for (const over of [[left], [right], [left, right]]) {
      const frames = [...still(special!, 3), ...still(guts!, 12)];
      const events = await run(frames, (i) => (i < 2 ? [] : over));
      const got = specials(events);
      expect(got.length).toBeGreaterThan(0);
      for (const e of got) expect(e.gains, `${over.length} ${e.at}`).toEqual(gainsOf(want));
      // 섬 특훈의 화살표가 보이는데 없으면, 단추들이 섬 특훈 때의 자리라고 하지 않는다
      const last = events.findLast((e) => e.type === 'training-spots')!;
      if (over.length === 1 && over[0] === left) expect(last.screen).toBeNull();
    }
  }, 60_000);

  it('덮인 칸은 비우고, 창을 치우면 같은 key로 고쳐 낸다', async () => {
    const [special] = await load('tablet/tablet_island148_17_special.jpg');
    const want = truth['tablet_island148_17_special.jpg']!;
    // 스피드 상승량과 파워 시설을 덮는다
    const over: NormRect[] = [
      [0.08, 0.57, 0.12, 0.09],
      [0.7, 0.17, 0.2, 0.05],
    ];
    const events = specials(await run(still(special!, 8), (i) => (i < 4 ? over : [])));
    expect(events[0]!.gains).toEqual([null, ...gainsOf(want).slice(1)]);
    expect(events[0]).not.toHaveProperty('partners');
    expect(new Set(events.map((e) => e.key)).size).toBe(1);
    expect(events.at(-1)!.gains).toEqual(gainsOf(want));
    expect(events.at(-1)!.partners).toHaveLength(want.facilities.flat().length);
  }, 60_000);

  it('시설 칸의 얼굴과 건설 Pt를 한 줄이 피할 자리에 넣는다', async () => {
    const [special] = await load('tablet/tablet_island148_17_special.jpg');
    const events = await run(still(special!, 3));
    const { avoid, spots } = events.findLast((e) => e.type === 'training-spots')!;
    const inside = (x: number, y: number) =>
      avoid.some(([l, t, w, h]) => x >= l && x <= l + w && y >= t && y <= t + h);
    // 스피드·파워·별 칸의 얼굴, +88
    const at = [inside(0.2, 0.18), inside(0.8, 0.18), inside(0.8, 0.49), inside(0.26, 0.418)];
    expect(at).toEqual([true, true, true, true]);
    expect(spots.every(Boolean)).toBe(true);
  }, 60_000);

  it('다른 화면비로 옮겨도 읽는다. 시설 칸이 위에 붙는지 가운데에 붙는지 몰라 둘 다 본다', async () => {
    const want = truth['tablet_island148_17_special.jpg']!;
    for (const target of ['16:9', '20:9 노치·막대', '펼친 폴드 0.90'])
      for (const anchor of ['top', 'center'] as const) {
        const { image, safe } = await reframe(
          'tablet/tablet_island148_17_special.jpg',
          {
            pieces: [
              p('left', 'top', 0, 0, 0.29, 0.03),
              p('center', 'top', 0.055, 0.029, 0.945, 0.147),
              p('center', anchor, 0.055, 0.147, 0.945, 0.578),
              p('center', 'bottom', 0.055, 0.58, 0.945, 0.92),
              p('left', 'bottom', 0.02, 0.925, 0.185, 1),
              p('right', 'bottom', 0.315, 0.925, 1, 1),
            ],
          },
          TARGETS[target]!,
        );
        const got = specials(await run(still(image, 6), undefined, safe)).at(-1);
        expect(got, `${target} ${anchor}`).toMatchObject({ gains: gainsOf(want), buildPt: 88 });
        expect(got!.partners, `${target} ${anchor}`).toHaveLength(6);
      }
  }, 60_000);

  it('다른 화면과 다른 시나리오에서는 나오지 않는다(저장소의 모든 태블릿·폴드 캡처)', async () => {
    const names = ['tablet', 'fold'].flatMap((dir) =>
      fs
        .readdirSync(path.join(DIR, dir))
        .filter((f) => /\.(jpg|png)$/.test(f) && !(f in truth))
        .map((f) => `${dir}/${f}`),
    );
    expect(names.length).toBeGreaterThan(100);
    for (const name of names) {
      const [image] = await load(name);
      expect(specials(await run(still(image!, 3))), name).toEqual([]);
    }
  }, 300_000);
});
