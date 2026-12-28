/**
 * 스킬 습득 화면의 줄 자리(목표 스킬 테두리를 그리는 자리, TRN-12)가 화면비를 따라가는지(T24). 태블릿 캡처를 옮긴 그림이고
 * 실제 화면이 아니다. 안드로이드는 이 자리를 화면 px로 되돌려(CaptureView) 줄 바깥에 선을 긋는다.
 * 아홉 화면비를 모두 재면 어긋남이 그림 폭의 0.4% 안이다. 시간을 줄이려고 여기서는 넷만 본다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  editDistance,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { createFrameAnalyzer } from '@uma/vision';
import type { NormRect } from '@uma/schema/capture';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';
import { TARGETS } from './reframe-read.ts';
import { p, reframe, TABLET, type Image } from './reframe.ts';

type Rows = Extract<RecognitionEvent, { type: 'training-skill-rows' }>;

describe.skipIf(!hasKoreanFont)('옮긴 스킬 화면의 줄 자리', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function rowsOf(image: Image, safe: readonly NormRect[] = []) {
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const seen: Rows[] = [];
    await createCapturePipeline({
      source: arraySource(
        Array.from({ length: 4 }, () => async () => image),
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
      areaCandidates: () => safe,
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => e.type === 'training-skill-rows' && seen.push(e),
    }).run();
    return seen.at(-1)?.rows.filter((r) => r.sure) ?? [];
  }

  it.each([
    ['skill_top', TABLET.skills],
    ['skills_brief_top', TABLET.shortSkills],
  ])(
    '%s',
    async (name, screen) => {
      const file = `tablet/tablet_${name}.jpg`;
      const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture', file))
        .resize({ width: 720 })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const all = await rowsOf({ ...info, data: new Uint8ClampedArray(data) });
      // 원본에서 목록 끝에 걸려 잘린 줄은 긴 화면에서 다 보인다: 견주지 않는다
      const want = all.filter((r) => r.rect[3] > all[0]!.rect[3] * 0.98);
      expect(want.length).toBeGreaterThanOrEqual(2);
      for (const target of ['16:9', '20:9 노치·막대', '21:9', '펼친 폴드 0.90']) {
        const { image, safe, place } = await reframe(file, screen, TARGETS[target]!);
        const got = await rowsOf(image, safe);
        // 목록은 위에 붙어 늘어난다: 원본에 보인 줄은 위에서 같은 거리에 있다
        want.forEach(({ rect: [x, y, w, h], name }) => {
          // 글자는 같은 줄도 한두 자 다르게 읽힌다
          const row = got.find((r) => editDistance(r.name ?? '', name!) <= 2);
          const r = row?.rect;
          expect(r, `${target} ${name}`).toBeDefined();
          const at = place(p('center', 'top', x, y, x + w, y + h));
          const off = [
            r![0] * image.width - at.x,
            r![1] * image.height - at.y,
            (r![0] + r![2]) * image.width - at.x - at.width,
            (r![1] + r![3]) * image.height - at.y - at.height,
          ].map((v) => v / image.width);
          expect(Math.max(...off.map(Math.abs)), `${target} ${name}`).toBeLessThan(0.008);
        });
      }
    },
    120_000,
  );
});
