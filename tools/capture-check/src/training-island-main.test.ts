/**
 * 육성 메인의 무인도 건설 Pt(D385): '앞으로 n pt'와 [레이스] 단추의 '+n'. 글자 인식 엔진은 쓰지 않는다. 정답은 캡처를 보고
 * 적었다. 못 읽으면 비워야 하고, 다른 숫자를 내면 안 된다.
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
import type { IslandMain, NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { deviceFrames, type Phase } from './device-frames.ts';
import { ROOT } from './harness.ts';
import { TARGETS } from './reframe-read.ts';
import { reframe, TABLET, type Image } from './reframe.ts';

const file = (name: string) => path.join(ROOT, `fixtures/capture/${name}.jpg`);
const PHASES: Phase[] = [
  [0, 0],
  [0.25, 0.25],
  [0.5, 0.5],
  [0.75, 0.75],
];
/** 기기 프레임 그대로 저장한 캡처(720×1148)와, 원본(1904×3040)을 기기처럼 줄인 것 */
async function load(name: string): Promise<Image[]> {
  const { data, info } = await sharp(file(name))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width > 1080) return deviceFrames(file(name), PHASES);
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
const huds = (events: readonly RecognitionEvent[]) =>
  events.filter((e) => e.type === 'training-hud');
const still = (image: Image) => [image, image, image];

const plan = (goal: IslandMain['goal'], left: number, raceGain: number | null = null) => ({
  left,
  goal,
  done: false,
  raceGain,
});
const done = { left: null, goal: null, done: true, raceGain: 60 };
const TRUTH: Record<string, IslandMain> = {
  unfold_training_16: plan('ticket', 116),
  hud_left02: plan('plan', 52),
  hud_left04: plan('ticket', 38, 21),
  hud_left05: plan('plan', 178),
  hud_left06: plan('ticket', 50),
  hud_left09: plan('ticket', 200),
  hud_left12_bubble: plan('ticket', 200),
  hud_race: done,
  main143_fans: plan('ticket', 100),
  main152_race_gain: plan('plan', 82, 21),
  main143_raceday: done,
};

describe('육성 메인의 건설 Pt(D385)', () => {
  it.each(Object.entries(TRUTH))(
    '%s',
    async (name, want) => {
      const at = name.startsWith('unfold') ? `fold/${name}` : `tablet/tablet_${name}`;
      for (const image of await load(at))
        expect(huds(await run(still(image))).at(-1)!.islandMain).toEqual(want);
    },
    60_000,
  );

  it('계획 표가 없는 화면, 훈련 메뉴, 다른 시나리오에서는 칸이 없다', async () => {
    for (const name of [
      'tablet/tablet_hud_left10',
      'tablet/tablet_menu148_17_guts',
      'tablet/tablet_menu143_38_power',
      'fold/fold_training_16',
      'fold/unfold_training_06',
    ])
      for (const image of await load(name))
        for (const e of huds(await run(still(image))))
          expect(e, name).not.toHaveProperty('islandMain');
  }, 60_000);

  it('다른 화면비에서도 같은 값이거나 비운다', async () => {
    for (const target of ['16:9', '20:9 노치·막대', '21:9', '펼친 폴드 0.90'])
      for (const name of ['hud_left04', 'main143_raceday', 'hud_left05', 'hud_left09']) {
        const from = `tablet/tablet_${name}.jpg`;
        const { image, safe } = await reframe(from, TABLET.main, TARGETS[target]!);
        const got = huds(await run(still(image), undefined, safe)).at(-1)!.islandMain;
        const want = TRUTH[name]!;
        // 16:9로 옮긴 그림은 아래쪽 조각이 '앞으로' 줄의 숫자를 반쯤 덮는다: 잘린 숫자를 내지 않아야 한다
        expect(got, `${target} ${name}`).toEqual(
          target === '16:9' ? { ...want, left: null } : want,
        );
      }
  }, 60_000);

  it('가려지면 이번 턴에 읽은 값을 두고, 처음부터 가려졌으면 칸이 없다', async () => {
    const [image] = await load('tablet/tablet_hud_left04');
    const left: NormRect = [0, 0.4, 0.2, 0.2];
    const race: NormRect = [0.68, 0.84, 0.12, 0.06];
    const late = await run([...still(image!), ...still(image!)], (i) =>
      i < 3 ? [] : [left, race],
    );
    expect(huds(late).at(-1)!.islandMain).toEqual(TRUTH.hud_left04);
    expect(huds(await run(still(image!), () => [left])).at(-1)).not.toHaveProperty('islandMain');
    expect(huds(await run(still(image!), () => [race])).at(-1)!.islandMain).toEqual(
      plan('ticket', 38),
    );
  }, 60_000);

  it('단추와 그 이름의 자리를 되도록 피할 자리로 낸다. 배치를 모르거나 메인이 아니면 없다(D393)', async () => {
    const softOf = async (name: string, over: NormRect[][] = []) => {
      const [image] = await load(name);
      // 접은 폴드는 위의 101px이 상태 표시줄이다
      const safe: NormRect[] = name.startsWith('fold/fold')
        ? [[0, 101 / 2520, 1, 2419 / 2520]]
        : [];
      const images = [...still(image!), ...still(image!)];
      const events = await run(images, (i) => over[i] ?? [], safe);
      return events.findLast((e) => e.type === 'training-spots')?.soft;
    };
    const normal = await softOf('tablet/tablet_hud_left09');
    expect(normal).toHaveLength(14);
    // 휴식, 레이스의 이름과, 휴식의 그림
    const inside = (rects: NormRect[], x: number, y: number) =>
      rects.some(([l, t, w, h]) => x > l && x < l + w && y > t && y < t + h);
    const times = (x: number, y: number) => normal!.filter((r) => inside([r], x, y)).length;
    expect([times(0.2, 0.795), times(0.81, 0.905), times(0.2, 0.755)]).toEqual([2, 2, 1]);
    for (const name of ['main152_race_gain', 'main143_fans', 'hud_left10', 'hud_left12_bubble'])
      expect(await softOf(`tablet/tablet_${name}`), name).toEqual(normal);
    for (const name of ['fold_training_21', 'unfold_training_16'])
      expect(await softOf(`fold/${name}`), name).toHaveLength(14);
    // 레이스만 할 수 있는 날은 단추가 셋이다
    expect(await softOf('tablet/tablet_hud_race')).toHaveLength(6);
    expect(await softOf('tablet/tablet_main143_raceday')).toHaveLength(6);
    for (const name of ['menu148_17_guts', 'menu143_38_power', 'island148_17_special'])
      expect(await softOf(`tablet/tablet_${name}`), name).toBeUndefined();
    // 한 줄이 색을 보는 자리를 덮어도 자리를 잊지 않는다: 잊으면 한 줄이 두 자리를 오간다
    const line: NormRect = [0.05, 0.75, 0.2, 0.08];
    const none: NormRect[] = [];
    expect(
      await softOf('tablet/tablet_hud_left09', [none, none, none, [line], [line], [line]]),
    ).toEqual(normal);
  }, 60_000);

  it('읽는 자리를 한 줄이 피할 자리에 넣는다(T26)', async () => {
    const [image] = await load('tablet/tablet_hud_left04');
    const { avoid } = (await run(still(image!))).findLast((e) => e.type === 'training-spots')!;
    const inside = (x: number, y: number) =>
      avoid.some(([l, t, w, h]) => x >= l && x <= l + w && y >= t && y <= t + h);
    expect([inside(0.12, 0.56), inside(0.735, 0.868)]).toEqual([true, true]);
  }, 60_000);
});
