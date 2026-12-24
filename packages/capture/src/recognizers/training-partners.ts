/**
 * 훈련 메뉴에서 고른 훈련의 서포트 얼굴과 다섯 단추의 `!` 읽기(TRN-13 3단계). 색과 자리로만 본다.
 * 단위는 게임 열 폭(9:16). 얼굴은 화면 오른쪽 끝·위에서, 단추는 열 왼쪽·아래에서 잰다(태블릿·접은 폴드 실측)
 */
import { TRAINING_STATS, type TrainingPartner } from '@uma/schema/capture';
import { colorDistance, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { covered } from './training-region.ts';

type Color = readonly [number, number, number];

/** 첫 얼굴의 가운데(오른쪽 끝에서, 위에서)와 아래로 이어지는 간격 */
const FACE = { right: 0.1075, top: 0.333, pitch: 0.1587, max: 5 };
/** 얼굴 가운데를 기준으로 한 얼굴 한 칸(표시·`!`·게이지까지) */
const FACE_BOX = { left: 0.07, right: 0.075, up: 0.077, down: 0.066 };
/** 얼굴 왼쪽 위의 유형 표시: 가운데와, 그림이 닿지 않는 네 귀퉁이까지의 거리 */
const BADGE = { x: -0.0447, y: -0.0418, corner: 0.0115 };
/** 얼굴 오른쪽 위의 `!`. 창의 반 폭 */
const FACE_MARK = { x: 0.0505, y: -0.0536 };
const MARK_HALF = 0.02;
/** 게이지: 얼굴 가운데에서 아래로, 흰 테두리 안쪽의 왼쪽 끝과 폭 */
const GAUGE = { y: 0.0587, left: -0.0572, width: 0.1122, height: 0.006 };

/** 유형 표시의 바탕색(위 귀퉁이, 아래 귀퉁이). 스태미나는 훈련 메뉴에서 본 적이 없어 서포트 목록의 같은 그림에서 쟀다 */
const BADGES: readonly { type: TrainingPartner['type']; top: Color; bottom: Color }[] = [
  { type: 'speed', top: [60, 191, 253], bottom: [35, 171, 254] },
  { type: 'stamina', top: [253, 136, 114], bottom: [253, 109, 91] },
  { type: 'power', top: [253, 175, 18], bottom: [253, 153, 26] },
  { type: 'guts', top: [254, 135, 174], bottom: [253, 98, 160] },
  { type: 'wit', top: [28, 208, 157], bottom: [5, 191, 130] },
  { type: 'friend', top: [254, 253, 236], bottom: [253, 251, 230] },
];
const BADGE_TOLERANCE = 30;
/** 친구 표시는 바탕이 희어 밝은 배경과 갈리지 않는다: 가운데 얼굴 그림의 노랑도 본다 */
const FRIEND_FACE: Color = [253, 195, 64];
/** `!`의 분홍. 바탕에 이만큼 있으면 있는 것, 이보다 적으면 없는 것, 그 사이는 모름(실측 0.6 이상 / 0.07 이하) */
const MARK_PINK: Color = [255, 52, 116];
const MARK_ON = 0.35;
const MARK_OFF = 0.1;
/** 게이지의 파랑. 다른 색은 아직 캡처가 없다 */
const GAUGE_BLUE: Color = [41, 186, 253];

/** 한 번에 자른 그림과 화면 좌표 사이를 옮긴다 */
class Patch {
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

const near = (a: Color, b: Color, tolerance: number) => colorDistance(a, b) <= tolerance;

/** `!`가 있는지. 가려졌거나 반쯤 보이면(뜨는 중, 말풍선에 걸침) null */
function hasMark(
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
  let blue = 0;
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
        if (near([r, g, b], GAUGE_BLUE, 45)) blue++;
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
  if (lines <= 1 || known < total * 0.6) return 'absent';
  if (known < total * 0.85 || broken || lines < 3 || ends < 150) return null;
  return {
    bond: Math.round((filled / total) * 100),
    band: filled && blue >= filled * 0.7 ? 'blue' : null,
  };
}

function readBadge(p: Patch, x: number, y: number, unit: number): TrainingPartner['type'] {
  const at = (dx: number, dy: number) =>
    p.color(x + (BADGE.x + dx * BADGE.corner) * unit, y + (BADGE.y + dy * BADGE.corner) * unit);
  const top = [at(-1, -1), at(1, -1)];
  const bottom = [at(-1, 1), at(1, 1)];
  for (const b of BADGES) {
    const hits =
      top.filter((c) => near(c, b.top, BADGE_TOLERANCE)).length +
      bottom.filter((c) => near(c, b.bottom, BADGE_TOLERANCE)).length;
    if (hits >= 3 && (b.type !== 'friend' || near(at(0, 0), FRIEND_FACE, 45))) return b.type;
  }
  // 모르는 색이지만 네모처럼 고르고 진하면 처음 보는 표시다
  const all = [...top, ...bottom];
  const plain = all.every((c) => near(c, all[0]!, 45) && Math.max(...c) - Math.min(...c) > 90);
  return plain ? null : 'none';
}

/** 고른 훈련에 있는, 게이지가 달린 얼굴들. 가려졌거나 흐려서 몇 명인지 모르면 null */
export async function readPartners(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<TrainingPartner[] | null> {
  const { area } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const x = area.x + area.width - FACE.right * unit;
  const faceY = (k: number) => area.y + (FACE.top + k * FACE.pitch) * unit;
  const rect: Rect = {
    x: x - FACE_BOX.left * unit,
    y: faceY(0) - FACE_BOX.up * unit,
    width: (FACE_BOX.left + FACE_BOX.right) * unit,
    height: (FACE_BOX.up + FACE_BOX.down + (FACE.max - 1) * FACE.pitch) * unit,
  };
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
    out.push({
      type: readBadge(patch, x, y, unit),
      ...read,
      hint: hasMark(frame, patch, x + FACE_MARK.x * unit, y + FACE_MARK.y * unit, unit),
    });
  }
  return out;
}

/** 단추 오른쪽 위의 `!`: 단추 가운데에서 오른쪽으로, 화면 아래 끝에서. 고른 단추는 위로 올라가 있다 */
const BUTTON_MARK = { x: 0.052, up: 0.343, selectedUp: 0.402 };

/** 다섯 훈련 단추의 `!`. buttonX = 단추 가운데의 x */
export async function readHintButtons(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  buttonX: (i: number) => number,
  selected: number,
): Promise<(boolean | null)[]> {
  const { area } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const bottom = area.y + area.height;
  const half = MARK_HALF * unit;
  const top = bottom - BUTTON_MARK.selectedUp * unit - half;
  const rect: Rect = {
    x: buttonX(0),
    y: top,
    width: buttonX(4) - buttonX(0) + BUTTON_MARK.x * unit + half,
    height: bottom - BUTTON_MARK.up * unit + half - top,
  };
  const patch = new Patch(await ctx.analyzer.crop(frame.info.id, rect, 4096), rect);
  return TRAINING_STATS.map((_, i) => {
    const up = i === selected ? BUTTON_MARK.selectedUp : BUTTON_MARK.up;
    return hasMark(frame, patch, buttonX(i) + BUTTON_MARK.x * unit, bottom - up * unit, unit);
  });
}
