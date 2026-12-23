/**
 * 육성 체력 막대(D119)를 태블릿 실기기 프레임으로 지킨다. 앱의 체력은 최대치 대비 %다. 최대 체력이 늘면 막대가 오른쪽으로
 * 길어진다(100 → 104 → 108). 훈련 메뉴의 막대는 훈련 뒤의 값이라 쓰지 않는다(D137).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
} from '@uma/capture';
import { createFrameAnalyzer, measureBar, type RgbaImage } from '@uma/vision';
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

/** 글자 인식 없이 프레임을 차례로 흘려 나온 체력 */
async function energies(images: RgbaImage[]): Promise<(number | null)[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const out: (number | null)[] = [];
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
    ocr: null,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => {
      if (e.type === 'training-hud') out.push(e.energy);
    },
  }).run();
  return out;
}
async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(DIR, `tablet_${name}.jpg`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
/** 훈련 메뉴에 main의 체력 막대를 옮기고, 채운 끝에 extra px만큼 노란 회복분을 붙인다(지능 훈련) */
async function wisdomMenu(main: RgbaImage, extra: number): Promise<RgbaImage> {
  const menu = await load('training_menu');
  const { left, top, width, height } = BAR;
  const at = (x: number, y: number) => (y * menu.width + x) * 4;
  // 막대 안쪽은 249px부터, 채운 끝은 가운데 줄에서 색이 없어지는 칸
  const mid = top + 12;
  let end = 260;
  const colorful = (x: number) => {
    const [r, g, b] = main.data.subarray(at(x, mid), at(x, mid) + 3) as unknown as number[];
    return Math.max(r!, g!, b!) - Math.min(r!, g!, b!) >= 50;
  };
  while (colorful(end)) end++;
  for (let y = top; y < top + height; y++)
    for (let x = left; x < left + width; x++) {
      const gain = x >= end && x < end + extra && y >= top + 4 && y < top + 20;
      menu.data.set(
        gain ? [255, 225, 60, 255] : main.data.subarray(at(x, y), at(x, y) + 4),
        at(x, y),
      );
    }
  return menu;
}

it('회복하는 훈련을 골라도 메인에서 읽은 체력을 지키고, 메인을 못 봤으면 비운다(D137)', async () => {
  const main = await load('hud_left05');
  const wisdom = await wisdomMenu(main, 14);
  const [before] = await energies([main]);
  expect(before).toBeGreaterThan(38);
  // 막대만 재면 회복분까지 센다
  const raw = await sharp(Buffer.from(wisdom.data), {
    raw: { width: wisdom.width, height: wisdom.height, channels: 4 },
  })
    .extract(BAR)
    .raw()
    .toBuffer();
  expect(measureBar({ ...BAR, data: new Uint8ClampedArray(raw) })!.fill).toBeGreaterThan(
    before! + 3,
  );
  expect(new Set(await energies([main, wisdom, wisdom, main]))).toEqual(new Set([before]));
  expect(await energies([wisdom])).toEqual([null]);
});
