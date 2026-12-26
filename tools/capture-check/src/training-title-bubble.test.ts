/**
 * 버블이 이벤트 제목 띠를 덮어도 이벤트 화면으로 알아보는지(D328). 화면을 알아보는 자리가 띠의 왼쪽 하나뿐이면 버블 하나로
 * `other`가 된다. 실기기 캡처의 띠 위에 버블을 왼쪽 끝부터 오른쪽 끝까지 옮겨 가며 본다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { classifyScreen, normRect, resolveProfile, type Rect, type RgbaImage } from '@uma/vision';
import { ROOT } from './harness.ts';

const profiles = loadScreenProfiles();

async function load(name: string): Promise<{ image: RgbaImage; area: Rect }> {
  const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture', `${name}.jpg`))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // 폴드 캡처의 위쪽 101줄은 상태 표시줄이다
  const top = name.startsWith('fold/') ? Math.round((101 / 2520) * height) : 0;
  return {
    image: { width, height, data: new Uint8ClampedArray(data) },
    area: { x: 0, y: top, width, height: height - top },
  };
}

/** 버블(폭의 0.0717 또는 0.14)을 그 자리에 그려 넣고 판정한다 */
function kindUnder(image: RgbaImage, area: Rect, x: number, size: number) {
  const profile = resolveProfile(profiles, area.width, area.height)!;
  const event = profile.screens.find((s) => s.kind === 'training-event')!;
  const title = normRect(event.regions!['title']!, area);
  const d = size * area.width;
  const o: Rect = { x: x * area.width, y: title.y + title.height / 2 - d / 2, width: d, height: d };
  const data = new Uint8ClampedArray(image.data);
  for (let j = Math.round(o.y); j < o.y + d; j++)
    for (let i = Math.round(o.x); i < Math.min(image.width, o.x + d); i++)
      data.set([245, 246, 243, 255], (j * image.width + i) * 4);
  return classifyScreen({ ...image, data }, area, profile, { occluded: [o] }).kind;
}

/** 0.1부터 0.8까지 0.02 간격 */
const POSITIONS = Array.from({ length: 36 }, (_, i) => (5 + i) * 0.02);

describe('버블이 덮은 이벤트 제목 띠(D328)', () => {
  it.each([
    'tablet/tablet_event_scenario',
    'tablet/tablet_event_support_r',
    'tablet/tablet_event_support_sr',
    'tablet/tablet_event_legend_dinner',
    'fold/fold_training_16',
    'fold/fold_training_30',
  ])('%s: 띠의 어디를 덮어도 이벤트로 알아본다', async (name) => {
    const { image, area } = await load(name);
    const missed = POSITIONS.filter((x) => kindUnder(image, area, x, 0.0717) !== 'training-event');
    expect(missed).toEqual([]);
  });

  it.each(['tablet/tablet_menu130_01', 'tablet/tablet_menu130_18', 'tablet/tablet_hud_left09'])(
    '%s: 이벤트가 아닌 화면은 같은 자리를 덮어도 이벤트로 보지 않는다',
    async (name) => {
      const { image, area } = await load(name);
      for (const size of [0.0717, 0.14])
        expect(POSITIONS.map((x) => kindUnder(image, area, x, size))).not.toContain(
          'training-event',
        );
    },
  );
});
