/**
 * 훈련 상승량을 화면 공유처럼 줄인 그림에서도 읽는지(T03 D177). 기기는 큰 화면을 축소 필터 없이 점으로 뽑아 폭 720으로
 * 줄이므로, 글자가 픽셀에 걸리는 자리에 따라 획과 구멍이 달라진다. 실기기 캡처를 2.64배로 또렷하게 키운 뒤 1/4픽셀씩
 * 밀며 점으로 뽑아 흉내 낸다. 원본 크기(1904×3040)로 받은 캡처는 그대로 뽑는다. 5와 6을 바꿔 읽느니 비워야 한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, normRect, readGains, type RgbaImage } from '@uma/vision';
import { ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture');
const profiles = loadScreenProfiles();

interface Menu {
  gains: number[];
  gainSkillPt: number;
}
/** 캡처 → 왼쪽부터 화면에 뜬 상승량 */
const shown = Object.fromEntries(
  ['truth-121.json', 'truth-125.json', 'truth-128.json'].flatMap((file) => {
    const { menus } = JSON.parse(fs.readFileSync(path.join(DIR, 'tablet', file), 'utf8')) as {
      menus: Record<string, Menu>;
    };
    return Object.entries(menus).map(([name, m]) => [
      `tablet/${name}`,
      [...m.gains, m.gainSkillPt].filter((v) => v > 0),
    ]);
  }),
) as Record<string, number[]>;
shown['tablet/tablet_training_menu.jpg'] = [15, 7, 9];
shown['fold/fold_training_22.jpg'] = [17, 2, 9];

const toImage = async (s: sharp.Sharp): Promise<RgbaImage> => {
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
};
const toSharp = (i: RgbaImage) =>
  sharp(Buffer.from(i.data), { raw: { width: i.width, height: i.height, channels: 4 } });

/** 상승량 줄을 원본 크기로, 줄인 뒤의 폭 720에서 숫자 높이 */
async function gainRow(name: string): Promise<{ big: RgbaImage; digit: number }> {
  const file = sharp(path.join(DIR, name));
  const { width: full, height: tall } = await file.metadata();
  const image = await toImage(file.clone().resize({ width: 720 }));
  const analyzer = createFrameAnalyzer({
    matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
    templates: async () => [],
  });
  const safe: NormRect = [0, 101 / 2520, 1, 1 - 101 / 2520];
  const { layout, area } = await analyzer.ingest(image, {
    profiles,
    ...(name.startsWith('fold/') ? { areaCandidates: [safe] } : {}),
  });
  const stat = normRect(layout!.regions!['stat0']!, area);
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const cut = (k: number) => ({
    left: 0,
    top: Math.round((stat.y - 0.09 * unit) * k),
    width: Math.round(image.width * k),
    height: Math.round(0.08 * unit * k),
  });
  const digit = 0.032 * unit;
  if (full! >= WIDTH * 2)
    return { big: await toImage(file.extract(cut(tall! / image.height))), digit };
  return { big: await enlarged(await toImage(toSharp(image).extract(cut(1)))), digit };
}

/** 앱이 처리하는 폭 */
const WIDTH = 720;
const SCALE = 2.64;
/** 원본 크기로 키운다. 흐려진 획의 가장자리를 세우되 둘레 7픽셀의 밝기 범위를 넘지 않게 한다 */
async function enlarged(row: RgbaImage): Promise<RgbaImage> {
  const width = Math.round(row.width * SCALE);
  const big = await toImage(toSharp(row).resize({ width, kernel: 'cubic' }));
  const soft = await toImage(toSharp(big).blur(2));
  const { height } = big;
  const extreme = (src: Uint8ClampedArray, pick: (a: number, b: number) => number) => {
    const slide = (from: Uint8ClampedArray, stride: number, at: (i: number) => number, n: number) =>
      from.map((v, i) => {
        let out = v;
        for (let k = -3; k <= 3; k++) {
          const p = at(i) + k;
          if (p >= 0 && p < n) out = pick(out, from[i + k * stride]!);
        }
        return out;
      });
    const across = slide(src, 4, (i) => (i >> 2) % width, width);
    return slide(across, width * 4, (i) => Math.floor(i / (width * 4)), height);
  };
  const lo = extreme(big.data as Uint8ClampedArray, Math.min);
  const hi = extreme(big.data as Uint8ClampedArray, Math.max);
  const data = new Uint8ClampedArray(big.data).map((v, i) =>
    Math.max(lo[i]!, Math.min(hi[i]!, v + 8 * (v - soft.data[i]!))),
  );
  return { width, height, data };
}

/** 축소 필터 없이 네 점만 섞어 줄인다. dx·dy는 줄인 그림의 픽셀 단위로 미는 양 */
function sampled(src: RgbaImage, width: number, dx: number, dy: number): RgbaImage {
  const k = src.width / width;
  const height = Math.floor(src.height / k);
  const data = new Uint8ClampedArray(width * height * 4);
  const at = (v: number, n: number) => Math.min(n - 1.001, Math.max(0, v * k - 0.5));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sx = at(x + 0.5 + dx, src.width);
      const sy = at(y + 0.5 + dy, src.height);
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
      const [fx, fy] = [sx - x0, sy - y0];
      for (let c = 0; c < 4; c++) {
        const p = (a: number, b: number) => src.data[((y0 + b) * src.width + x0 + a) * 4 + c]!;
        data[(y * width + x) * 4 + c] =
          (p(0, 0) * (1 - fx) + p(1, 0) * fx) * (1 - fy) + (p(0, 1) * (1 - fx) + p(1, 1) * fx) * fy;
      }
    }
  return { width, height, data };
}

const SHIFTS = [0, 0.25, 0.5, 0.75];

describe('화면 공유처럼 줄인 훈련 상승량(D177)', () => {
  it('캡처에 0~9가 모두 나온다', () => {
    expect(new Set(Object.values(shown).flat().join(''))).toEqual(new Set('0123456789'));
  });
  it.each(Object.keys(shown))('%s: 어떻게 밀려도 모두 맞다', async (name) => {
    const { big, digit } = await gainRow(name);
    for (const dx of SHIFTS)
      for (const dy of SHIFTS) {
        const got = readGains(sampled(big, WIDTH, dx, dy), digit).map((g) => g.value);
        expect(got, `${dx}, ${dy}`).toEqual(shown[name]);
      }
  });
});
