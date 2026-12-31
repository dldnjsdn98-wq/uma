/**
 * 시나리오 '무인도'의 훈련 메뉴 칸(TRN-13 3단계): 건설 Pt 상승량, 다음 건설까지 남은 Pt, 평가회까지 남은 턴.
 * 건설 계획 표는 화면 왼쪽 끝에, 평가회 칸은 게임 열에 붙는다. 단위는 게임 열 폭(태블릿·펼친 폴드 실측)
 */
import type { IslandMain, IslandSpecial, TrainingIsland } from '@uma/schema/capture';
import {
  binarizeForOcr,
  colorDistance,
  readDigits,
  readGains,
  readWhiteDigit,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { hasMark, near, Patch, type Color } from './training-partners.ts';
import { covered } from './training-region.ts';

type Box = readonly [x: number, y: number, width: number, height: number];
/** '건설 계획' 머리글의 주황 */
const HEADER: Box = [0.03, 0.421, 0.13, 0.019];
const HEADER_COLOR = [217, 116, 61] as const;
const HEADER_PARTS = 8;
/** '앞으로 n pt' 줄의 글자 위쪽 여백. 첫 섬 특훈권까지는 파랑, 계획 완성까지는 분홍이다 */
const LEFT_BAR: Box = [0.04, 0.982, 0.14, 0.005];
const GOAL_COLORS = [
  { goal: 'ticket', color: [62, 55, 195] },
  { goal: 'plan', color: [217, 2, 166] },
] as const;
/** 이미 채웠을 때 그 자리에 뜨는 '계획 달성!' */
const DONE: Box = [0.05, 0.981, 0.12, 0.028];
/** 노랑~주황 바탕과 글자(rgb(255, 189~217, 24~154)) */
const isGold = (r: number, g: number, b: number) =>
  r >= 240 && g >= 150 && g <= 235 && b <= 195 && r - b >= 55;
/**
 * 그 금색이 차지하는 비율. 채운 화면은 0.46(거칠게 압축되면 0.32)이고 채우지 않은 화면은 0이다. 줄이는 방법에 따라 달라지므로
 * 넉넉히 둔다(D202)
 */
const DONE_MIN = 0.2;
/** 머리글과 파랑·분홍 줄의 색이 차지하는 비율 */
const COLOR_MIN = 0.4;
const GAIN: Box = [0.2, 0.922, 0.14, 0.062];
const GAIN_DIGIT = 0.028;
const LEFT: Box = [0.106, 0.9825, 0.0665, 0.0275];
/** 위의 '앞으로 n pt' 줄 전체 */
const PLAN_LINE: Box = [0.04, 0.981, 0.14, 0.029];
/** '평가회까지' 아래의 숫자. 게임 열 왼쪽에서 */
const EVAL: Box = [0.042, 0.2135, 0.08, 0.034];

/** 무인도의 메뉴에서 읽는 자리. 건설 계획 표의 머리글, 아래쪽의 건설 Pt 줄, 평가회까지, 합숙이 아니면 [섬 특훈] 단추와 배지 */
export function islandAreas({ info: { area } }: AnalyzedFrame, camp: boolean): Rect[] {
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const column = area.x + (area.width - unit) / 2;
  const at = ([x, y, width, height]: Box, left = area.x): Rect => ({
    x: left + x * unit,
    y: area.y + y * unit,
    width: width * unit,
    height: height * unit,
  });
  const { x, up, half } = SPECIAL;
  const special: Rect = {
    x: column + (x - half) * unit,
    y: area.y + area.height - (up - FRIENDS.digit.y) * unit,
    width: 2 * half * unit,
    height: (half - FRIENDS.digit.y) * unit,
  };
  return [
    at(HEADER),
    at([PLAN_LINE[0], GAIN[1], GAIN[0] + GAIN[2] - PLAN_LINE[0], LEFT[1] + LEFT[3] - GAIN[1]]),
    at(EVAL, column),
    ...(camp ? [] : [special]),
  ];
}

/**
 * 글자가 칸의 위나 아래 끝에 닿았는지(둘레의 흰 여백 8px은 뺀다). 다른 것에 걸쳐 잘린 숫자는 빠지고 나머지만 또렷하게 읽힌다
 * (178 → 17)
 */
function touchesEdge({ data, width, height }: RgbaImage): boolean {
  for (const y of [8, height - 9])
    for (let x = 8; x < width - 8; x++) if (data[(y * width + x) * 4]! < 128) return true;
  return false;
}

/** 화면 위에서 잰 칸을 읽는 도우미 */
function islandCells(frame: AnalyzedFrame, ctx: RecognizerContext) {
  const { area, id } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const at = ([x, y, width, height]: Box, left = area.x): Rect => ({
    x: left + x * unit,
    y: area.y + y * unit,
    width: width * unit,
    height: height * unit,
  });
  const crop = async (r: Rect) => (covered(frame, r, 0) ? null : ctx.analyzer.crop(id, r, 4096));
  /** 흰 글자가 섞여 있어 평균이 아니라 비율로 본다 */
  const share = async (
    box: Box,
    test: (r: number, g: number, b: number) => boolean,
    min = COLOR_MIN,
  ) => {
    const { data } = (await crop(at(box))) ?? { data: [] };
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (test(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    return n * 4 > data.length * min;
  };
  const digits = async (r: Rect) => {
    const img = await crop(r);
    if (!img) return null;
    const bin = binarizeForOcr(img);
    const read = readDigits(bin);
    if (!read.sure || touchesEdge(bin)) return null;
    // 흐린 글자 하나가 칸 끝에 닿으면 그 글자만 빠지고 나머지가 또렷할 수 있다(91 → 1). 조금 다르게 잘라도 같아야 한다
    const pad = unit * 0.002;
    const wider = await crop({ ...r, y: r.y - pad, height: r.height + 2 * pad });
    const again = wider && readDigits(binarizeForOcr(wider));
    return again?.sure && again.text === read.text ? Number(read.text) : null;
  };
  return { unit, at, crop, share, digits };
}

/** 건설 계획 표 아래의 '앞으로 n pt' 또는 '계획 달성!'. 표가 없거나 가려졌으면 null */
async function readPlan(
  frame: AnalyzedFrame,
  { at, share, digits }: ReturnType<typeof islandCells>,
): Promise<
  (Pick<TrainingIsland, 'left'> & Required<Pick<TrainingIsland, 'goal' | 'done'>>) | null
> {
  const isColor = (box: Box, color: readonly number[]) =>
    share(box, (...c) => colorDistance(c, color) <= 30);
  /** 버블은 왼쪽 가장자리에 붙어 머리글의 앞부분을 자주 덮는다(D202): 보이는 조각으로만 본다 */
  const hasHeader = async () => {
    const [x, y, width, height] = HEADER;
    const w = width / HEADER_PARTS;
    let seen = 0;
    let hits = 0;
    for (let k = 0; k < HEADER_PARTS; k++) {
      const part: Box = [x + k * w, y, w, height];
      if (covered(frame, at(part), 0)) continue;
      seen++;
      if (await isColor(part, HEADER_COLOR)) hits++;
    }
    return seen >= 2 && hits > seen / 2;
  };
  let goal: TrainingIsland['goal'] = null;
  for (const g of GOAL_COLORS) if (!goal && (await isColor(LEFT_BAR, g.color))) goal = g.goal;
  if (goal) return { left: await digits(at(LEFT)), goal, done: false };
  if (!(await hasHeader())) return null;
  const done = (await share(DONE, isGold, DONE_MIN)) || null;
  return { left: done ? null : await digits(at(LEFT)), goal: null, done };
}

/** 훈련 메뉴의 무인도 칸. 건설 계획 표가 없거나 가려졌으면 null */
export async function readIsland(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<TrainingIsland | null> {
  const cells = islandCells(frame, ctx);
  const plan = await readPlan(frame, cells);
  if (!plan) return null;
  const { unit, at, crop, digits } = cells;
  const { area } = frame.info;
  const gainImg = await crop(at(GAIN));
  const gains = gainImg ? readGains(gainImg, GAIN_DIGIT * unit) : [];
  return {
    ...plan,
    gain: gains.length === 1 ? gains[0]!.value : null,
    evalTurns: await digits(at(EVAL, area.x + (area.width - unit) / 2)),
  };
}

/**
 * 육성 메인의 [레이스] 단추 왼쪽 위에 뜨는 건설 Pt("+21"). x는 숫자의 가운데(열 왼쪽에서), up은 화면 아래 끝에서. 레이스만 할 수
 * 있는 날에는 단추가 가운데로 온다(태블릿 실측)
 */
const RACE_GAIN = [
  { x: 0.7595, up: 0.234 },
  { x: 0.333, up: 0.2555 },
] as const;
/**
 * 숫자를 찾는 칸과 숫자의 높이. 오른쪽에는 단추 그림의 노란 표지판이 바로 붙어 있다. 숫자는 아이콘의 가운데에 맞춰 놓이므로,
 * 가운데에서 slack보다 벗어났으면 한 자리가 잘린 것이다
 */
const RACE_CELL = { left: 0.0475, right: 0.0345, height: 0.036, digit: 0.021, slack: 0.006 };

const raceCells = ({ info: { area } }: AnalyzedFrame) => {
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const { left, right, height } = RACE_CELL;
  return RACE_GAIN.map(({ x, up }) => {
    const centre = area.x + (area.width - unit) / 2 + x * unit;
    const rect: Rect = {
      x: centre - left * unit,
      y: area.y + area.height - (up + height / 2) * unit,
      width: (left + right) * unit,
      height: height * unit,
    };
    return { centre, rect, unit };
  });
};

/** 육성 메인에서 읽는 무인도의 자리: '앞으로 n pt' 줄과 [레이스] 단추의 숫자 */
export function islandMainAreas(frame: AnalyzedFrame): Rect[] {
  const { area } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const [x, y, width, height] = PLAN_LINE;
  return [
    { x: area.x + x * unit, y: area.y + y * unit, width: width * unit, height: height * unit },
    ...raceCells(frame).map((c) => c.rect),
  ];
}

/** 육성 메인의 건설 Pt(D385). 무인도가 아니거나 계획 줄이 가려졌으면 null */
export async function readIslandMain(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<IslandMain | null> {
  const cells = islandCells(frame, ctx);
  const plan = await readPlan(frame, cells);
  if (!plan || plan.done === null) return null;
  let raceGain: number | null = null;
  for (const { centre, rect, unit } of raceCells(frame)) {
    const img = await cells.crop(rect);
    const found = img ? readGains(img, RACE_CELL.digit * unit) : [];
    const off = found.length === 1 ? rect.x + found[0]!.x - centre : Infinity;
    if (Math.abs(off) <= RACE_CELL.slack * unit) raceGain ??= found[0]!.value;
  }
  return { left: plan.left, goal: plan.goal, done: plan.done, raceGain };
}

/** 메인의 건설 Pt를 이어서 본다. 이어진 두 번이 같아야 내고, 이번 턴에 읽은 것은 가려져도 둔다 */
export function createIslandMainReader() {
  let turn = '';
  let last: IslandMain | null = null;
  let known: IslandMain | null = null;
  return async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    /** 턴마다 다른 값 */
    now: string,
  ): Promise<IslandMain | null> => {
    if (now !== turn) {
      turn = now;
      last = known = null;
    }
    const read = await readIslandMain(frame, ctx);
    if (!read) return known;
    const same = (a: IslandMain | null) => a?.goal === read.goal && a.done === read.done;
    if (last && same(last)) {
      const keep = same(known) ? known : null;
      const agreed = (k: 'left' | 'raceGain') =>
        read[k] !== null && read[k] === last![k] ? read[k] : (keep?.[k] ?? null);
      known = { ...read, left: agreed('left'), raceGain: agreed('raceGain') };
    }
    last = read;
    return known;
  };
}

/** [섬 특훈] 단추의 가운데(열 왼쪽에서, 화면 아래 끝에서)와 단추의 반 폭. 훈련 단추 다섯의 다음 자리다 */
export const SPECIAL = { x: 0.9055, up: 0.285, half: 0.075 };
/** 단추 안에서 그림의 색이 고른 자리 */
const SPECIAL_AT = [
  [-0.045, 0.015],
  [0.05, 0.005],
  [0.05, -0.02],
  [-0.05, 0.03],
  [0.055, 0.03],
  [0, -0.06],
  [-0.02, -0.06],
] as const;
/** 상태마다 그 자리들의 색(태블릿 실측). 캡처마다 3 안팎으로만 다르다 */
const SPECIAL_COLORS: Readonly<Record<IslandSpecial['state'], readonly Color[]>> = {
  ready: [
    [52, 162, 233],
    [86, 204, 249],
    [128, 226, 251],
    [57, 148, 224],
    [47, 165, 232],
    [150, 221, 65],
    [122, 184, 196],
  ],
  none: [
    [36, 113, 162],
    [59, 143, 174],
    [90, 158, 176],
    [39, 103, 155],
    [33, 115, 163],
    [104, 155, 45],
    [86, 128, 138],
  ],
  locked: [
    [85, 85, 85],
    [112, 112, 112],
    [131, 131, 131],
    [80, 80, 80],
    [107, 107, 107],
    [127, 127, 127],
    [130, 130, 130],
  ],
};
/** `!`의 가운데(단추 가운데에서) */
const SPECIAL_MARK = { x: 0.054, y: -0.059 };
/** `우정 n명` 배지: 양 끝의 바탕색과 자리, 숫자를 찾는 칸과 숫자의 높이. 위아래로 몇 픽셀 움직인다 */
const FRIENDS = {
  left: { x: -0.06, y: -0.105, color: [252, 174, 240] },
  right: { x: 0.0675, y: -0.105, color: [115, 245, 182] },
  digit: { x: -0.001, y: -0.14, width: 0.035, height: 0.062, min: 0.028, max: 0.042 },
} as const;

/** 채널마다 이만큼까지. 밝은 바닥은 분홍과 50쯤 떨어져 있다 */
const FRIENDS_TOLERANCE = 35;

/** 한 프레임에서 본 [섬 특훈] 단추. badge = 배지의 숫자, 'absent' = 배지가 안 보임, null = 모름 */
export interface SpecialRead {
  state: IslandSpecial['state'];
  badge: number | 'absent' | null;
  hint: boolean | null;
}

/** [섬 특훈] 단추. 다른 시나리오이거나, 가려졌거나, 어느 상태와도 닮지 않았으면 null */
export async function readSpecial(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<SpecialRead | null> {
  const { area, id } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const x = area.x + (area.width - unit) / 2 + SPECIAL.x * unit;
  const y = area.y + area.height - SPECIAL.up * unit;
  const half = SPECIAL.half * unit;
  const button: Rect = { x: x - half, y: y - half, width: half * 2, height: half * 2 };
  if (covered(frame, button, 0)) return null;
  const all: Rect = { ...button, y: y - 0.145 * unit, height: 0.145 * unit + half };
  const patch = new Patch(await ctx.analyzer.crop(id, all, 4096), all);
  const seen = SPECIAL_AT.map(([dx, dy]) => patch.color(x + dx * unit, y + dy * unit));
  const state = (['ready', 'none', 'locked'] as const).find(
    (k) => seen.filter((c, i) => near(c, SPECIAL_COLORS[k][i]!, 24)).length >= 6,
  );
  if (!state) return null;
  // 특훈권이 없으면 배지와 `!`를 보여 주지 않는다
  if (state !== 'ready') return { state, badge: null, hint: null };
  const hint = hasMark(frame, patch, x + SPECIAL_MARK.x * unit, y + SPECIAL_MARK.y * unit, unit);
  const { left, right, digit } = FRIENDS;
  const above: Rect = { ...all, height: button.y - all.y };
  if (covered(frame, above, 0)) return { state, badge: null, hint };
  const ends = [left, right].filter((p) =>
    near(patch.color(x + p.x * unit, y + p.y * unit), p.color, FRIENDS_TOLERANCE),
  ).length;
  const cell: Rect = {
    x: x + digit.x * unit,
    y: y + digit.y * unit,
    width: digit.width * unit,
    height: digit.height * unit,
  };
  const img = await ctx.analyzer.crop(id, cell, 4096);
  if (ends) {
    const number = readWhiteDigit(img, digit.min * unit, digit.max * unit);
    return { state, badge: number || null, hint };
  }
  // 양 끝이 반짝임에 가렸을 수 있다: 숫자 둘레의 파랑·보라까지 없어야 배지가 없는 것이다
  let blue = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
    if (b >= 150 && b - Math.min(r, g) >= 80) blue++;
  }
  return { state, badge: blue * 4 < img.data.length * 0.05 ? 'absent' : null, hint };
}
