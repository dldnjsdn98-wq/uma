/**
 * 이벤트 화면의 체력과 의욕(T15 요청)을 태블릿 실기기 캡처로 지킨다. 제목·선택지를 다 낸 뒤에 붙여야 하고, 가려졌으면
 * 없어야 한다. 정답은 캡처를 보고 적었다(체력은 최대치 대비 %).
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
import { parseMood } from '@uma/domain/training';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

/** 파일 → [현재, 최대, 의욕] */
const TRUTH: Record<string, [number, number, string]> = {
  event_legend_dinner: [30, 104, '보통'],
  event_hint_hanshin: [30, 100, '보통'],
  event_scenario: [60, 104, '양호'],
  event_support_r: [78, 108, '최상'],
  event_support_sr: [104, 104, '최상'],
  hint_01: [84, 104, '양호'],
  hint_02: [84, 104, '최상'],
  panel_event_open: [88, 108, '최상'],
};

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
const times = (n: number, image: RgbaImage) => Array.from({ length: n }, () => image);

describe.skipIf(!hasKoreanFont)('이벤트 화면의 체력과 의욕', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function run(images: RgbaImage[], windowsAt: (frame: number) => NormRect[] = () => []) {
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
      occlusions: () => windowsAt(index),
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return events.flatMap((e) => (e.type === 'training-event' ? [e] : []));
  }

  it.each(Object.keys(TRUTH))(
    '%s',
    async (name) => {
      const [now, max, mood] = TRUTH[name]!;
      const events = await run(times(8, await load(name)));
      const last = events.at(-1)!;
      expect(last.energy).toBe(Math.round((now / max) * 100));
      expect(parseMood(last.moodText)).toBe(parseMood(mood));
      // 제목·선택지·표는 그 전에 다 나왔고, 같은 key다
      const plain = events.filter((e) => e.energy === undefined && e.moodText === undefined);
      const { energy: _e, moodText: _m, at: _a, ...rest } = last;
      expect({ ...plain.at(-1)!, at: 0 }).toEqual({ ...rest, at: 0 });
      expect(events.slice(0, plain.length)).toEqual(plain);
      // 이미 정해졌으면 더 내지 않는다
      expect(events.length - plain.length).toBeLessThanOrEqual(2);
    },
    60_000,
  );

  it('덮인 칸은 없고, 치우면 읽는다', async () => {
    const image = await load('event_support_r');
    const onHp: NormRect[] = [[0.3, 0.1, 0.42, 0.05]];
    const hidden = (await run(times(8, image), () => onHp)).at(-1)!;
    expect(hidden).not.toHaveProperty('energy');
    expect(parseMood(hidden.moodText)).toBe(parseMood('최상'));
    const later = (await run(times(10, image), (k) => (k < 6 ? onHp : []))).at(-1)!;
    expect(later.energy).toBe(72);
  }, 60_000);

  it('다음 이벤트로 넘어가면 새로 읽는다', async () => {
    const events = await run([
      ...times(7, await load('event_support_sr')),
      ...times(10, await load('event_support_r')),
    ]);
    const byKey = new Map(events.map((e) => [e.key, e]));
    expect([...byKey.values()].map((e) => e.energy)).toEqual([100, 72]);
  }, 60_000);
});
