/**
 * 훈련 메뉴에서 고른 훈련의 서포트 얼굴과 다섯 단추의 `!` 읽기(TRN-13 3단계). 색과 자리로만 본다.
 * 단위는 게임 열 폭(9:16). 얼굴은 화면 오른쪽 끝·위에서, 단추는 열 왼쪽·아래에서 잰다(태블릿·접은 폴드 실측)
 */
import { encodeFace, FACE_CELLS } from '@uma/core';
import { TRAINING_STATS, type TrainingPartner } from '@uma/schema/capture';
import { colorDistance, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { npcOf } from './training-npc.ts';
import { covered } from './training-region.ts';

export type Color = readonly [number, number, number];

/** 첫 얼굴의 가운데(오른쪽 끝에서, 위에서)와 아래로 이어지는 간격 */
const FACE = { right: 0.1075, top: 0.333, pitch: 0.1595, max: 5 };
/** 얼굴 가운데를 기준으로 한 얼굴 한 칸(표시·`!`·게이지까지) */
const FACE_BOX = { left: 0.08, right: 0.08, up: 0.08, down: 0.08 };
/** 얼굴 왼쪽 위의 유형 표시: 가운데와, 그림이 닿지 않는 네 귀퉁이까지의 거리 */
const BADGE = { x: -0.0447, y: -0.0418, corner: 0.0115 };
/** 얼굴 오른쪽 위의 `!`. 창의 반 폭 */
const FACE_MARK = { x: 0.0505, y: -0.0536 };
const MARK_HALF = 0.02;
/** 게이지: 얼굴 가운데에서 아래로, 흰 테두리 안쪽의 왼쪽 끝과 폭 */
const GAUGE = { y: 0.0603, left: -0.0572, width: 0.1122, height: 0.006 };

/**
 * 유형 표시의 바탕색(위 귀퉁이, 아래 귀퉁이). 친구와 그룹은 바탕이 희어 서로도, 밝은 배경과도 갈리지 않는다: 가운데 사람
 * 그림의 색(mid)도 본다
 */
const BADGES: readonly {
  type: TrainingPartner['type'];
  top: Color;
  bottom: Color;
  mid?: Color;
}[] = [
  { type: 'speed', top: [60, 191, 253], bottom: [35, 171, 254] },
  { type: 'stamina', top: [253, 133, 116], bottom: [252, 109, 88] },
  { type: 'power', top: [253, 175, 18], bottom: [253, 153, 26] },
  { type: 'guts', top: [254, 135, 174], bottom: [253, 98, 160] },
  { type: 'wit', top: [28, 208, 157], bottom: [5, 191, 130] },
  { type: 'friend', top: [254, 253, 236], bottom: [253, 251, 230], mid: [253, 195, 64] },
  { type: 'group', top: [249, 253, 240], bottom: [238, 250, 220], mid: [113, 216, 56] },
];
const BADGE_TOLERANCE = 30;
/** `!`의 분홍. 바탕에 이만큼 있으면 있는 것, 이보다 적으면 없는 것, 그 사이는 모름(실측 0.6 이상 / 0.07 이하) */
const MARK_PINK: Color = [255, 52, 116];
const MARK_ON = 0.35;
const MARK_OFF = 0.1;
/** 게이지의 색(태블릿 실측) */
const GAUGE_COLORS: readonly { band: NonNullable<TrainingPartner['band']>; color: Color }[] = [
  { band: 'blue', color: [41, 191, 252] },
  { band: 'green', color: [162, 232, 28] },
  { band: 'orange', color: [252, 173, 29] },
];
/** 가득 차면 막대 대신 뜨는 노란 띠와 'MAX' 글자. 글자가 닿지 않는 양 끝에서 띠의 색을 본다 */
const GAUGE_MAX: Color = [252, 232, 122];
/**
 * 'MAX' 글자의 진한 테두리가 띠 가운데에서 차지하는 비율. 실측은 0.30 이상이다. 띠의 색만 보면 훈련장의 노란 나무 바닥도
 * 가득 찬 게이지가 된다(D205)
 */
const MAX_TEXT = 0.15;

/**
 * 우정 훈련의 무지개 테두리. 색의 순서가 늘 같다: 24등분한 각도(0 = 오른쪽, 시계 방향)마다 정해진 색상(도).
 * 귀·표시·`!`·글자에 가려지는 각도는 넣지 않았다. 실측에서 맞는 비율이 있을 때 0.46 이상, 없을 때 0.31 이하였다
 */
const RAINBOW_FACE: Readonly<Record<number, number>> = {
  0: 88,
  1: 72,
  2: 67,
  3: 64,
  9: 188,
  10: 208,
  11: 240,
  12: 293,
  13: 310,
  17: 312,
  18: 303,
  19: 250,
  20: 204,
  21: 186,
  22: 171,
  23: 145,
};
const RAINBOW_BUTTON: Readonly<Record<number, number>> = {
  0: 86,
  1: 71,
  10: 215,
  11: 238,
  12: 290,
  13: 310,
  14: 312,
  15: 314,
  16: 309,
  20: 206,
  21: 185,
  22: 170,
  23: 135,
};
const RAINBOW_ON = 0.42;
const RAINBOW_OFF = 0.34;
/** 테두리의 반지름(안쪽, 바깥쪽) */
const FACE_RING = [0.066, 0.076] as const;
const BUTTON_RING = [0.081, 0.088] as const;

/** 한 번에 자른 그림과 화면 좌표 사이를 옮긴다 */
export class Patch {
  constructor(
    private readonly img: RgbaImage,
    private readonly rect: Rect,
  ) {}
  private at(x: number, y: number): number {
    const { img, rect } = this;
    const px = Math.floor(((x - rect.x) * img.width) / rect.width);
    const py = Math.floor(((y - rect.y) * img.height) / rect.height);
    const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
    return (clamp(py, img.height) * img.width + clamp(px, img.width)) * 4;
  }
  color(x: number, y: number): Color {
    const { data } = this.img;
    let [r, g, b] = [0, 0, 0];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const i = this.at(x + dx, y + dy);
        r += data[i]!;
        g += data[i + 1]!;
        b += data[i + 2]!;
      }
    return [r / 9, g / 9, b / 9];
  }
  pixel(x: number, y: number): Color {
    const { data } = this.img;
    const i = this.at(x, y);
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  }
  /** 네모 안의 평균 색 */
  mean({ x, y, width, height }: Rect): Color {
    const { img, rect } = this;
    const [kx, ky] = [img.width / rect.width, img.height / rect.height];
    const range = (from: number, to: number, n: number): [number, number] => {
      const a = Math.min(n - 1, Math.max(0, Math.floor(from)));
      return [a, Math.min(n, Math.max(a + 1, Math.floor(to)))];
    };
    const [x0, x1] = range((x - rect.x) * kx, (x + width - rect.x) * kx, img.width);
    const [y0, y1] = range((y - rect.y) * ky, (y + height - rect.y) * ky, img.height);
    let [r, g, b] = [0, 0, 0];
    for (let py = y0; py < y1; py++)
      for (let px = x0; px < x1; px++) {
        const i = (py * img.width + px) * 4;
        r += img.data[i]!;
        g += img.data[i + 1]!;
        b += img.data[i + 2]!;
      }
    const n = (x1 - x0) * (y1 - y0);
    return [r / n, g / n, b / n];
  }
  /** 가운데 (x, y), 반 폭 half인 네모에서 `!`의 분홍이 차지하는 비율 */
  pink(x: number, y: number, half: number): number {
    const { data } = this.img;
    const steps = 16;
    let n = 0;
    for (let v = 0; v < steps; v++)
      for (let u = 0; u < steps; u++) {
        const i = this.at(
          x + ((u + 0.5) / steps - 0.5) * 2 * half,
          y + ((v + 0.5) / steps - 0.5) * 2 * half,
        );
        if (colorDistance([data[i]!, data[i + 1]!, data[i + 2]!], MARK_PINK) <= 45) n++;
      }
    return n / (steps * steps);
  }
}

