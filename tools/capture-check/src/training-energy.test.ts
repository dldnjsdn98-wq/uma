/**
 * 육성 체력 막대(D119)를 태블릿 실기기 프레임으로 지킨다. 앱의 체력은 최대치 대비 %다. 최대 체력이 늘면 막대가 오른쪽으로
 * 길어진다(100 → 104 → 108).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { measureBar } from '@uma/vision';
import { ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
const truth = (
  JSON.parse(fs.readFileSync(path.join(DIR, 'truth.json'), 'utf8')) as {
    hud: Record<string, { hp: number; hpMax: number }>;
  }
).hud;
/** 체력 막대를 넉넉히 담는 자리(720×1148 프레임, 모든 메인 화면에서 같다) */
const BAR = { left: 216, top: 131, width: 342, height: 27 };

it.each(Object.keys(truth))('%s: 체력 비율이 게임 숫자와 1 안에서 같다', async (name) => {
  const { hp, hpMax } = truth[name]!;
  const data = await sharp(path.join(DIR, name)).extract(BAR).ensureAlpha().raw().toBuffer();
  const bar = measureBar({
    width: BAR.width,
    height: BAR.height,
    data: new Uint8ClampedArray(data),
  });
  expect(Math.abs(bar!.fill - Math.round((hp / hpMax) * 100))).toBeLessThanOrEqual(1);
});
