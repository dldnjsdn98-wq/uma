/**
 * 게임의 [선택지 효과] 창(D469): 힌트 칸이 둘이면 두 초록 띠의 간격이 인자 화면의 스탯 줄과 [계승] 탭의 간격과 같다. 멈추면
 * 서포트 상세로, 떠오르며 몇 px 밀린 프레임에서는 인자 상세로 읽혔다. 자리와 색은 태블릿 실측
 */
import { describe, expect, it } from 'vitest';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { loadScreenProfiles } from './profiles.ts';

type Rgb = [number, number, number];
const W = 720;
const H = 1148;
const TITLE: Rgb = [122, 192, 28];
const BAND: Rgb = [122, 199, 12];
const WINDOW: [NormRect, Rgb][] = [
  [
    [0.062, 0.026, 0.876, 0.952],
    [250, 250, 250],
  ],
  [[0.062, 0.026, 0.876, 0.047], TITLE],
  [
    [0.062, 0.073, 0.876, 0.175],
    [150, 155, 165],
  ],
  [
    [0.083, 0.173, 0.705, 0.02],
    [230, 112, 120],
  ],
  [
    [0.795, 0.173, 0.125, 0.02],
    [55, 198, 214],
  ],
  [
    [0.083, 0.193, 0.837, 0.042],
    [250, 248, 250],
  ],
  [
    [0.073, 0.255, 0.854, 0.61],
    [242, 242, 242],
  ],
  [
    [0.325, 0.895, 0.35, 0.058],
    [237, 236, 242],
  ],
];
function screen(bands: number[], dy: number) {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  const paint = ([x, y, w, h]: NormRect, color: Rgb) => {
    for (let v = Math.max(0, Math.round(y * H) + dy); v < Math.round((y + h) * H) + dy; v++)
      for (let u = Math.round(x * W); u < Math.round((x + w) * W); u++)
        data.set(color, (v * W + u) * 4);
  };
  for (const [at, color] of WINDOW) paint(at, color);
  for (const y of bands) paint([0.05, y, 0.9, 0.02], BAND);
  return { width: W, height: H, data };
}
const kindOf = async (image: ReturnType<typeof screen>) => {
  const a = createFrameAnalyzer({
    matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
    templates: async () => [],
  });
  const r = await a.ingest(image, { profiles: loadScreenProfiles() });
  return [r.kind, r.layout];
};

describe('게임의 [선택지 효과] 창(D469)', () => {
  it.each([0, -4, -8, -12, -16, 8])('%ipx 밀려도 인자·서포트 화면으로 보지 않는다', async (dy) => {
    expect(await kindOf(screen([0.268, 0.437], dy))).toEqual(['other', null]);
  });
  it('띠가 다른 자리에 있어도 같다', async () => {
    expect(await kindOf(screen([0.268, 0.563], 0))).toEqual(['other', null]);
  });
});
