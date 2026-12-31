/**
 * 육성 HUD 위쪽의 `목표` 칸(TRN-13 4단계). 윗줄은 글자 인식으로, 아랫줄의 상태와 팬 수는 색과 모양으로 읽는다.
 * 목표는 여러 턴 그대로이므로 그림이 같으면 다시 읽지 않는다. 단위는 게임 열 폭, 세로는 칸 높이 대비(태블릿·폴드 실측)
 */
import type { HudGoal } from '@uma/schema/capture';
import {
  binarizeForOcr,
  readDigits,
  regionSignature,
  signatureMaxDiff,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { CHANGED, covered, readRegion, region } from './training-region.ts';

/** 칸의 폭(열 폭 대비). 칸에서 열 폭을 구한다 */
const REGION_WIDTH = 0.52;
/** 줄이 둘일 때만 글자가 닿는 자리(위, 아래)와 줄마다 글자가 드는 자리 */
const TOP_ONLY = [0.1, 0.3] as const;
const BOTTOM_ONLY = [0.74, 0.9] as const;
const LINES = { upper: [0.06, 0.47], single: [0.28, 0.74], lower: [0.56, 0.92] } as const;
/** 흰 바탕이 이만큼은 있어야 목표 칸이다(다른 창에 어두워졌거나 나타나는 중이면 아니다) */
const WHITE_MIN = 0.65;
/** "목표 달성!"과 "출전 조건 달성!"의 폭 */
const DONE_WIDTH = [0.09, 0.116] as const;
const ENTRY_WIDTH = [0.14, 0.17] as const;
/** 사람 그림(분홍)의 최소 넓이(열 폭의 제곱 대비) */
const ICON_MIN = 0.00015;
/** 사람 그림의 열이면 줄 높이의 이만큼은 분홍이다 */
const ICON_COLUMN = 0.2;
/** 숫자 뒤 '명'의 폭. 숫자 하나와 쉼표가 차지하는 폭 */
const UNIT_WIDTH = [0.015, 0.023] as const;
const DIGIT_PITCH = 0.0137;
const COMMA_PITCH = 0.0065;
/** '명'의 모양: 글자 상자를 8×8로 나눈 칸마다 잉크 비율(16진수 한 자리, 캡처의 평균)과 허용하는 평균 차이 */
const UNIT_SHAPE = 'dbbcc8ace52ad6ade63beacdacba748c1138aac8019a45d702b923c7014bbba3';
const UNIT_ERROR = 0.2;
/** 못 읽은 칸이 남은 그림을 다시 읽는 횟수 */
const MAX_TRIES = 3;

type Color = [number, number, number];
/**
 * 앱의 프레임은 JPEG 90이라 색이 2×2로 뭉쳐 번진다. 작은 글자의 획은 밝기로 가르고, 색은 주황·분홍·갈색을 구별하는 데만
 * 쓴다(D331)
 */
const luma = ([r, g, b]: Color) => r * 0.299 + g * 0.587 + b * 0.114;
const isInk = (c: Color) => luma(c) < 190;
/** 초록이 빨강과 파랑 사이의 어디쯤인지: 주황 0.37, 분홍 0 */
const hue = ([r, g, b]: Color) => (g - b) / Math.max(1, r - b);
const isOrange = (c: Color) =>
  c[0] >= 200 && luma(c) < 195 && c[0] - c[2] >= 90 && c[0] - c[1] >= 45 && hue(c) >= 0.17;
const isPink = (c: Color) =>
  c[0] >= 215 && luma(c) < 195 && c[0] - c[2] >= 60 && c[0] - c[1] >= 60 && hue(c) < 0.17;

/** 그림의 행 범위(칸 높이 대비) 안에서 test에 맞는 점의 수와 왼쪽·오른쪽 끝(열) */
function find(img: RgbaImage, [from, to]: readonly [number, number], test: (c: Color) => boolean) {
  let count = 0;
  let left = img.width;
  let right = -1;
  for (let y = Math.round(from * img.height); y < Math.round(to * img.height); y++)
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4;
      if (!test([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!])) continue;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  return { count, left, right };
}

/** 사람 그림: 분홍이 이어진 열 가운데 가장 넓은 것. 주황 글자의 가장자리도 군데군데 분홍으로 번진다. 없으면 null */
function findIcon(img: RgbaImage, unit: number): { left: number; right: number } | null {
  const [top, bottom] = LINES.lower.map((v) => Math.round(v * img.height)) as [number, number];
  const counts = Array.from({ length: img.width }, (_, x) => {
    let n = 0;
    for (let y = top; y < bottom; y++) {
      const i = (y * img.width + x) * 4;
      if (isPink([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!])) n++;
    }
    return n;
  });
  let best = { left: 0, right: -1, count: 0 };
  let run = { ...best };
  counts.forEach((n, x) => {
    if (n < (bottom - top) * ICON_COLUMN) return void (run = { left: x + 1, right: x, count: 0 });
    run = { left: run.left, right: x, count: run.count + n };
    if (run.count > best.count) best = run;
  });
  return best.count >= ICON_MIN * unit * unit ? best : null;
}

/** 열 left~right의 주황 글자가 '명'인지. 다른 단위(성적 Pt 등)면 팬 수가 아니다 */
function isPeople(img: RgbaImage, left: number, right: number): boolean {
  const ink = (x: number, y: number) => {
    const i = (y * img.width + x) * 4;
    // 줄어들며 옅어진 획도 조금 센다: 밝기가 흰 바탕(255)과 주황(131) 사이에서 어디인지
    const l = luma([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!]);
    return Math.min(1, Math.max(0, (255 - l) / 116));
  };
  const rows: number[] = [];
  for (let y = Math.round(LINES.lower[0] * img.height); y < LINES.lower[1] * img.height; y++)
    for (let x = left; x <= right; x++)
      if (ink(x, y) >= 0.5) {
        rows.push(y);
        break;
      }
  const [top, bottom] = [rows[0], rows.at(-1)];
  if (top === undefined || bottom === undefined) return false;
  let error = 0;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      let sum = 0;
      for (let v = 0; v < 4; v++)
        for (let u = 0; u < 4; u++)
          sum += ink(
            left + Math.floor(((c + (u + 0.5) / 4) * (right - left + 1)) / 8),
            top + Math.floor(((r + (v + 0.5) / 4) * (bottom - top + 1)) / 8),
          );
      error += Math.abs(sum / 16 - parseInt(UNIT_SHAPE[r * 8 + c]!, 16) / 15);
    }
  return error / 64 <= UNIT_ERROR;
}

