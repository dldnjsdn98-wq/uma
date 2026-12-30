/**
 * APK 153 태블릿 점검(D400): 이름 끝의 ○를 다른 글자로 읽어도 '시계(우) 방향○'이 '시계(우) 방향 각성'이 되지 않는다.
 * 정답은 truth-153.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { buildFactorCatalog } from '@uma/domain/factors';
import type { OcrEngine } from '@uma/vision';
import { deviceFrames } from './device-frames.ts';
import { finalFactors, hasKoreanFont, nodeOcr, ROOT, runFrames } from './harness.ts';

const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const factorNames = buildFactorCatalog({
  skills: json('packages/data/generated/skills/index.json').items,
  details: json('packages/data/generated/factor-details.json').items,
  catalog: json('packages/data/generated/factor-catalog.json'),
})
  .names()
  // 실시간 인식의 사전처럼 ○만 둔다(live-dictionaries)
  .filter((n) => !/[◎×]$/.test(n));
const FILE = 'tablet_factor153_mid.jpg';
const truth = json('fixtures/capture/tablet/truth-153.json').factors[FILE].own as {
  name: string;
  stars: number;
}[];

describe.skipIf(!hasKoreanFont)('APK 153 이름 끝의 ○(D400)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  /** 이름 끝의 ○를 mark로 읽는 엔진 */
  const blurry = (mark: string): OcrEngine => ({
    ...ocr,
    async recognize(img, options) {
      const r = await ocr.recognize(img, options);
      return { ...r, text: r.text.replace(/(방향|근간거리|달인)\s*\S?\s*$/, `$1${mark}`) };
    },
  });

  it.each(['이', '6', ''])(
    "○를 '%s'로 읽어도 이름이 맞다",
    async (mark) => {
      const [image] = await deviceFrames(path.join(ROOT, 'fixtures/capture/tablet', FILE), [
        [0, 0],
      ]);
      const { events } = await runFrames([async () => image!], {
        ocr: blurry(mark),
        factorNames,
        profiles: loadScreenProfiles(),
      });
      const got = finalFactors(events).map((f) => `${f.name} ${f.stars}`);
      for (const f of truth.filter((t) => t.name.endsWith('○')))
        expect(got).toContain(`${f.name} ${f.stars}`);
    },
    60_000,
  );
});
