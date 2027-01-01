/**
 * 훈련 메뉴의 아키카와 이사장(B10a)을 실기기 프레임으로 지킨다: 이사장은 우정 게이지와 함께 알아보고, 기자·터커·덱의 서포트는
 * 절대 이사장이 아니어야 한다. 이름은 그림을 보고 적었다
 */
import fs from 'node:fs';
import path from 'node:path';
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
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { deviceFrames, type Phase } from './device-frames.ts';
import { ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
/** 이사장이 있는 캡처와 우정 게이지(눈으로 잰 값). 얼굴은 모두 맨 위다 */
const DIRECTOR: Record<string, number> = {
  'tablet_menu130_18.jpg': 18,
  'tablet_menu132_35_guts.jpg': 40,
  'tablet_menu153_20_wit.jpg': 45,
  'tablet_train_e_stamina.jpg': 0,
};
/** 덱에 없는 다른 인물: 터커 브라인 셋, 기자 셋 */
const OTHERS = [
  'tablet_menu130_10.jpg',
  'tablet_menu130_19.jpg',
  'tablet_menu130_26.jpg',
  'tablet_menu132_28_guts.jpg',
  'tablet_menu132_35_power.jpg',
  'tablet_menu132_50_power.jpg',
];
const PHASES: Phase[] = [
  [0, 0],
  [0.25, 0.25],
  [0.5, 0.5],
  [0.75, 0.25],
];

/** 프레임열에서 나온 얼굴 전부(훈련 메뉴와 섬 특훈). 이어진 두 프레임이면 값이 나온다 */
async function partnersOf(
  images: RgbaImage[],
  occlusions: NormRect[] = [],
): Promise<TrainingPartner[][]> {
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
    occlusions: () => occlusions,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events.flatMap((e) =>
    (e.type === 'training-menu' || e.type === 'training-special') && e.partners ? [e.partners] : [],
  );
}
const frames = (name: string, phases: readonly Phase[]) =>
  deviceFrames(path.join(DIR, name), phases);

/** 얼굴 자리(폭 720)의 유형 표시를 회색으로 지운 그림: 표시를 놓친 덱의 서포트처럼 보인다 */
function withoutBadges(img: RgbaImage): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  const unit = Math.min(img.width, (img.height * 9) / 16);
  for (let k = 0; k < 5; k++) {
    const x = Math.round(img.width - (0.1075 + 0.0447) * unit);
    const y = Math.round((0.333 + k * 0.1595 - 0.0418) * unit);
    const r = Math.round(0.02 * unit);
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        data.set([150, 150, 150], ((y + dy) * img.width + x + dx) * 4);
  }
  return { ...img, data };
}

describe('훈련 메뉴의 아키카와 이사장(B10a)', () => {
  it.each(Object.entries(DIRECTOR))(
    '%s: 이사장과 우정 게이지 %i',
    async (name, bond) => {
      for (const image of await frames(name, PHASES)) {
        const [director, ...rest] = (await partnersOf([image, image])).at(-1)!;
        expect(director).toMatchObject({ type: 'none', npc: 'director' });
        expect(Math.abs(director!.bond! - bond)).toBeLessThanOrEqual(6);
        // 덱의 서포트에만 서명을 낸다
        expect(director).not.toHaveProperty('face');
        for (const p of rest) expect(p).not.toHaveProperty('npc');
      }
    },
    30_000,
  );

  it('기자와 터커 브라인은 덱에 없는 얼굴이지만 이사장이 아니다', async () => {
    for (const name of OTHERS)
      for (const image of await frames(name, PHASES)) {
        const last = (await partnersOf([image, image])).at(-1)!;
        expect(last[0]!.type, name).toBe('none');
        for (const p of last) expect(p, name).not.toHaveProperty('npc');
      }
  }, 60_000);

  it('저장소의 다른 태블릿 캡처에는 이사장이 하나도 없다', async () => {
    const names = fs
      .readdirSync(DIR)
      .filter((f) => /\.(jpg|png)$/.test(f) && !(f in DIRECTOR) && !OTHERS.includes(f));
    let faces = 0;
    for (const name of names)
      for (const image of await frames(name, [PHASES[0]!, PHASES[2]!]))
        for (const list of await partnersOf([image, image])) {
          faces += list.length;
          for (const p of list) expect(p, name).not.toHaveProperty('npc');
        }
    expect(faces).toBeGreaterThan(150);
  }, 240_000);

  it('유형 표시를 놓친 덱의 서포트도 이사장으로 보지 않는다', async () => {
    let faces = 0;
    for (const name of fs.readdirSync(DIR).filter((f) => /_(menu1|train_)/.test(f))) {
      if (name in DIRECTOR) continue;
      const [image] = await frames(name, [PHASES[0]!]);
      const bare = withoutBadges(image!);
      for (const p of (await partnersOf([bare, bare])).at(-1) ?? []) {
        if (p.type === 'none') faces++;
        expect(p, name).not.toHaveProperty('npc');
      }
    }
    expect(faces).toBeGreaterThan(60);
  }, 120_000);

  it('버블이 얼굴을 덮으면 내지 않고, 오른쪽 끝만 걸치면 나머지로 알아본다', async () => {
    const [image] = await frames('tablet_menu153_20_wit.jpg', [PHASES[0]!]);
    const look = (cover: NormRect) => partnersOf([image!, image!, image!], [cover]);
    expect(await look([0.82, 0.16, 0.16, 0.06])).toEqual([]);
    const [director] = (await look([0.935, 0.14, 0.065, 0.07])).at(-1)!;
    expect(director).toMatchObject({ npc: 'director', hint: null });
    expect(Math.abs(director!.bond! - 45)).toBeLessThanOrEqual(6);
  });

  it('한 프레임만 이사장처럼 보이면 아직 이사장이라고 하지 않는다', async () => {
    // 같은 자리의 덱에 없는 얼굴이 바뀌는 중: 이어진 두 프레임이 같아야 한다
    const [a] = await frames('tablet_menu130_19.jpg', [PHASES[0]!]);
    const [b] = await frames('tablet_train_e_stamina.jpg', [PHASES[0]!]);
    const face = { x0: 590, y0: 180, x1: 715, y1: 275 };
    const mixed = new Uint8ClampedArray(a!.data);
    for (let y = face.y0; y < face.y1; y++)
      mixed.set(
        b!.data.subarray((y * 720 + face.x0) * 4, (y * 720 + face.x1) * 4),
        (y * 720 + face.x0) * 4,
      );
    const swapped = { ...a!, data: mixed };
    for (const list of await partnersOf([a!, swapped, a!, a!]))
      for (const p of list) expect(p).not.toHaveProperty('npc');
    expect((await partnersOf([a!, swapped, swapped, swapped])).at(-1)![0]!.npc).toBe('director');
  });
});