/** 사람 그림 오른쪽의 "3,752명"에서 숫자. 자릿수가 폭과 맞지 않으면 null */
function readFans(img: RgbaImage, iconRight: number, unit: number): number | null {
  const from = iconRight + 1;
  const top = Math.round(LINES.lower[0] * img.height);
  const height = Math.round(LINES.lower[1] * img.height) - top;
  /** 주황 글자가 있는 열 */
  const inked = Array.from({ length: img.width - from }, (_, k) => {
    for (let y = top; y < top + height; y++) {
      const i = (y * img.width + from + k) * 4;
      if (isOrange([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!])) return true;
    }
    return false;
  });
  // 맨 끝에 이어진 열이 '명'이다. 앞의 숫자와 붙어 보이면 폭이 넘는다
  const end = inked.lastIndexOf(true);
  let last = inked.lastIndexOf(false, end) + 1;
  // 흐리면 'ㅁ'의 세로획 사이가 끊긴다: 폭이 모자라면 앞의 열까지 합쳐 본다. '명'인지는 모양으로 확인한다
  while (end >= 0 && last > 0 && (end + 1 - last) / unit < UNIT_WIDTH[0]) {
    const before = inked.lastIndexOf(true, last - 1);
    if (before < 0) break;
    last = inked.lastIndexOf(false, before) + 1;
  }
  const width = (end + 1 - last) / unit;
  const first = inked.indexOf(true);
  if (end < 0 || first >= last || width < UNIT_WIDTH[0] || width > UNIT_WIDTH[1]) return null;
  if (!isPeople(img, from + last, from + end)) return null;
  const data = new Uint8ClampedArray(inked.length * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    const at = ((top + y) * img.width + from) * 4;
    data.set(img.data.subarray(at, at + last * 4), y * inked.length * 4);
  }
  const { text, sure } = readDigits(binarizeForOcr({ width: inked.length, height, data }), {
    small: true,
  });
  if (!sure) return null;
  // 흐린 숫자 하나가 통째로 빠져도 나머지는 또렷할 수 있다(3,752 → 752)
  const span = inked.lastIndexOf(true, last - 1) + 1 - first;
  const commas = Math.floor((text.length - 1) / 3);
  const want = (text.length * DIGIT_PITCH + commas * COMMA_PITCH) * unit;
  return Math.abs(span - want) <= DIGIT_PITCH * unit * 0.5 ? Number(text) : null;
}

