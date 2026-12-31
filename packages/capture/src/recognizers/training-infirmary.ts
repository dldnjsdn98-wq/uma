/**
 * 육성 메인의 [양호실]이 켜졌는지(T31 H2). 단추 아래쪽 색 띠에서 글자가 없는 자리의 색을 본다.
 * 단위는 게임 열 폭. x는 열 왼쪽에서, up은 화면 아래 끝에서 위로(태블릿, 접은 폴드, 펼친 폴드가 같다)
 */
import { colorDistance, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { covered, gameColumn } from './training-region.ts';

type Rgb = readonly [number, number, number];
interface Layout {
  /** 양호실 글자의 왼쪽과 오른쪽 */
  infirmary: readonly [number, number];
  /** 같은 줄의 늘 켜진 단추. 이 색이 그대로여야 메인이 다 나타난 것이고, 배치도 이것으로 안다 */
  others: readonly { x: number; color: Rgb }[];
}
const PINK = [242, 82, 140] as const;
const LAYOUTS: readonly Layout[] = [
  // 양호실, 외출, 트레센섬, 레이스
  {
    infirmary: [0.075, 0.235],
    others: [
      { x: 0.31, color: [252, 175, 13] },
      { x: 0.76, color: PINK },
    ],
  },
  // 여름 합숙: 양호실, 트레센섬, 레이스
  {
    infirmary: [0.135, 0.3],
    others: [
      { x: 0.4, color: [198, 102, 51] },
      { x: 0.68, color: PINK },
    ],
  },
];
/** 색 띠와, 그 위의 흰 바탕 */
const BAND = 0.165;
const WHITE = { up: 0.235, dx: 0.005, min: 200 };
const SIZE = 0.012;
/** 꺼진 색(글자의 왼쪽, 오른쪽)과 허용하는 차이. 캡처 14장에서 6 이하였다 */
const OFF: readonly Rgb[] = [
  [101, 70, 158],
  [107, 74, 160],
];
const TOLERANCE = 30;
/** 켜진 색: 보라 계열이면서 옆 단추만큼 밝다. 켜진 화면은 아직 보지 못해 확실할 때만 켜졌다고 한다 */
const isLit = ([r, g, b]: Rgb) => b >= 200 && b > r && r > g && b - g >= 60;

/** 그림에서 x~x+size(픽셀) 열의 평균 색 */
function meanColor(img: RgbaImage, x: number, size: number): Rgb {
  const sum: [number, number, number] = [0, 0, 0];
  const from = Math.max(0, Math.round(x));
  const to = Math.min(img.width, Math.max(from + 1, Math.round(x + size)));
  for (let y = 0; y < img.height; y++)
    for (let u = from; u < to; u++)
      for (const c of [0, 1, 2] as const) sum[c] += img.data[(y * img.width + u) * 4 + c]!;
  const n = Math.max(1, (to - from) * img.height);
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** 켜졌으면 true, 꺼졌으면 false. 육성 메인이 아니거나 가렸거나 알 수 없으면 undefined */
export async function readInfirmary(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<boolean | undefined> {
  const { area, id } = frame.info;
  const { x: left, width: unit } = gameColumn(area);
  const size = SIZE * unit;
  const spot = (x: number, up: number): Rect => ({
    x: left + x * unit - size / 2,
    y: area.y + area.height - up * unit - size / 2,
    width: size,
    height: size,
  });
  const strip = { ...spot(0, BAND), x: left, width: unit };
  const band = await ctx.analyzer.crop(id, strip, 4096);
  const colorAt = (x: number) => {
    const k = band.width / unit;
    return meanColor(band, (x * unit - size / 2) * k, size * k);
  };
  for (const { infirmary, others } of LAYOUTS) {
    const shown = others.filter(({ x }) => !covered(frame, spot(x, BAND), 0));
    if (!shown.length || shown.some((o) => colorDistance(colorAt(o.x), o.color) > TOLERANCE))
      continue;
    if (infirmary.some((x) => covered(frame, spot(x, BAND), 0))) return undefined;
    const colors = infirmary.map(colorAt);
    if (colors.every((c, i) => colorDistance(c, OFF[i]!) <= TOLERANCE)) return false;
    const white = spot(infirmary[0] + WHITE.dx, WHITE.up);
    if (!colors.every(isLit) || covered(frame, white, 0)) return undefined;
    const top = await ctx.analyzer.crop(id, white, 4096);
    return Math.min(...meanColor(top, 0, top.width)) >= WHITE.min ? true : undefined;
  }
  return undefined;
}
