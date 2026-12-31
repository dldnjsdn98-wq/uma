/**
 * 육성 체력 막대(D119)를 태블릿 실기기 프레임으로 지킨다. 앱의 체력은 최대치 대비 %다. 최대 체력이 늘면 막대가 오른쪽으로
 * 길어진다(100 → 104 → 108). 훈련 메뉴의 막대는 훈련 뒤의 값이라 쓰지 않는다(D137).
 */
import fs from 'node:fs';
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
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, measureBar, type OcrEngine, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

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
async function energies(
  images: RgbaImage[],
  o: { ocr?: OcrEngine; covered?: (frame: number) => NormRect[] } = {},
): Promise<(number | null)[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const out: (number | null)[] = [];
  let index = -1;
  await createCapturePipeline({
    source: arraySource(
      images.map((image, k) => async () => {
        index = k;
        return image;
      }),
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
    ocr: o.ocr ?? null,
    occlusions: () => o.covered?.(index) ?? [],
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

/** main의 체력 막대만 from의 것으로 바꾼 화면 */
function withBar(main: RgbaImage, from: RgbaImage): RgbaImage {
  const data = new Uint8ClampedArray(main.data);
  for (let y = BAR.top; y < BAR.top + BAR.height; y++) {
    const a = (y * main.width + BAR.left) * 4;
    data.set(from.data.subarray(a, a + BAR.width * 4), a);
  }
  return { ...main, data };
}

it('메뉴가 뜨는 첫 프레임의 예상 체력은 내지 않고, 이어진 두 프레임이 같으면 받는다(D396)', async () => {
  const [main, other] = [await load('hud_left05'), await load('hud_left09')];
  const [[now], [next]] = [await energies([main]), await energies([other])];
  expect(Math.abs(next! - now!)).toBeGreaterThan(6);
  // 메뉴가 뜨는 중: [돌아간다]는 아직 없고 막대만 훈련 뒤의 값이다
  const opening = withBar(main, other);
  const menu = withBar(await load('training_menu'), other);
  expect(new Set(await energies([main, main, opening, menu, menu, main]))).toEqual(new Set([now]));
  // 이벤트로 정말 바뀌었으면 받는다
  expect((await energies([main, main, opening, opening])).at(-1)).toBe(next);
});

describe.skipIf(!hasKoreanFont)('턴이 바뀔 때의 체력(D409)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  /** from의 네모(정규화)를 옮긴 화면. from이 색이면 그 색으로 칠한다 */
  const patched = (to: RgbaImage, from: RgbaImage | number[], [x, y, w, h]: NormRect) => {
    const data = new Uint8ClampedArray(to.data);
    for (let v = Math.round(y * to.height); v < (y + h) * to.height; v++)
      for (let u = Math.round(x * to.width); u < (x + w) * to.width; u++) {
        const i = (v * to.width + u) * 4;
        data.set('data' in from ? from.data.subarray(i, i + 4) : from, i);
      }
    return { ...to, data };
  };
  /** 시기와 남은 턴, 남은 턴의 숫자 */
  const HEAD: NormRect = [0.04, 0.025, 0.46, 0.075];
  const TURNS: NormRect = [0.05, 0.05, 0.14, 0.045];
  const ENERGY: NormRect[] = [[0.28, 0.105, 0.5, 0.04]];

  it('새 턴의 메인에서 못 읽은 채 훈련 메뉴를 열면 앞 턴의 체력을 내지 않는다', async () => {
    // 데뷔 전: 시기 글자는 같고 남은 턴만 5 → 4가 아니라 6인 화면으로 바뀐다
    const [before, after] = [await load('hud_left05'), await load('hud_left06')];
    const menu = patched(await wisdomMenu(after, 14), after, HEAD);
    const got = await energies([before, before, after, after, menu, menu, menu], {
      ocr,
      covered: (k) => (k === 2 || k === 3 ? ENERGY : []),
    });
    expect(got[0]).toBeGreaterThan(0);
    expect(got.at(-1)).toBeNull();
    expect(got.filter((v) => v !== got[0] && v !== null)).toEqual([]);
  }, 60_000);

  it('같은 턴에 남은 턴을 한 프레임 못 읽어도 메뉴의 체력은 비지 않는다', async () => {
    const main = await load('hud_left05');
    const menu = patched(await wisdomMenu(main, 14), main, HEAD);
    const lost = patched(menu, [120, 120, 120, 255], TURNS);
    const got = await energies([main, main, menu, lost, menu, lost, lost, menu], { ocr });
    expect(got.length).toBeGreaterThan(1);
    expect(new Set(got)).toEqual(new Set([got[0]]));
    expect(got[0]).toBeGreaterThan(0);
    // 남은 턴을 메뉴에서야 읽었을 때도 같다
    const late = await energies([patched(main, [120, 120, 120, 255], TURNS), menu, menu], { ocr });
    expect(new Set(late)).toEqual(new Set([got[0]]));
  }, 60_000);
});