type Line = Pick<HudGoal, 'status' | 'fansLeft'>;
const UNKNOWN: Line = { status: null, fansLeft: null };

function readLower(img: RgbaImage, unit: number): Line {
  const icon = findIcon(img, unit);
  const orange = find(img, LINES.lower, isOrange);
  if (icon)
    return orange.right > icon.right
      ? { status: 'short', fansLeft: readFans(img, icon.right, unit) }
      : UNKNOWN;
  // 다른 말이 함께 적혀 있으면 아는 문구가 아니다
  const ink = find(img, LINES.lower, isInk);
  if (!orange.count || ink.left < orange.left - unit * 0.01) return UNKNOWN;
  const width = (orange.right + 1 - orange.left) / unit;
  const is = ([lo, hi]: readonly [number, number]) => width >= lo && width <= hi;
  const status = is(DONE_WIDTH) ? 'done' : is(ENTRY_WIDTH) ? 'entry' : null;
  return { status, fansLeft: null };
}

const complete = (g: HudGoal | undefined): boolean =>
  !!g?.text && !!g.status && (g.status !== 'short' || g.fansLeft !== null);

/**
 * 목표 칸을 본다. 가려졌거나 목표 칸이 보이지 않으면 undefined. mayRead가 false면 처음 보는 글자를 읽지 않고 undefined를
 * 돌려준다(다음에 읽는다)
 */
export function createGoalReader() {
  let last: { sig: Uint8Array; goal: HudGoal | undefined; tries: number } | null = null;
  return async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    mayRead: boolean,
  ): Promise<HudGoal | undefined> => {
    const rect = region(frame, 'goal');
    if (!rect || covered(frame, rect, 0)) return undefined;
    const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
    const sig = regionSignature(img, 64, 12);
    const same = !!last && signatureMaxDiff(sig, last.sig) <= CHANGED;
    if (same && (complete(last!.goal) || last!.tries >= MAX_TRIES)) return last!.goal;
    const tries = same ? last!.tries + 1 : 1;
    const unit = img.width / REGION_WIDTH;
    const white = find(img, [0.1, 0.9], (c) => Math.min(...c) >= 225).count;
    const lines = [TOP_ONLY, BOTTOM_ONLY].map((r) => find(img, r, isInk).count > 0);
    const [upper, lower] = lines;
    let goal: HudGoal | undefined;
    // 아래에만 글자가 있으면 넘어가는 중이다
    if (white >= img.width * img.height * 0.8 * WHITE_MIN && (upper || !lower)) {
      const [top, bottom] = upper ? LINES.upper : LINES.single;
      const line: Rect = {
        ...rect,
        y: rect.y + rect.height * top,
        height: rect.height * (bottom - top),
      };
      // 그림이 그대로면 읽은 글자를 그대로 쓴다: 다시 보는 것은 색과 모양뿐이다
      let text = same ? (last!.goal?.text ?? null) : null;
      if (!text) {
        if (!mayRead) return undefined;
        text = (await readRegion(frame, ctx, line)).text;
      }
      const state: Line = lower
        ? readLower(img, unit)
        : upper
          ? UNKNOWN
          : { status: text ? 'none' : null, fansLeft: null };
      if (text || state.status) goal = { text, ...state };
    }
    last = { sig, goal, tries };
    ctx.debug?.(
      `UmaCapture goal text_len=${goal?.text?.length ?? 'n'} status=${goal?.status ?? 'n'} fans=${goal?.fansLeft ?? 'n'}`,
    );
    return goal;
  };
}
