/**
 * 우리 패널이 위쪽을 덮은 섬 계획 화면을 스킬 화면으로 잘못 보지 않는지(T03 D153). 아래쪽 단추 줄이 거의 같아,
 * 시설 이름이 없는 스킬로 기록됐다. 가르는 자리는 왼쪽 아래: 섬 계획에는 '시설 효과 목록' 단추가 있고 스킬 화면은 비어 있다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadPhoneProfiles, loadScreenProfiles, mergeProfiles } from '@uma/capture';
import { createFrameAnalyzer } from '@uma/vision';
import type { NormRect, ScreenKind } from '@uma/schema/capture';
import { ROOT } from './harness.ts';

const profiles = mergeProfiles(loadScreenProfiles(), loadPhoneProfiles());

/** 패널 자리: 높이 넷을 위에서 아래로 옮긴다 */
const PANELS = [0.1, 0.2, 0.3, 0.45].flatMap((h) =>
  Array.from({ length: 19 }, (_, i): NormRect => [0.1, i * 0.05, 0.85, h]).filter(
    (r) => r[1] + h <= 1.001,
  ),
);

async function kinds(name: string, width: number, panels: NormRect[]): Promise<ScreenKind[]> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .resize({ width })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const image = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
  const out: ScreenKind[] = [];
  for (const panel of panels) {
    const analyzer = createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    });
    out.push((await analyzer.ingest(image, { profiles, occlusions: [panel] })).kind);
  }
  return out;
}

describe.each([720, 540])('패널이 덮은 스킬 화면과 섬 계획(D153), 폭 %i', (width) => {
  it('섬 계획은 어디를 덮어도 스킬 화면이 아니다', async () => {
    const got = await kinds('island_plan', width, PANELS);
    expect(PANELS.filter((_, i) => got[i] === 'training-skills')).toEqual([]);
  });
  it.each(['skill_top', 'skill_bottom'])(
    '%s: 단추 줄 위를 덮으면 스킬 화면 그대로다',
    async (name) => {
      const above = PANELS.filter((r) => r[1] + r[3] <= 0.8);
      expect(new Set(await kinds(name, width, above))).toEqual(new Set(['training-skills']));
    },
  );
});