export const near = (a: Color, b: Color, tolerance: number) => colorDistance(a, b) <= tolerance;

/** `!`가 있는지. 가려졌거나 반쯤 보이면(뜨는 중, 말풍선에 걸침) null */
export function hasMark(
  frame: AnalyzedFrame,
  p: Patch,
  x: number,
  y: number,
  unit: number,
): boolean | null {
  const half = MARK_HALF * unit;
  if (covered(frame, { x: x - half, y: y - half, width: half * 2, height: half * 2 }, 0))
    return null;
  const share = p.pink(x, y, half);
  return share >= MARK_ON ? true : share <= MARK_OFF ? false : null;
}

/** 색상(도). 색이 옅거나 어두우면 null */
function hueOf([r, g, b]: Color): number | null {
  const [lo, hi] = [Math.min(r, g, b), Math.max(r, g, b)];
  const d = hi - lo;
  if (hi < 128 || d < hi * 0.1) return null;
  const h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** 무지개 테두리가 있는지. 많이 가려졌거나 또렷하지 않으면(뜨는 중) null */
function hasRainbow(
  frame: AnalyzedFrame,
  p: Patch,
  x: number,
  y: number,
  unit: number,
  [inner, outer]: readonly [number, number],
  hues: Readonly<Record<number, number>>,
): boolean | null {
  const angles = Object.entries(hues);
  let seen = 0;
  let hits = 0;
  for (const [k, want] of angles) {
    const t = (2 * Math.PI * Number(k)) / 24;
    const at = (q: number) => [x + Math.cos(t) * q * unit, y + Math.sin(t) * q * unit] as const;
    const [mx, my] = at((inner + outer) / 2);
    if (covered(frame, { x: mx - 2, y: my - 2, width: 4, height: 4 }, 0)) continue;
    seen++;
    const across = [inner, (inner * 2 + outer) / 3, (inner + outer * 2) / 3, outer].map((q) =>
      p.pixel(...at(q)),
    );
    const mean = [0, 1, 2].map((c) => across.reduce((n, px) => n + px[c]!, 0) / 4);
    const h = hueOf(mean as unknown as Color);
    if (h === null) continue;
    const d = Math.abs(h - want);
    if (Math.min(d, 360 - d) <= 22) hits++;
  }
  if (seen < angles.length * 0.7) return null;
  return hits >= seen * RAINBOW_ON ? true : hits <= seen * RAINBOW_OFF ? false : null;
}

/** 게이지 자리의 가운데에서 진한 점의 비율('MAX' 글자의 테두리) */
function maxText(p: Patch, x: number, row: number, unit: number): number {
  let n = 0;
  let dark = 0;
  for (let q = 0.2; q <= 0.8; q += 0.01)
    for (const dy of [-0.008, -0.004, 0, 0.004, 0.008]) {
      const [r, g, b] = p.pixel(x + (GAUGE.left + q * GAUGE.width) * unit, row + dy * unit);
      n++;
      if (r + g + b < 390) dark++;
    }
  return dark / n;
}

/** 게이지의 채운 정도 0~100과 색. 없으면 'absent', 있는지 또렷하지 않으면 null */
function readGauge(
  p: Patch,
  x: number,
  y: number,
  unit: number,
): Pick<TrainingPartner, 'bond' | 'band'> | 'absent' | null {
  const cells = 5;
  const steps = 20;
  const cell = (GAUGE.width * unit) / cells;
  let known = 0;
  let filled = 0;
  const colors = GAUGE_COLORS.map(() => 0);
  let ended = false;
  let broken = false;
  for (let c = 0; c < cells; c++)
    for (let s = 0; s < steps; s++) {
      // 칸 사이의 어두운 금과 둥근 끝은 뺀다
      const at = 0.1 + (0.8 * (s + 0.5)) / steps;
      const [r, g, b] = p.color(x + GAUGE.left * unit + (c + at) * cell, y + GAUGE.y * unit);
      const [lo, hi] = [Math.min(r, g, b), Math.max(r, g, b)];
      if (hi - lo > 90) {
        known++;
        filled++;
        if (ended) broken = true;
        const k = GAUGE_COLORS.findIndex((c) => near([r, g, b], c.color, 45));
        if (k >= 0) colors[k]!++;
      } else if (hi - lo < 35 && hi >= 75 && hi <= 140) {
        known++;
        ended = true;
      }
    }
  // 어둡고 고른 배경이나 물빛을 게이지로 보지 않게: 양 끝의 흰 테두리와 칸 사이의 어두운 금도 본다
  const row = y + GAUGE.y * unit;
  const around = [-0.004, -0.003, -0.002, -0.001, 0, 0.001, 0.002, 0.003, 0.004];
  const lightest = (q: number) =>
    Math.max(...around.map((d) => Math.min(...p.pixel(x + (q + d) * unit, row))));
  const luma = (q: number) => p.pixel(x + q * unit, row).reduce((a, b) => a + b, 0) / 3;
  const ends = Math.min(lightest(GAUGE.left), lightest(GAUGE.left + GAUGE.width));
  const lines = [1, 2, 3, 4].filter((c) => {
    const q = GAUGE.left + (c * GAUGE.width) / cells;
    const side = (0.3 * GAUGE.width) / cells;
    const line = Math.min(...around.map((d) => luma(q + d)));
    return line <= 95 && line <= Math.min(luma(q - side), luma(q + side)) - 10;
  }).length;
  const total = cells * steps;
  // 실측: 게이지는 88% 이상, 금 2~4개, 테두리 154 이상. 게이지가 없는 자리는 금이 1개 이하이거나 색이 28% 이하
  // MAX 글자의 획이 칸 사이의 금처럼 보이므로 먼저 본다
  const max = [0.07, 0.1, 0.13, 0.87, 0.9].filter((q) =>
    near(p.color(x + (GAUGE.left + q * GAUGE.width) * unit, row), GAUGE_MAX, 40),
  ).length;
  const isText = maxText(p, x, row, unit) >= MAX_TEXT;
  if (max >= 4 && isText && ends >= 150) return { bond: 100, band: 'max' };
  if (lines <= 1 || known < total * 0.6) return max >= 2 && isText && lines >= 2 ? null : 'absent';
  if (known < total * 0.85 || broken || lines < 3 || ends < 150) return null;
  const most = colors.indexOf(Math.max(...colors));
  return {
    bond: Math.round((filled / total) * 100),
    band: filled && colors[most]! >= filled * 0.5 ? GAUGE_COLORS[most]!.band : null,
  };
}

function readBadge(p: Patch, x: number, y: number, unit: number): TrainingPartner['type'] {
  const at = (dx: number, dy: number) =>
    p.color(x + (BADGE.x + dx * BADGE.corner) * unit, y + (BADGE.y + dy * BADGE.corner) * unit);
  const top = [at(-1, -1), at(1, -1)];
  const bottom = [at(-1, 1), at(1, 1)];
  let unclear = false;
  for (const b of BADGES) {
    const hits =
      top.filter((c) => near(c, b.top, BADGE_TOLERANCE)).length +
      bottom.filter((c) => near(c, b.bottom, BADGE_TOLERANCE)).length;
    if (hits >= 3 && (!b.mid || near(at(0, 0), b.mid, 45))) return b.type;
    // 비슷하지만 또렷하지 않으면 표시가 없는 것으로 보지 않는다
    if (b.mid ? near(at(0, 0), b.mid, 70) : hits >= 2) unclear = true;
  }
  if (unclear) return null;
  // 모르는 색이지만 네모처럼 고르고 진하면 처음 보는 표시다
  const all = [...top, ...bottom];
  const plain = all.every((c) => near(c, all[0]!, 45) && Math.max(...c) - Math.min(...c) > 90);
  return plain ? null : 'none';
}

/** 얼굴 그림의 서명(T29). 우리 창에 덮인 칸은 비우고, 많이 덮였으면 null */
function signFace(
  frame: AnalyzedFrame,
  p: Patch,
  x: number,
  y: number,
  unit: number,
): string | null {
  return encodeFace(
    FACE_CELLS.map((c) => {
      const size = c.size * unit;
      const cell: Rect = {
        x: x + c.x * unit - size / 2,
        y: y + c.y * unit - size / 2,
        width: size,
        height: size,
      };
      return covered(frame, cell, 0) ? null : p.mean(cell);
    }),
  );
}

/** 얼굴이 놓이는 줄: 가운데 x, 얼굴마다의 가운데 y, 다섯 칸을 모두 담는 자리 */
export function faceColumn({ info: { area } }: AnalyzedFrame) {
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const x = area.x + area.width - FACE.right * unit;
  const faceY = (k: number) => area.y + (FACE.top + k * FACE.pitch) * unit;
  const rect: Rect = {
    x: x - FACE_BOX.left * unit,
    y: faceY(0) - FACE_BOX.up * unit,
    width: (FACE_BOX.left + FACE_BOX.right) * unit,
    height: (FACE_BOX.up + FACE_BOX.down + (FACE.max - 1) * FACE.pitch) * unit,
  };
  return { unit, x, faceY, rect };
}

/** 얼굴 하나를 한 번 본 것. gauge가 'absent'면 그 자리에 게이지가 달린 얼굴이 없다 */
export interface FaceLook {
  gauge: ReturnType<typeof readGauge>;
  type: TrainingPartner['type'];
  hint: boolean | null;
  friendship: boolean | null;
}

/** 가운데가 (x, y)인 얼굴. unit = 이 얼굴의 크기 단위(훈련 메뉴에서는 게임 열 폭) */
export const faceAt = (
  frame: AnalyzedFrame,
  p: Patch,
  x: number,
  y: number,
  unit: number,
): FaceLook => ({
  gauge: readGauge(p, x, y, unit),
  type: readBadge(p, x, y, unit),
  hint: hasMark(frame, p, x + FACE_MARK.x * unit, y + FACE_MARK.y * unit, unit),
  friendship: hasRainbow(frame, p, x, y, unit, FACE_RING, RAINBOW_FACE),
});

/** 고른 훈련에 있는, 게이지가 달린 얼굴들. 가려졌거나 흐려서 몇 명인지 모르면 null */
export async function readPartners(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<TrainingPartner[] | null> {
  const { unit, x, faceY, rect } = faceColumn(frame);
  const patch = new Patch(await ctx.analyzer.crop(frame.info.id, rect, 4096), rect);
  const out: TrainingPartner[] = [];
  for (let k = 0; k < FACE.max; k++) {
    const y = faceY(k);
    // 얼굴과 게이지가 덮였으면 있는지도 모른다. `!`만 덮인 것은 그 칸만 모름이다
    const face: Rect = {
      x: x - 0.0625 * unit,
      y: y - 0.0605 * unit,
      width: 0.09 * unit,
      height: (0.0605 + FACE_BOX.down) * unit,
    };
    const gauge: Rect = { ...face, y: y + 0.05 * unit, width: 0.125 * unit, height: 0.016 * unit };
    if (covered(frame, face, 0) || covered(frame, gauge, 0)) return null;
    // 게이지가 달린 얼굴이 늘 위에 모여 있다: 없는 칸이 나오면 그 아래는 볼 것이 없다
    const read = readGauge(patch, x, y, unit);
    if (read === 'absent') break;
    if (!read) return null;
    const type = readBadge(patch, x, y, unit);
    const sign = type && signFace(frame, patch, x, y, unit);
    // 덱에 없는 인물은 서명을 밖으로 내지 않고 누구인지만 낸다
    const npc = sign && type === 'none' ? npcOf(sign) : undefined;
    out.push({
      type,
      ...read,
      hint: hasMark(frame, patch, x + FACE_MARK.x * unit, y + FACE_MARK.y * unit, unit),
      friendship: hasRainbow(frame, patch, x, y, unit, FACE_RING, RAINBOW_FACE),
      ...(sign && type !== 'none' && { face: sign }),
      ...(npc && { npc }),
    });
  }
  return out;
}

/** 단추 오른쪽 위의 `!`: 단추 가운데에서 오른쪽으로, 화면 아래 끝에서. 고른 단추는 위로 올라가 있다 */
const BUTTON_MARK = { x: 0.052, up: 0.343, selectedUp: 0.402, campSelectedUp: 0.413 };

/** 단추의 가운데: 화면 아래 끝에서 */
const BUTTON = { up: 0.285, selectedUp: 0.343 };

/**
 * 다섯 훈련 단추의 `!`와 우정 훈련 테두리. buttonX = 단추 가운데의 x. 섬 합숙(camp)의 단추는 네모라 둥근 테두리를 재지
 * 않는다: 그 우정 표시는 아직 본 적이 없어 모름으로 둔다(D203)
 */
export async function readButtonMarks(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  buttonX: (i: number) => number,
  selected: number,
  camp: boolean,
): Promise<{ hintButtons: (boolean | null)[]; friendshipButtons: (boolean | null)[] }> {
  const { area } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const bottom = area.y + area.height;
  const reach = 0.095 * unit;
  const top = bottom - BUTTON.selectedUp * unit - reach;
  const rect: Rect = {
    x: buttonX(0) - reach,
    y: top,
    width: buttonX(4) - buttonX(0) + 2 * reach,
    height: bottom - BUTTON.up * unit + reach - top,
  };
  const patch = new Patch(await ctx.analyzer.crop(frame.info.id, rect, 4096), rect);
  const each = <T>(read: (x: number, raised: boolean) => T): T[] =>
    TRAINING_STATS.map((_, i) => read(buttonX(i), i === selected));
  return {
    hintButtons: each((x, raised) => {
      const { up: flat, selectedUp, campSelectedUp } = BUTTON_MARK;
      const up = !raised ? flat : camp ? campSelectedUp : selectedUp;
      return hasMark(frame, patch, x + BUTTON_MARK.x * unit, bottom - up * unit, unit);
    }),
    friendshipButtons: each((x, raised) => {
      if (camp) return null;
      const y = bottom - (raised ? BUTTON.selectedUp : BUTTON.up) * unit;
      return hasRainbow(frame, patch, x, y, unit, BUTTON_RING, RAINBOW_BUTTON);
    }),
  };
}

/** `!`는 뜨고 가라앉는다: 한 번이라도 또렷이 보였으면 있는 것 */
export const seenMark = (a: boolean | null, b: boolean | null) => (a || b ? true : (b ?? a));

/**
 * 우정 테두리 하나를 본 기록. 테두리는 숨 쉬듯 옅어져, 있을 때도 한 프레임만으로는 없는 것과 구별되지 않는다(D201: 맞는
 * 비율이 0까지 떨어진다). 한 번이라도 또렷하면 있는 것, 여러 번 오래 보아도 안 보여야 없는 것이다
 */
export interface Ring {
  lit: boolean;
  /** 안 보인 횟수와 처음 안 보인 때 */
  misses: number;
  since: number;
}
const RING_MISSES = 5;
const RING_MISS_MS = 1500;
export const newRing = (): Ring => ({ lit: false, misses: 0, since: 0 });

/** 이번에 읽은 것을 더하고, 지금까지로 아는 것을 돌려준다 */
export function watchRing(
  ring: Ring,
  seen: boolean | null | undefined,
  at: number,
): boolean | null {
  if (seen) ring.lit = true;
  else if (seen === false) {
    if (!ring.misses++) ring.since = at;
  }
  if (ring.lit) return true;
  return ring.misses >= RING_MISSES && at - ring.since >= RING_MISS_MS ? false : null;
}

/**
 * 두 번 읽은 것이 같은 얼굴들인지. 이사장으로 알아본 것과 아닌 것은 다른 얼굴로 본다: 덱에 없는 인물은 유형이 모두 같아, 이어
 * 쓰면 한 인물의 게이지가 다른 인물에게 붙는다
 */
export const sameFaces = (
  a?: readonly TrainingPartner[],
  b?: readonly TrainingPartner[],
): boolean =>
  !!a &&
  !!b &&
  a.length === b.length &&
  b.every((p, i) => p.type === a[i]!.type && p.npc === a[i]!.npc);
