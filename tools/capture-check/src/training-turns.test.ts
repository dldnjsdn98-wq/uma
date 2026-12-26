/**
 * 태블릿 실기기 프레임(fixtures/capture/tablet, APK 120)을 육성 순서대로 넣어 턴이 하나씩 쌓이는지 본다(T15 D106·D108).
 * 잘못 읽었을 때의 규칙은 domain/training 테스트가 본다.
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
import {
  compactLog,
  entryFromRecognition,
  newRunEvidence,
  replay,
  type TrainingEntry,
} from '@uma/domain/training';
import type { RgbaPixels } from '@uma/schema/capture';
import { createFrameAnalyzer, type FeatureMatcher } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const noMatch: FeatureMatcher = {
  match: async () => ({ groups: [], scale: 1, keypoints: 0 }),
  dispose() {},
};
async function load(name: string): Promise<RgbaPixels> {
  const file = path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`);
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    width: info.width,
    height: info.height,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  };
}

describe.skipIf(!hasKoreanFont)('태블릿 데뷔 전 육성', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it('새 육성으로 바로 이어져도 앞 기록에 섞이지 않고, 값을 확인하면 새 육성으로 본다(D126)', async () => {
    const entries = async (...names: string[]) => {
      const frames: RgbaPixels[] = [];
      for (const n of names) {
        const f = await load(n);
        frames.push(f, f, f);
      }
      const events: RecognitionEvent[] = [];
      const registry = createRecognizerRegistry();
      registerTrainingRecognizers(registry);
      await createCapturePipeline({
        source: arraySource(frames, { intervalMs: 500 }),
        analyzer: localAnalyzer(
          createFrameAnalyzer({ matcher: noMatch, templates: async () => [] }),
        ),
        profiles: loadScreenProfiles(),
        registry,
        ocr,
        sampler: { fps: 100, skipSimilar: false },
        onEvent: (e) => events.push(e),
      }).run();
      return events.flatMap((e, i) => {
        const x = entryFromRecognition(e);
        return x?.body.kind === 'hud'
          ? [{ ...x.body, key: x.key, at: e.at, seq: i + 1 } as TrainingEntry & { kind: 'hud' }]
          : [];
      });
    };
    for (const names of [
      ['hud_left10', 'hud_left02', 'hud_left10'],
      ['hud_left06', 'hud_left05', 'hud_left10'],
      ['hud_left12_bubble', 'hud_left10'],
    ]) {
      const log = await entries(...names);
      const at = log.findLastIndex((e) => e.key !== log.at(-1)!.key) + 1;
      const old = replay(log.slice(0, at));
      const seen = log.slice(at).map((e) => newRunEvidence(old, e));
      expect(seen[0], names.join()).toBe('unsure');
      expect(seen.at(-1), names.join()).toBe('yes');
      expect(replay(log.slice(0, at + 1)).turns).toEqual(old.turns);
      expect(log.at(-1)).toMatchObject({ stats: [135, 141, 164, 83, 113], skillPt: 190 });
    }
  }, 300_000);

  it('턴마다 한 줄이 쌓인다', async () => {
    const events: RecognitionEvent[] = [];
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const frames: RgbaPixels[] = [];
    for (const n of ['hud_left10', 'hud_left09', 'hud_left06', 'hud_left05', 'hud_left02']) {
      const f = await load(n);
      frames.push(f, f, f);
    }
    await createCapturePipeline({
      source: arraySource(frames, { intervalMs: 500 }),
      analyzer: localAnalyzer(createFrameAnalyzer({ matcher: noMatch, templates: async () => [] })),
      profiles: loadScreenProfiles(),
      registry,
      ocr,
      sampler: { fps: 100, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    const log = compactLog(
      events.flatMap((e, i) => {
        const x = entryFromRecognition(e);
        return x ? [{ ...x.body, key: x.key, at: e.at, seq: i + 1 } as TrainingEntry] : [];
      }),
    );
    const { turns } = replay(log);
    // [턴, 스탯 5종, Pt] = 정답(truth.json)
    expect(turns.map((t) => [t.turn, ...t.stats, t.skillPt])).toEqual([
      [2, 135, 141, 164, 83, 113, 190],
      [3, 155, 141, 169, 83, 113, 201],
      [6, 189, 141, 188, 83, 113, 230],
      [7, 208, 141, 191, 83, 113, 239],
      [10, 241, 141, 195, 83, 113, 274],
    ]);
  }, 300_000);
});
