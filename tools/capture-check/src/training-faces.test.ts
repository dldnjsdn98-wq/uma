/**
 * 훈련 메뉴의 얼굴 서명(T29 D1)을 실기기 프레임으로 지킨다: 같은 인물은 '같음', 다른 인물은 절대 '같음'이 아니어야 한다.
 * 이름은 그림을 보고 적었다. 유형 표시가 있는 얼굴(덱의 서포트)만 차례로 적고, 표시가 없는 얼굴은 뺐다.
 */
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { faceDistance, sameFace } from '@uma/core';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import sharp from 'sharp';
import { deviceFrames, type Phase } from './device-frames.ts';
import { ROOT } from './harness.ts';

type Menu = Extract<RecognitionEvent, { type: 'training-menu' }>;

const GROUP = '전설을 구현한 자';
const [SHIP, ALMOND, CHEVAL] = ['골드 쉽', '아몬드 아이', '슈발 그랑'];
const [CAFE, TAISHIN, TAMAMO] = ['맨하탄 카페', '나리타 타이신', '타마모 크로스'];
const WHO: Record<string, string[]> = {
  menu130_01: [GROUP, SHIP, CHEVAL],
  menu130_05: [ALMOND],
  menu130_08: [ALMOND, TAISHIN],
  menu130_09: [SHIP, CHEVAL, CAFE],
  menu130_10: [SHIP, TAISHIN],
  menu130_14: [GROUP, CHEVAL, CAFE],
  menu130_16: [SHIP, CAFE],
  menu130_18: [ALMOND, SHIP],
  menu130_23: [GROUP, SHIP],
  menu130_25: [GROUP, SHIP, ALMOND, CHEVAL, TAISHIN],
  menu132_28_power: [GROUP, SHIP],
  menu132_29_power: [SHIP, TAISHIN, CAFE],
  menu132_30_power: [ALMOND, CHEVAL, TAISHIN],
  menu132_35_speed: [GROUP, CHEVAL, CAFE],
  menu132_37_camp: [GROUP, CHEVAL],
  menu132_50_speed: [CAFE, TAISHIN, ALMOND],
  menu143_37_power: [GROUP, ALMOND],
  menu143_38_guts: [CAFE, TAISHIN],
  menu143_38_speed: [CHEVAL, SHIP],
  menu143_39_speed: [ALMOND, CHEVAL],
  menu143_39_stamina: [GROUP, CAFE],
  menu148_13_speed: [TAMAMO, ALMOND],
  menu148_17_guts: ['메지로 아르당', TAMAMO],
  train_a_guts: ['파인 모션'],
  train_a_wit: ['사토노 다이아몬드', '카와카미 프린세스'],
  train_b_guts: ['터커 브라인', '스틸 인 러브'],
  train_b_power: ['야에노 무테키'],
  train_b_speed: ['파인 모션'],
  train_b_stamina: ['카와카미 프린세스'],
};
const tablet = (name: string) => path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`);
/** 원본 크기의 캡처: 줄일 때 1px 미만으로 밀린 것도 본다 */
const PHASES: Phase[] = [
  [0, 0],
  [0.5, 0.5],
];
const isOriginal = (name: string) => /menu14[38]/.test(name);

async function fold(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture/fold', name))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

async function run(
  images: RgbaImage[],
  o: { area?: NormRect; occlusions?: NormRect[] } = {},
): Promise<{ menus: Menu[]; lines: string[] }> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const menus: Menu[] = [];
  const lines: string[] = [];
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
    ...(o.area && { areaCandidates: () => [o.area!] }),
    occlusions: () => o.occlusions ?? [],
    sampler: { fps: 3, skipSimilar: false },
    debug: () => (line) => void lines.push(line),
    onEvent: (e) => {
      if (e.type === 'training-menu') menus.push(e);
    },
  }).run();
  return { menus, lines };
}
/** 유형 표시가 있는 얼굴의 서명 */
const signs = (menus: Menu[]) =>
  (menus.at(-1)?.partners ?? []).filter((p) => p.type !== 'none').map((p) => p.face);

describe('훈련 메뉴의 얼굴 서명(T29)', () => {
  const seen: { who: string; from: string; face: string }[] = [];
  beforeAll(async () => {
    for (const [name, who] of Object.entries(WHO)) {
      const frames = await deviceFrames(tablet(name), isOriginal(name) ? PHASES : [[0, 0]]);
      for (const image of frames) {
        const faces = signs((await run([image, image, image])).menus);
        expect(faces, name).toHaveLength(who.length);
        faces.forEach((face, i) => {
          expect(face, `${name} ${i}`).toBeTruthy();
          seen.push({ who: who[i]!, from: name, face: face! });
        });
      }
    }
  }, 120_000);

  it('같은 인물은 모두 같음, 다른 인물은 하나도 같음이 아니다', () => {
    const same: number[] = [];
    const other: number[] = [];
    for (const a of seen)
      for (const b of seen) {
        if (a.from >= b.from) continue;
        const d = faceDistance(a.face, b.face)!;
        const what = `${a.from} ${a.who} / ${b.from} ${b.who} ${d.toFixed(1)}`;
        (a.who === b.who ? same : other).push(d);
        if (a.who === b.who) expect(sameFace(a.face, b.face), what).toBe(true);
        else expect(sameFace(a.face, b.face), what).not.toBe(true);
      }
    expect(same.length).toBeGreaterThan(100);
    expect(Math.max(...same)).toBeLessThan(15.5);
    expect(Math.min(...other)).toBeGreaterThan(24);
  });

  it('다른 기기(접은 폴드)의 같은 인물도 알아본다', async () => {
    const known = (face: string) =>
      [...new Set(seen.filter((s) => sameFace(s.face, face)).map((s) => s.who))].join();
    const tall = await fold('fold_training_22.jpg');
    const area: NormRect = [0, 101 / 2520, 1, 1 - 101 / 2520];
    const faces = signs((await run([tall, tall, tall], { area })).menus);
    expect(faces.map((f) => known(f!))).toEqual(['스틸 인 러브', '사토노 다이아몬드']);
  });

  it('프레임마다 서명이 조금씩 달라도 다시 내지 않고, 로그에는 적지 않는다', async () => {
    const frames = await deviceFrames(tablet('menu143_39_speed'), [
      [0, 0],
      [0.25, 0.25],
      [0.5, 0.5],
      [0.75, 0.75],
      [0, 0.5],
      [0.5, 0],
    ]);
    const { menus, lines } = await run([...frames, ...frames]);
    expect(new Set(menus.flatMap((m) => m.partners?.[0]?.face ?? [])).size).toBe(1);
    const face = menus.at(-1)!.partners![0]!.face!;
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(face.slice(0, 20));
  });

  it('덱의 서포트가 아닌 얼굴에는 서명이 없다', async () => {
    const [image] = await deviceFrames(tablet('menu130_19'), [[0, 0]]);
    const { menus } = await run([image!, image!, image!]);
    expect(menus.at(-1)!.partners).toHaveLength(1);
    expect(menus.at(-1)!.partners![0]).not.toHaveProperty('face');
  });
});
