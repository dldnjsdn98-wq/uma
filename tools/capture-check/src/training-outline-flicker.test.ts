/**
 * '전체 화면' 공유에서 우리 테두리(TRN-12)가 켜지고 꺼져도 스킬 줄이 그대로인지(D133). 태블릿 실기기 프레임에
 * 네이티브(OutlineShape·OutlineView)와 같은 모양으로 그린다: 줄 바깥의 선, 이름 칸 끝과 겹치는 '필수' 표.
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
import type { TrainingSkillRow } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const RED = [192, 52, 43];
/** 터치가 통과하는 창의 불투명도 */
const ALPHA = 0.8;

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(ROOT, `fixtures/capture/tablet/tablet_${name}.jpg`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** left = 지우고 남은 정도(1 = 지우지 못하고 그대로 찍힘) */
function outlined(img: RgbaImage, rows: readonly TrainingSkillRow[], left: number): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  const fill = (x0: number, y0: number, w: number, h: number, c: number[]) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, y0 + h); y++)
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(img.width, x0 + w); x++)
        for (let k = 0; k < 3; k++) {
          const o = (y * img.width + x) * 4 + k;
          data[o] = img.data[o]! * (1 - ALPHA * left) + c[k]! * ALPHA * left;
        }
  };
  for (const { rect } of rows) {
    const [x, y, w, h] = rect.map((v, i) => v * (i % 2 ? img.height : img.width)) as number[] as [
      number,
      number,
      number,
      number,
    ];
    const t = 2;
    fill(x - t, y - t, w + 2 * t, t, RED);
    fill(x - t, y + h, w + 2 * t, t, RED);
    fill(x - t, y, t, h, RED);
    fill(x + w, y, t, h, RED);
    // '필수' 표: 폭은 글자 크기에 맞춰 줄어든다
    fill(x + w * 0.62, y, 28, 13, RED);
    fill(x + w * 0.62 + 5, y + 3, 7, 7, [255, 255, 255]);
    fill(x + w * 0.62 + 15, y + 3, 7, 7, [255, 255, 255]);
  }
  return { ...img, data };
}

describe.skipIf(!hasKoreanFont)('테두리가 켜지고 꺼지는 스킬 화면', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  async function run(images: RgbaImage[]): Promise<RecognitionEvent[]> {
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    await createCapturePipeline({
      source: arraySource(
        images.map((i) => async () => i),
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
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return events;
  }
  const shown = (events: RecognitionEvent[]) =>
    events.flatMap((e) => (e.type === 'training-skill-rows' ? [e] : []));

  it.each([
    ['skill_top', 1],
    ['skill_top', 0.3],
    ['skill_bottom', 1],
    ['skill_bottom', 0.3],
  ])(
    '%s, 남은 정도 %f: 확정한 줄이 끝까지 그대로다',
    async (name, left) => {
      const off = await load(name);
      const settled = shown(await run([off, off, off])).at(-1)!;
      expect(settled.rows.length).toBeGreaterThan(1);
      expect(settled.rows.every((r) => r.sure)).toBe(true);
      // 가운데 한 줄에만 그린다: 테두리가 없는 줄도 그대로여야 한다
      const on = outlined(off, settled.rows.slice(1, 2), left);
      const all = shown(await run([off, off, off, on, on, off, on, off, off, on, on, on]));
      const from = all.findIndex((e) => e.rows.length && e.rows.every((r) => r.sure));
      for (const e of all.slice(from)) {
        expect(e.moving).toBe(false);
        expect(e.rows.map((r) => [r.key, r.name, r.sure])).toEqual(
          settled.rows.map((r) => [r.key, r.name, r.sure]),
        );
      }
    },
    120_000,
  );
});
