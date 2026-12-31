/** 태블릿 실기기 프레임(fixtures/capture/tablet, APK 120)의 육성 HUD·이벤트 읽기(T15 D114) */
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
import { hasChoices, parseMood } from '@uma/domain/training';
import type { RgbaPixels } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

async function load(name: string): Promise<RgbaPixels> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    width: info.width,
    height: info.height,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  };
}

describe.skipIf(!hasKoreanFont)('태블릿 육성 화면', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function run(frames: RgbaPixels[]): Promise<RecognitionEvent[]> {
    const events: RecognitionEvent[] = [];
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    await createCapturePipeline({
      source: arraySource(frames, { intervalMs: 500 }),
      analyzer: localAnalyzer(
        createFrameAnalyzer({
          matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
          templates: async () => [],
        }),
      ),
      profiles: loadScreenProfiles(),
      registry,
      ocr,
      sampler: { fps: 100, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return events;
  }
  const energies = (events: RecognitionEvent[]) =>
    events.flatMap((e) => (e.type === 'training-hud' ? [e.energy] : []));

  it('훈련을 고른 화면에서는 미리보기 체력(80)이 아니라 지금 체력(100)', async () => {
    const menu = await load('training_menu');
    expect(new Set(energies(await run([menu, menu])))).toEqual(new Set([100]));
    const main = await load('hud_left04');
    expect(new Set(energies(await run([main, main, menu, menu])))).toEqual(new Set([100]));
  }, 300_000);

  it('메인의 체력은 그대로 읽는다(미리보기로 잘못 보지 않는다)', async () => {
    // 정답은 비율(80/104, 64/104, 62/104). 글자를 못 읽으면 막대로 재어 2쯤 어긋난다
    for (const [name, want] of [
      ['hud_left10', 77],
      ['hud_left06', 62],
      ['hud_left02', 60],
    ] as const) {
      const [got] = energies(await run([await load(name)]));
      expect(Math.abs(got! - want), name).toBeLessThanOrEqual(2);
    }
  }, 300_000);

  it('데뷔 뒤의 의욕(최상). 한 글자를 잘못 읽어도 맞춘다', async () => {
    const e = (await run([await load('hud_left12_bubble')])).find((x) => x.type === 'training-hud');
    expect(e?.type === 'training-hud' && parseMood(e.moodText)).toBe('best');
  }, 300_000);

  it('대화가 먼저 나와 선택지가 늦게 떠도 읽는다', async () => {
    const full = await load('event_support_sr');
    // 단추 두 개를 배경색으로 지운 앞 장면
    const before = { ...full, data: full.data.slice() };
    for (let y = 560; y < 800; y++)
      for (let x = 0; x < full.width; x++)
        before.data.set([60, 40, 40, 255], (y * full.width + x) * 4);
    const events = await run([before, before, before, before, before, full, full, full]);
    const read = events.flatMap((e) => (e.type === 'training-event' ? [e] : []));
    expect(hasChoices(read.at(-2)?.choices ?? [])).toBe(false);
    expect(read.at(-1)!.choices).toEqual(['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?']);
  }, 300_000);
});
