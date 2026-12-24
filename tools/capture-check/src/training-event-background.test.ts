/**
 * 제목은 그대로인데 뒤의 장면만 바뀌는 이벤트(T03 D178). 제목 칸의 오른쪽 끝은 띠 밖이라 장면이 바뀌면 그림이 달라져,
 * 한 이벤트가 여러 개로 세어졌다. 태블릿 실기기 프레임의 띠 밖을 바꿔 가며 읽는다.
 */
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
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

type Color = readonly [number, number, number];
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
function painted(img: RgbaImage, box: Box, color: Color): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++) data.set(color, (y * img.width + x) * 4);
  return { ...img, data };
}
/** 제목 띠 오른쪽 밖의 장면(720×1148 좌표) */
const BEHIND: Box = { x: 512, y: 190, width: 208, height: 80 };
/** 선택지 단추가 뜨는 자리와 대화창 */
const CHOICES: Box = { x: 0, y: 580, width: 720, height: 220 };
const DIALOG: Box = { x: 60, y: 850, width: 600, height: 150 };
/** 밝기와 색이 서로 많이 다른 장면들 */
const SCENES: Color[] = [
  [20, 20, 30],
  [240, 235, 225],
  [120, 200, 250],
  [90, 40, 20],
  [250, 200, 60],
  [40, 120, 60],
];
const scenes = (img: RgbaImage) => SCENES.map((c) => painted(img, BEHIND, c));

const hangul = (s: string | null) => (s ?? '').replace(/[^가-힣]/g, '');

describe.skipIf(!hasKoreanFont)('배경만 바뀌는 이벤트(D178)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function run(images: RgbaImage[], intervalMs = 400): Promise<RecognitionEvent[]> {
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    await createCapturePipeline({
      source: arraySource(
        images.map((image) => async () => image),
        { intervalMs },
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
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return events;
  }
  /** key마다 마지막으로 낸 이벤트 */
  const eventsOf = (all: RecognitionEvent[]) => [
    ...new Map(
      all.flatMap((e) => (e.type === 'training-event' ? [[e.key, e] as const] : [])),
    ).values(),
  ];

  it.each([
    ['event_scenario', '제차건설계획을앞두고'],
    ['event_support_r', '꽃집에서의페이지'],
    ['event_support_sr', '프린세스도주'],
  ])(
    '%s: 장면이 프레임마다 바뀌어도 하나다',
    async (name, title) => {
      const got = eventsOf(await run([...scenes(await load(name)), ...scenes(await load(name))]));
      expect(got.map((e) => hangul(e.title))).toEqual([title]);
    },
    60_000,
  );

  it.each([
    ['다 읽은 뒤, 같은 색 띠', 'event_support_sr', 3, '프린세스도주'],
    ['한 번만 읽었을 때, 다른 색 띠', 'event_scenario', 1, '제차건설계획을앞두고'],
  ] as const)(
    '장면과 함께 제목이 바뀌면 둘이다: %s',
    async (_, first, frames, title) => {
      const a = scenes(await load(first)).slice(0, frames);
      const got = eventsOf(await run([...a, ...scenes(await load('event_support_r'))]));
      expect(got.map((e) => hangul(e.title))).toEqual([title, '꽃집에서의페이지']);
    },
    60_000,
  );

  it('장면이 여러 번 바뀐 뒤에 나온 선택지도 읽는다', async () => {
    const shown = await load('event_support_r');
    const talking = scenes(painted(shown, CHOICES, [70, 70, 80]));
    const got = eventsOf(await run([...talking, shown, shown, shown]));
    expect(got).toHaveLength(1);
    expect(got[0]!.choices.map(hangul)).toEqual(['물주는거도와줄까', '꽃진열하고올까']);
  }, 60_000);

  it('대화창이 여러 번 바뀐 뒤에 나온 힌트 문구도 읽는다', async () => {
    const result = await load('hint_01');
    // 대화가 넘어갈 때마다 글자 줄의 자리가 다르다
    const talking = Array.from({ length: 9 }, (_, i) =>
      painted(
        painted(result, DIALOG, [250, 250, 250]),
        { x: 100 + (i % 3) * 120, y: 870 + (i % 4) * 28, width: 150, height: 22 },
        [120, 70, 40],
      ),
    );
    const all = await run([...talking, result, result, result, result]);
    expect(eventsOf(all)).toHaveLength(1);
    const hints = all.flatMap((e) => (e.type === 'training-hint' ? [hangul(e.text)] : []));
    expect(hints).toHaveLength(1);
    expect(hints[0]).toContain('힌트');
  }, 60_000);
});
