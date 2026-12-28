/**
 * APK 148 태블릿 점검(D369b): 계승 탭에서 색 바탕(청·적·녹)의 흰 이름. 기기 해상도에서는 획이 1~2px이라 흰색에 이르지 못해,
 * 글자 인식에 빈 그림이 넘어갔다. 정답은 truth-148.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { buildFactorCatalog } from '@uma/domain/factors';
import { deviceFrames, type Phase } from './device-frames.ts';
import { finalFactors, hasKoreanFont, nodeOcr, ROOT, runFrames } from './harness.ts';

const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const factorNames = buildFactorCatalog({
  skills: json('packages/data/generated/skills/index.json').items,
  details: json('packages/data/generated/factor-details.json').items,
  catalog: json('packages/data/generated/factor-catalog.json'),
}).names();
const PHASES: Phase[] = [
  [0, 0],
  [0.25, 0.25],
  [0.5, 0.5],
  [0.75, 0.75],
];

describe.skipIf(!hasKoreanFont)('APK 148 색 바탕의 인자 이름(D369b)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it.each([
    ['tablet_factor148_top.jpg', ['blue 스피드 2', 'green 피어라 피어라! 나! 2', 'red 중거리 2']],
    ['tablet_factor148_parent.jpg', ['blue 스태미나 2', 'red 중거리 2']],
    ['tablet_factor_top.jpg', ['blue 스태미나 3', 'green 열화의 세례 3', 'red 마일 2']],
  ])(
    '%s',
    async (file, want) => {
      for (const image of await deviceFrames(
        path.join(ROOT, 'fixtures/capture/tablet', file),
        PHASES,
      )) {
        const lines: string[] = [];
        const { events } = await runFrames([async () => image], {
          ocr,
          factorNames,
          profiles: loadScreenProfiles(),
          debug: (line) => lines.push(line),
        });
        const got = finalFactors(events)
          .filter((f) => f.color !== 'white')
          .map((f) => `${f.color} ${f.name} ${f.stars}`);
        expect(got.sort()).toEqual(want);
        // 실기기 점검에서 결과를 보는 줄. 이름은 적지 않는다
        const seen = lines.filter((l) =>
          /^UmaCapture factor key=\S+ color=(blue|green|red) /.test(l),
        );
        expect(seen).toHaveLength(want.length);
        for (const l of seen) expect(l).toMatch(/ stars=\d name=1\/1 text=1 tries=1 conflict=\d$/);
      }
    },
    120_000,
  );
});
