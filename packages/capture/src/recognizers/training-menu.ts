/**
 * 훈련 메뉴 읽기(T21 2단계): 고른 훈련, 상승량, 실패율. 게임은 고른 훈련 하나의 값만 보여 준다.
 * 글자 인식 엔진 없이 색과 모양으로만 읽는다. 자리는 HUD 스탯 칸과 게임 열 폭에서 구한다(태블릿·폴드 실측).
 */
import { sameFace } from '@uma/core';
import {
  TRAINING_STATS,
  type IslandSpecial,
  type RecognitionEvent,
  type TrainingPartner,
} from '@uma/schema/capture';
import { binarizeForOcr, readDigits, readGains, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { roomOf } from './training-caps.ts';
import {
  islandAreas,
  readIsland,
  readSpecial,
  SPECIAL,
  type SpecialRead,
} from './training-island.ts';
import {
  faceColumn,
  newRing,
  readButtonMarks,
  readPartners,
  sameFaces,
  seenMark,
  watchRing,
  type Ring,
} from './training-partners.ts';
import { attempt, covered, region, shownZeros } from './training-region.ts';
import { createSpecialReader } from './training-special.ts';
import { noteMenu } from './training-spots.ts';
import { turnAt } from './training-turn.ts';

/** 게임 열의 왼쪽 끝과 폭, 화면 아래 끝. 메뉴의 단추들은 이 폭에 비례하고 아래에서부터 놓인다 */
function column(frame: AnalyzedFrame) {
  const a = frame.info.area;
  const unit = Math.min(a.width, (a.height * 9) / 16);
  return { left: a.x + (a.width - unit) / 2, bottom: a.y + a.height, unit, area: a };
}

/**
 * 훈련 메뉴의 왼쪽 아래 '돌아간다' 단추에서 보는 자리. 단위는 게임 열 폭, y는 화면 아래 끝에서 잰다(태블릿·폴드 실측).
 * 글자 위아래의 흰 바탕과 가운데의 갈색 글자를 함께 본다: 흰 바탕만으로는 밝은 배경과 구별되지 않는다
 */
const BACK_BUTTON = { x: 0.07, width: 0.1, white: [0.093, 0.027], text: 0.058, height: 0.012 };

/**
 * 훈련 메뉴인지. 'in'·'out' = '돌아간다' 단추로 앎. 우리 오버레이가 그 자리를 덮었으면 고른 훈련의 '결정' 화살표로 본다(D230):
 * 화살표가 있으면 'in', 화살표가 뜨는 줄이 다 보이는데 없으면 'gone'(훈련을 바꿔 누르는 순간일 수도 있어 이어지는지 봐야
 * 한다, D235), 그 줄까지 덮였으면 null
 */
export async function menuState(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<'in' | 'out' | 'gone' | null> {
  const a = frame.info.area;
  const unit = Math.min(a.width, (a.height * 9) / 16);
  const strip = (up: number): Rect => ({
    x: a.x + BACK_BUTTON.x * unit,
    y: a.y + a.height - (up + BACK_BUTTON.height) * unit,
    width: BACK_BUTTON.width * unit,
    height: BACK_BUTTON.height * unit,
  });
  const share = async (up: number, test: (r: number, g: number, b: number) => boolean) => {
    const { data } = await ctx.analyzer.crop(frame.info.id, strip(up), 400);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (test(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    return n / (data.length / 4);
  };
  const { white, text } = BACK_BUTTON;
  if ([...white, text].some((up) => covered(frame, strip(up)))) return anyConfirm(frame, ctx);
  for (const up of white)
    if ((await share(up, (r, g, b) => Math.min(r, g, b) >= 220)) < 0.9) return 'out';
  const brown = await share(text, (r, g, b) => r < 190 && r - b >= 40 && g < r);
  return brown >= 0.1 && brown <= 0.7 ? 'in' : 'out';
}

/** 화살표가 이만큼(프레임) 이어서 없어야 메뉴를 나온 것이다 */
const GONE_FRAMES = 3;

/** 훈련 메뉴 안에 있는지를 프레임마다 이어서 본다. 모르는 동안은 앞의 판단을 두고, 다른 화면을 거치면 지운다(D231) */
export function createMenuWatch() {
  let inside = false;
  let gone = 0;
  return async (frame: AnalyzedFrame, ctx: RecognizerContext): Promise<boolean> => {
    if (frame.kindChanged) {
      inside = false;
      gone = 0;
    }
    const state = await menuState(frame, ctx);
    gone = state === 'gone' ? gone + 1 : 0;
    if (state === 'in') inside = true;
    else if (state === 'out' || gone >= GONE_FRAMES) inside = false;
    return inside;
  };
}

/** 훈련 단추 다섯의 배치. 첫 단추의 가운데와 간격(열 폭 대비) */
interface MenuLayout {
  first: number;
  pitch: number;
  /** 말풍선의 숫자 자리: 단추 가운데에서 오른쪽으로, 화면 아래 끝에서 위로 */
  fail: { from: number; up: number };
  camp: boolean;
}
/**
 * 보통 메뉴와 무인도의 섬 합숙(D203). 합숙의 단추는 네모이고 간격이 넓다. 맞는 배치에서는 '결정' 화살표가 자리의 0.44 이상을
 * 채우고 다른 배치에서는 0.23 이하다
 */
const LAYOUTS: readonly MenuLayout[] = [
  { first: 0.093, pitch: 0.1625, fail: { from: -0.01, up: 0.442 }, camp: false },
  { first: 0.1454, pitch: 0.177, fail: { from: 0, up: 0.461 }, camp: true },
];
/** 고른 단추 아래의 노란 '결정' 화살표 자리: 가운데에서 좌우, 아래 끝에서의 높이 */
const CONFIRM = { half: 0.05, up: 0.17, height: 0.09 };
/** '결정' 화살표의 노랑 */
const isConfirm = (r: number, g: number, b: number) => r >= 225 && g >= 180 && b <= 110;
/**
 * 화살표가 뜨는 줄 전체에서, 화살표 하나의 폭 안에 노랑이 가장 많은 비율. 섬 특훈까지 메뉴는 모두 0.43 이상이고 육성 메인·
 * 훈련 장면·이벤트는 0.17 이하다. 그 사이면 모른다
 */
const CONFIRM_ROW = { x: 0.04, width: 0.92, on: 0.35, off: 0.22 };

async function anyConfirm(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<'in' | 'gone' | null> {
  // 줄의 일부가 덮였어도 고른 단추가 보이면 메뉴다
  if (await selectedButton(frame, ctx)) return 'in';
  const c = column(frame);
  const row: Rect = {
    x: c.left + CONFIRM_ROW.x * c.unit,
    y: c.bottom - (CONFIRM.up + CONFIRM.height) * c.unit,
    width: CONFIRM_ROW.width * c.unit,
    height: CONFIRM.height * c.unit,
  };
  if (covered(frame, row, 0)) return null;
  const { data, width, height } = await ctx.analyzer.crop(frame.info.id, row, 4096);
  const columns = Array.from({ length: width }, (_, x) => {
    let n = 0;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      if (isConfirm(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    }
    return n / height;
  });
  const span = Math.round((width * 2 * CONFIRM.half) / CONFIRM_ROW.width);
  let sum = 0;
  let best = 0;
  columns.forEach((v, x) => {
    sum += v - (columns[x - span] ?? 0);
    best = Math.max(best, sum / span);
  });
  return best >= CONFIRM_ROW.on ? 'in' : best <= CONFIRM_ROW.off ? 'gone' : null;
}

/** 고른 단추 위 말풍선에서 "실패율" 뒤의 숫자 자리 */
const FAIL_RATE = { width: 0.095, height: 0.04 };
/** 상승량이 뜨는 줄(스탯 칸 윗변 기준)과 숫자 높이 */
const GAIN_ROW = { above: 0.09, height: 0.08, digit: 0.032 };
/** 그 위 알약의 작은 추가 상승량(무인도의 시설, D371). 큰 숫자와 함께 더해진다 */
const EXTRA_ROW = { above: 0.142, height: 0.068, digit: 0.0265 };

const buttonX = (c: ReturnType<typeof column>, l: MenuLayout, i: number) =>
  c.left + (l.first + i * l.pitch) * c.unit;

/** 지금 메뉴의 배치와 고른 훈련(0~4) */
interface Selection {
  layout: MenuLayout;
  index: number;
}

/** 어느 배치에서도 '결정' 화살표를 못 찾으면 null */
async function selectedButton(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<Selection | null> {
  for (const layout of LAYOUTS) {
    const index = await confirmAt(frame, ctx, layout);
    if (index !== null) return { layout, index };
  }
  return null;
}

/** 가운데가 x인 단추 아래에서 '결정' 화살표의 노랑이 차지하는 비율. 덮였으면 null */
async function confirmShare(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  x: number,
): Promise<number | null> {
  const c = column(frame);
  const rect: Rect = {
    x: x - CONFIRM.half * c.unit,
    y: c.bottom - (CONFIRM.up + CONFIRM.height) * c.unit,
    width: 2 * CONFIRM.half * c.unit,
    height: CONFIRM.height * c.unit,
  };
  if (covered(frame, rect)) return null;
  const { data } = await ctx.analyzer.crop(frame.info.id, rect, 60);
  let n = 0;
  for (let k = 0; k < data.length; k += 4) if (isConfirm(data[k]!, data[k + 1]!, data[k + 2]!)) n++;
  return n / (data.length / 4);
}
/** 화살표가 뚜렷한 비율 */
const CONFIRM_ON = 0.3;

/** 지금 단추들의 배치. index가 null이면 [섬 특훈]을 골라 훈련 단추는 모두 내려와 있다 */
type Shown = Pick<Selection, 'layout'> & {
  index: number | null;
  /** 이 프레임에서 화살표를 보고 안 것인지. 아니면 덮여서 앞의 것을 이어 쓴다 */
  seen: boolean;
};

/**
 * 고른 훈련을 못 찾았을 때 단추들이 어디 있는지(T26). 우리 창이 화살표 자리를 덮었으면 앞에 본 그대로 두고, 다 보이는데
 * 없으면 바뀌는 중이라 모른다. 섬 특훈의 화살표 자리가 보이는데 없으면 앞이 섬 특훈이었어도 이제 아니다
 */
async function buttonsWithout(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  before: Shown | null,
): Promise<Shown | null> {
  const c = column(frame);
  const special = await confirmShare(frame, ctx, c.left + SPECIAL.x * c.unit);
  if (special !== null && special >= CONFIRM_ON)
    return { layout: LAYOUTS[0]!, index: null, seen: true };
  if (special !== null && before?.index === null) return null;
  const row: Rect = {
    x: c.left,
    y: c.bottom - (CONFIRM.up + CONFIRM.height) * c.unit,
    width: c.unit,
    height: CONFIRM.height * c.unit,
  };
  return before && covered(frame, row, 0) ? { ...before, seen: false } : null;
}

/** 그 배치에서 고른 훈련(0~4). '결정' 화살표가 하나만 뚜렷하지 않으면 null */
async function confirmAt(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  layout: MenuLayout,
): Promise<number | null> {
  const c = column(frame);
  const share: number[] = [];
  for (let i = 0; i < TRAINING_STATS.length; i++) {
    const found = await confirmShare(frame, ctx, buttonX(c, layout, i));
    if (found === null) return null;
    share.push(found);
  }
  const best = share.indexOf(Math.max(...share));
  const rest = Math.max(...share.filter((_, i) => i !== best));
  return share[best]! >= CONFIRM_ON && rest <= share[best]! / 2 ? best : null;
}

/** 스탯 다섯 칸과 스킬 Pt의 큰 숫자와 작은 추가분. 칸이 덮였거나 못 읽었으면 null, 표시가 없으면 0 */
interface GainCells {
  main: (number | null)[];
  extra: (number | null)[];
  /** 큰 숫자가 화면에 떴는지. 상한에 닿은 스탯은 `+0`이 떠서, 표시가 없는 0과 다르다(D496) */
  shown: boolean[];
}

async function gainCells(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<GainCells | null> {
  const s0 = region(frame, 'stat0');
  const s1 = region(frame, 'stat1');
  const pt = region(frame, 'pt');
  if (!s0 || !s1 || !pt) return null;
  const { unit, area } = column(frame);
  const pitch = s1.x - s0.x;
  const centres = [0, 1, 2, 3, 4].map((i) => s0.x + (0.09 + i) * pitch);
  centres.push(pt.x + pt.width / 2);
  const left = Math.max(area.x, s0.x - 0.45 * pitch);
  const right = Math.min(area.x + area.width, pt.x + pt.width + 0.05 * pitch);
  const read = async (at: typeof GAIN_ROW) => {
    const row: Rect = {
      x: Math.round(left),
      y: Math.round(s0.y - at.above * unit),
      width: Math.round(right - left),
      height: Math.round(at.height * unit),
    };
    const img = await ctx.analyzer.crop(frame.info.id, row, 4096);
    const found = readGains(img, at.digit * unit);
    return centres.map((x) => {
      const cell = { x: x - pitch * 0.45, y: row.y, width: pitch * 0.9, height: row.height };
      if (covered(frame, cell)) return { value: null, shown: false };
      const here = found.filter((g) => Math.abs(row.x + g.x - x) < pitch * 0.4);
      const value = here.length ? (here.length === 1 ? here[0]!.value : null) : 0;
      return { value, shown: here.length > 0 };
    });
  };
  const main = await read(GAIN_ROW);
  const extra = await read(EXTRA_ROW);
  return {
    main: main.map((c) => c.value),
    extra: extra.map((c) => c.value),
    shown: main.map((c) => c.shown),
  };
}

/** 표를 셀 때 표시가 없는 칸. 화면에 뜬 `+0`과 나눈다 */
const ABSENT = -1;
/** 다른 값보다 이만큼 더 읽혀야 정해진 칸이다 */
const VOTE_LEAD = 2;

/**
 * 칸마다 읽은 값을 센다. 고른 훈련의 상승량은 바뀌지 않으므로, 낸 값은 다른 값이 더 여러 번 읽혀야 바꾼다: 못 읽은 칸이 남아
 * 거듭 읽는 동안 몇 프레임 튄 값이 추천을 오가게 했다(D497). 표시가 없던 칸은 숫자가 나타나기 전일 수 있어 바로 내준다
 */
function createCellVotes() {
  let counts: Map<number, number>[] = [];
  let held: (number | null)[] = [];
  let current: (number | null)[] = [];
  /** 숫자가 한 번이라도 나온 칸 */
  let seen: boolean[] = [];
  return {
    reset() {
      counts = [];
      held = [];
      current = [];
      seen = [];
    },
    /** 이번에 읽은 것을 세고, 지금 내야 할 값을 준다 */
    settle(now: readonly (number | null)[], shown: readonly boolean[]): (number | null)[] {
      current = now.map((value, i) => {
        const v = value === 0 && !shown[i] ? ABSENT : value;
        const count = (counts[i] ??= new Map<number, number>());
        // 숫자가 나타나기 전의 빈칸은 표로 남기지 않는다. 나온 뒤의 빈칸은 맞서는 표다
        if (v !== null && v !== ABSENT && !seen[i]) {
          seen[i] = true;
          count.clear();
        }
        if (v !== null) count.set(v, (count.get(v) ?? 0) + 1);
        const was = held[i] ?? null;
        if (v === null || was === null) return v ?? was;
        return was === ABSENT || count.get(v)! > (count.get(was) ?? 0) ? v : was;
      });
      return current.map((v) => (v === ABSENT ? 0 : v));
    },
    /** 모든 칸이 정해졌는지. 표가 갈린 채 마치면 먼저 잘못 낸 값을 고칠 수 없다 */
    sure: (): boolean =>
      current.every((value, i) => {
        if (value === null) return false;
        const rivals = [...counts[i]!].flatMap(([v, n]) => (v === value ? [] : [n]));
        return counts[i]!.get(value)! - Math.max(0, ...rivals) >= VOTE_LEAD;
      }),
    /** 지금 값을 냈다 */
    hold() {
      held = current;
    },
  };
}

/** 상승량이 뜨는 두 줄. 작은 추가분의 윗변부터 스탯 칸까지 */
function gainArea(frame: AnalyzedFrame): Rect | null {
  const s0 = region(frame, 'stat0');
  const pt = region(frame, 'pt');
  if (!s0 || !pt) return null;
  const { left, unit } = column(frame);
  const height = EXTRA_ROW.above * unit;
  return { x: left, y: s0.y - height, width: pt.x + pt.width - left, height };
}

/** 메뉴에서 읽는 자리: '돌아간다', 단추 다섯과 그 위아래(화살표, `!`, 실패율), 얼굴 줄, 상승량, 무인도의 칸 */
function menuAreas(
  frame: AnalyzedFrame,
  l: MenuLayout,
  island: boolean,
  /** [섬 특훈]을 골랐으면 얼굴 줄 대신 읽는 자리 */
  special: readonly Rect[] | null,
): Rect[] {
  const c = column(frame);
  const up = (from: number, to: number, x: number, width: number): Rect => ({
    x,
    y: c.bottom - to * c.unit,
    width,
    height: (to - from) * c.unit,
  });
  const reach = (l.pitch / 2) * c.unit;
  const first = buttonX(c, l, 0) - reach;
  const { x, width, white, height } = BACK_BUTTON;
  const gains = gainArea(frame);
  return [
    up(white[1]!, white[0]! + height, c.area.x + x * c.unit, width * c.unit),
    up(CONFIRM.up, l.fail.up + FAIL_RATE.height, first, buttonX(c, l, 4) + reach - first),
    ...(special ?? [faceColumn(frame).rect]),
    ...(gains ? [gains] : []),
    ...(island ? islandAreas(frame, l.camp) : []),
  ];
}

/** 우리 창이 이 자리들을 덮은 넓이(px²) */
const coveredArea = (frame: AnalyzedFrame, areas: readonly Rect[]): number =>
  areas.reduce(
    (sum, a) =>
      sum +
      (frame.info.occlusions ?? []).reduce((n, o) => {
        const w = Math.min(a.x + a.width, o.x + o.width) - Math.max(a.x, o.x);
        const h = Math.min(a.y + a.height, o.y + o.height) - Math.max(a.y, o.y);
        return n + (w > 0 && h > 0 ? w * h : 0);
      }, 0),
    0,
  );

/** 왼쪽 끝에 글자가 걸쳤는지: 두 자리 수의 앞자리가 잘리면 25를 5로 읽는다(둘레의 흰 여백 8px은 뺀다) */
function cutAtLeft({ data, width, height }: RgbaImage): boolean {
  for (let y = 0; y < height; y++)
    for (let x = 8; x < 10; x++) if (data[(y * width + x) * 4]! < 128) return true;
  return false;
}

async function failRate(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  { layout, index }: Selection,
): Promise<number | null> {
  const c = column(frame);
  const rect: Rect = {
    x: buttonX(c, layout, index) + layout.fail.from * c.unit,
    y: c.bottom - (layout.fail.up + FAIL_RATE.height) * c.unit,
    width: FAIL_RATE.width * c.unit,
    height: FAIL_RATE.height * c.unit,
  };
  if (covered(frame, rect)) return null;
  const bin = binarizeForOcr(await ctx.analyzer.crop(frame.info.id, rect, 4096));
  if (cutAtLeft(bin)) return null;
  const r = readDigits(bin, { percent: true });
  const value = r.sure ? Number(r.text) : null;
  return value !== null && value <= 100 ? value : null;
}

type MenuEvent = Extract<RecognitionEvent, { type: 'training-menu' }>;
type MenuRead = Pick<MenuEvent, 'gains' | 'skillPt' | 'failRate'>;

/** 추천(TRN-13)에 쓰는 선택 칸 */
type MenuExtras = Pick<
  MenuEvent,
  'partners' | 'hintButtons' | 'friendshipButtons' | 'island' | 'islandSpecial'
>;

async function menuExtras(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  { layout, index }: Selection,
): Promise<MenuExtras> {
  const c = column(frame);
  const partners = await readPartners(frame, ctx);
  const buttons = await readButtonMarks(
    frame,
    ctx,
    (i) => buttonX(c, layout, i),
    index,
    layout.camp,
  );
  const island = await readIsland(frame, ctx);
  return { ...(partners && { partners }), ...buttons, ...(island && { island }) };
}

const agreed = <T>(a: T | null, b: T | null): T | null => (a === b ? b : null);

/** [섬 특훈] 단추를 메뉴에 있는 동안 이어서 본다: 고른 훈련과 상관없다 */
function createSpecialWatch() {
  let last: SpecialRead | null = null;
  let known: IslandSpecial | null = null;
  let badge: number | null = null;
  /** 배지가 안 보인 것은 우정 테두리처럼 여러 번 본 뒤에 정한다 */
  let ring = newRing();
  return (now: SpecialRead | null, at: number): IslandSpecial | null => {
    // 가려졌거나 바뀌는 중이면 앞서 정한 것과 센 것을 둔다
    if (!now) return known;
    const before = last;
    last = now;
    const same = before?.state === now.state;
    if (!same) {
      badge = null;
      ring = newRing();
    }
    const shown = watchRing(ring, now.badge === null ? null : now.badge !== 'absent', at);
    // 이어진 두 프레임에서 같아야 한다
    if (!same) return known;
    if (typeof now.badge === 'number' && now.badge === before.badge) badge = now.badge;
    const was = known?.state === now.state ? known.hint : null;
    known =
      now.state === 'ready'
        ? {
            state: now.state,
            friends: badge ?? (shown === false ? 0 : null),
            hint: seenMark(was, seenMark(before.hint, now.hint)),
          }
        : { state: now.state, friends: null, hint: null };
    return known;
  };
}

/** 이어진 두 프레임에서 같은 것만 남긴다. 얼굴 수나 유형, 인물이 다르면 나타나는 중이다. 우정 테두리는 따로 센다(watchRing) */
function confirmed(a: MenuExtras, b: MenuExtras): MenuExtras {
  return {
    ...(sameFaces(a.partners, b.partners) && {
      partners: b.partners!.map(({ face, ...p }, i) => {
        const was = a.partners![i]!;
        const steady = p.bond === was.bond;
        // 나타나는 중인 얼굴은 두 프레임이 다르다
        const still = !!face && !!was.face && sameFace(was.face, face) === true;
        return {
          ...p,
          ...(still && { face }),
          bond: steady ? p.bond : null,
          band: steady ? p.band : null,
          hint: seenMark(was.hint, p.hint),
        };
      }),
    }),
    ...(a.hintButtons &&
      b.hintButtons && {
        hintButtons: b.hintButtons.map((v, i) => seenMark(a.hintButtons![i]!, v)),
      }),
    ...(b.friendshipButtons && { friendshipButtons: b.friendshipButtons }),
    ...(a.island &&
      b.island && {
        island: {
          gain: agreed(a.island.gain, b.island.gain),
          left: agreed(a.island.left, b.island.left),
          goal: agreed(a.island.goal ?? null, b.island.goal ?? null),
          done: agreed(a.island.done ?? null, b.island.done ?? null),
          evalTurns: agreed(a.island.evalTurns, b.island.evalTurns),
        },
      }),
  };
}

/** 새로 읽은 칸을 쓰고, 이번에 못 읽은 칸은 앞서 읽은 것을 둔다 */
const filled = <T extends object>(before: T | undefined, now: T): T =>
  before
    ? (Object.fromEntries(
        Object.entries(now).map(([k, v]) => [k, v ?? before[k as keyof T] ?? null]),
      ) as T)
    : now;

const faceOf = (before: TrainingPartner, now: TrainingPartner) => {
  const face = before.face ?? now.face;
  return face ? { face } : {};
};

/** 같은 훈련을 고른 동안 확인한 선택 칸을 모은다 */
function merged(before: MenuExtras, now: MenuExtras): MenuExtras {
  const partners = !now.partners
    ? before.partners
    : sameFaces(before.partners, now.partners)
      ? now.partners.map((p, i) => ({
          // 서명은 프레임마다 조금씩 달라 처음 것을 둔다: 같은 값을 다시 내지 않게
          ...filled(before.partners![i]!, { ...p, ...faceOf(before.partners![i]!, p) }),
          hint: seenMark(before.partners![i]!.hint, p.hint),
        }))
      : now.partners;
  const hintButtons =
    now.hintButtons?.map((v, i) => seenMark(before.hintButtons?.[i] ?? null, v)) ??
    before.hintButtons;
  const friendshipButtons = now.friendshipButtons ?? before.friendshipButtons;
  const islandSpecial = now.islandSpecial ?? before.islandSpecial;
  // '앞으로 n pt'와 '계획 달성!'은 함께 있을 수 없다: 서로 다르게 읽히면 앞의 것을 섞지 않는다
  const { island: was } = before;
  const swapped =
    !!was && now.island?.done != null && was.done != null && was.done !== now.island.done;
  const island = now.island ? filled(swapped ? undefined : was, now.island) : was;
  return {
    ...(partners && { partners }),
    ...(hintButtons && { hintButtons }),
    ...(friendshipButtons && { friendshipButtons }),
    ...(island && { island }),
    ...(islandSpecial && { islandSpecial }),
  };
}

/** 모르는 칸이 남았는지. 가려져 아예 없는 칸은 창을 치우면 읽을 수 있다 */
function unsure(
  { partners, hintButtons, friendshipButtons, island, islandSpecial }: MenuExtras,
  /** 섬 합숙에는 [섬 특훈] 단추가 없다 */
  camp: boolean,
): boolean {
  const { left: _left, goal: _goal, ...rest } = island ?? {};
  return (
    !partners ||
    partners.some((p) => Object.values(p).includes(null)) ||
    [...(hintButtons ?? [null]), ...(friendshipButtons ?? [null])].includes(null) ||
    Object.values(rest).includes(null) ||
    (!!island && !camp && !islandSpecial) ||
    (islandSpecial?.state === 'ready' &&
      (islandSpecial.friends === null || islandSpecial.hint === null)) ||
    (island?.done === false && (island.left === null || island.goal === null))
  );
}

/** 진단 로그 한 줄: 우정 단추, `!`, 얼굴 수, 무인도 칸. 숫자와 정해진 낱말만 적는다 */
function extrasLine({
  partners,
  hintButtons,
  friendshipButtons,
  island,
  islandSpecial,
}: MenuExtras): string {
  const bits = (xs?: (boolean | null)[]) =>
    xs?.map((v) => (v === null ? 'n' : v ? '1' : '0')).join('') ?? '-';
  const n = (v: number | string | boolean | null | undefined) =>
    v === null || v === undefined ? 'n' : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  const faces = partners?.map(
    (p) => `${p.npc ?? n(p.type)}/${n(p.band)}/${n(p.bond)}/${n(p.friendship)}`,
  );
  const isle = island
    ? `gain=${n(island.gain)} left=${n(island.left)} goal=${n(island.goal)} done=${n(island.done)} eval=${n(island.evalTurns)}`
    : 'island=-';
  return `ring=${bits(friendshipButtons)} hint=${bits(hintButtons)} faces=${partners?.length ?? '-'}${faces?.length ? ` [${faces.join(' ')}]` : ''} ${isle}${islandSpecial ? ` special=${islandSpecial.state}/${n(islandSpecial.friends)}/${n(islandSpecial.hint)}` : ''}`;
}

/** 고른 훈련 하나를 읽는 횟수: 두 번 같아야 내고, 못 읽은 칸이 있으면 이만큼까지 더 읽는다 */
const MAX_READS = 6;
/**
 * 그 뒤에도 못 읽은 칸이 있거나 값을 내지 못했으면 뜸하게 더 본다: 처음 여러 번은 말풍선과 숫자가 나타나는 동안에 다 쓰일 수
 * 있다(D330)
 */
const LATE_READS = 24;
const LATE_MS = 500;
/** 뜻밖의 값은 이만큼 이어서 같아야 한다 */
const CERTAIN = 4;
/** 값을 낸 뒤에도 선택 칸에 모르는 것이 남았으면 이만큼까지 더 본다(고른 훈련마다) */
const MAX_EXTRA_READS = 15;
/** 덮개가 걷히면 모르는 칸이 없어 보여도 이만큼은 본다: 통째로 덮였던 칸은 모르는 것으로도 남지 않는다. 두 번 같아야 정한다 */
const FREED_READS = 2;

const complete = (r: MenuRead) => ![...r.gains, r.skillPt, r.failRate].includes(null);

/** 훈련 메뉴에서만 돌고, 고른 훈련이 바뀐 뒤 값이 정해지면 더 읽지 않는다 */
export function trainingMenuRecognizer(): ScreenRecognizer {
  let visit = 0;
  let inside = false;
  let turn: number | null = null;
  const watch = createMenuWatch();
  let selected: number | null = null;
  let shown: Shown | null = null;
  /** 이번 메뉴에서 무인도의 칸을 보았는지 */
  let island = false;
  const special = createSpecialReader();
  let reads = 0;
  let readAt = 0;
  /** 지금까지 읽은 작은 추가분(칸마다). 이번에 못 읽었으면 이것을 쓴다 */
  let extra: (number | null)[] = [];
  const mainVotes = createCellVotes();
  const extraVotes = createCellVotes();
  /** 같은 값이 이어서 나온 횟수 */
  let same = 0;
  /** 바로 앞에 읽은 것과 마지막으로 낸 것 */
  let last = '';
  let sent = '';
  let done = false;
  /** 상승량을 아직 못 냈는지: 낸 것이 없거나 비워 냈다 */
  let withheld = true;
  /** 고른 훈련의 스탯이 상한까지 남은 만큼(HUD에서). 메뉴에 있는 동안 바뀌지 않아, 가려진 프레임은 앞의 것을 쓴다 */
  let room: number | null = null;
  /** 바로 앞에 읽은 선택 칸과, 지금까지 확인한 것 */
  let extras: MenuExtras = {};
  let known: MenuExtras = {};
  let extraReads = 0;
  /** 읽는 자리가 덮인 넓이와, 걷힌 뒤에 더 볼 횟수 */
  let hidden = 0;
  let recheck = 0;
  /** 마지막으로 낸 사건과 그 선택 칸 */
  let event: MenuEvent | null = null;
  let sentExtras = '';
  /** 우정 테두리: 단추는 메뉴에 있는 동안, 얼굴은 훈련을 고른 동안 */
  let buttonRings: Ring[] = [];
  let watchSpecial = createSpecialWatch();
  let faceRings: Ring[] = [];
  const start = (i: number | null) => {
    selected = i;
    reads = 0;
    extra = [];
    mainVotes.reset();
    extraVotes.reset();
    same = 0;
    last = '';
    sent = '';
    done = false;
    withheld = true;
    room = null;
    extras = {};
    known = {};
    extraReads = 0;
    recheck = 0;
    event = null;
    sentExtras = '';
    faceRings = [];
  };
  /** 선택 칸을 한 번 더 읽어 known에 모은다. 덧붙이는 칸이라 여기서 난 오류로 상승량을 잃지 않는다 */
  const readExtras = async (frame: AnalyzedFrame, ctx: RecognizerContext, at: Selection) => {
    extraReads++;
    if (recheck) recheck--;
    const before = extras;
    extras = (await attempt(ctx, 'menu extras', () => menuExtras(frame, ctx, at))) ?? {};
    const special = at.layout.camp
      ? null
      : watchSpecial(await attempt(ctx, 'menu special', () => readSpecial(frame, ctx)), frame.at);
    const { partners, friendshipButtons } = extras;
    const buttons = friendshipButtons?.map((v, i) =>
      watchRing((buttonRings[i] ??= newRing()), v, frame.at),
    );
    if (partners && !sameFaces(before.partners, partners)) faceRings = [];
    const faces = partners?.map((p, i) => ({
      ...p,
      friendship: watchRing((faceRings[i] ??= newRing()), p.friendship, frame.at),
    }));
    known = merged(
      known,
      confirmed(before, {
        ...extras,
        ...(buttons && { friendshipButtons: buttons }),
        ...(faces && { partners: faces }),
      }),
    );
    if (special) known = { ...known, islandSpecial: special };
  };
  /** 선택 칸이 새로 정해졌으면 같은 값에 붙여 다시 낸다 */
  const emit = (ctx: RecognizerContext, base: MenuEvent): RecognitionEvent[] => {
    event = base;
    sentExtras = JSON.stringify(known);
    ctx.debug?.(`UmaCapture menu extras key=${base.key} reads=${extraReads} ${extrasLine(known)}`);
    return [{ ...base, ...known }];
  };
  const update = (frame: AnalyzedFrame, ctx: RecognizerContext): RecognitionEvent[] =>
    !event || JSON.stringify(known) === sentExtras ? [] : emit(ctx, { ...event, at: frame.at });
  return {
    id: 'training:menu',
    kinds: ['training-hud'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) inside = false;
      const menu = await watch(frame, ctx);
      // 메뉴에 있는 채로 턴이 바뀌었으면 중간 화면을 놓친 것이다. 새로 들어온 것으로 본다(D507)
      const nowTurn = turnAt(frame);
      const turned = nowTurn !== null && turn !== null && nowTurn !== turn;
      turn = nowTurn ?? turn;
      if (menu && (!inside || turned)) {
        visit++;
        start(null);
        buttonRings = [];
        watchSpecial = createSpecialWatch();
        shown = null;
        special.reset();
        island = false;
      }
      inside = menu;
      if (!menu) return [];
      const at = await selectedButton(frame, ctx);
      shown = at ? { ...at, seen: true } : await buttonsWithout(frame, ctx, shown);
      let found: RecognitionEvent[] = [];
      if (shown) {
        const { layout, index, seen } = shown;
        const c = column(frame);
        const picked = index === null;
        // 섬 특훈을 보고 같은 훈련으로 돌아와도 다시 고른 것이다
        if (picked) start(null);
        // 화살표가 덮였으면 그사이 다른 훈련을 골랐을 수 있다: 읽지 않고 낸 값을 둔다
        if (picked && seen)
          found = await special.read(
            frame,
            ctx,
            `m${visit}:special`,
            gainArea(frame)?.y ?? c.bottom,
            () => gainCells(frame, ctx),
          );
        else if (!picked) special.reset();
        island ||= !!known.island || !!known.islandSpecial;
        noteMenu(frame, {
          key: `m${visit}`,
          camp: layout.camp,
          selected: index,
          buttons: TRAINING_STATS.map((_, i) => buttonX(c, layout, i)),
          avoid: menuAreas(frame, layout, island, picked ? special.areas(frame) : null),
        });
      }
      // 바뀌는 중이거나 덮였다: 앞에 고른 것을 그대로 둔다(다시 고른 것으로 보지 않게)
      if (!at) return found;
      const now = at.index;
      if (now !== selected) start(now);
      // 덮인 동안 횟수를 다 썼을 수 있다: 걷히면 다시 센다. 덮인 채로는 늘지 않아 끝없이 읽지 않는다(D468)
      const cover = coveredArea(frame, menuAreas(frame, at.layout, true, null));
      if (cover < hidden) {
        extraReads = 0;
        recheck = FREED_READS;
        reads = Math.min(reads, MAX_READS - 1);
      }
      hidden = cover;
      // 남은 상한을 이제 알았으면, 횟수를 다 썼어도 비워 낸 것을 다시 본다(D507)
      const left = roomOf(frame, now);
      if (left !== null && left !== room) {
        room = left;
        if (withheld) reads = Math.min(reads, MAX_READS - 1);
      }
      const late = reads >= MAX_READS;
      if (done || reads >= LATE_READS || (late && frame.at - readAt < LATE_MS)) {
        // 더 읽지 않아도, 값을 내지 못한 프레임에서 정해진 칸이 남아 있을 수 있다(D232)
        if (event && extraReads < MAX_EXTRA_READS && (recheck || unsure(known, at.layout.camp)))
          await readExtras(frame, ctx, at);
        return update(frame, ctx);
      }
      const cells = await gainCells(frame, ctx);
      if (!cells) return [];
      reads++;
      readAt = frame.at;
      // 추가분을 아직 못 읽은 칸은 큰 숫자만 내고, 읽히면 고쳐 낸다
      extra = extraVotes.settle(cells.extra, []).map((v, i) => v ?? extra[i] ?? null);
      const main = mainVotes.settle(cells.main, cells.shown);
      const total = main.map((v, i) => (v === null ? null : v + (extra[i] ?? 0)));
      const read: MenuRead = {
        gains: total.slice(0, 5),
        skillPt: total[5]!,
        failRate: await failRate(frame, ctx, at),
      };
      await readExtras(frame, ctx, at);
      const own = read.gains[now]!;
      /**
       * 고른 훈련의 스탯이 상한까지 남은 만큼만 오르는지(D507). 상한에서 잘린 값이라 다른 스탯이 더 올라도 맞다. 상승량은 남은
       * 상한을 넘지 않으므로, 덜 나타나 작게 읽힌 수는 이것과 같을 수 없다
       */
      const full = own !== null && own > 0 && own === room;
      // 고른 훈련의 스탯이 오르지 않았으면 단추 자리가 다른 화면이거나 숫자가 아직 나타나지 않았다. `+0`이 떴으면 상한이다.
      // 그렇게 낸 뒤에는 `+0`이 사라져도 낸 것 그대로다
      const capped = full || (own === 0 && (cells.shown[now]! || JSON.stringify(read) === sent));
      // 보통은 고른 훈련의 스탯이 가장 많이 오른다. 서포트 보너스로 뒤집혔는지 숫자가 덜 나타났는지 알 수 없으니,
      // 끝까지 그대로면 눌러 봤다는 것만 알리고 상승량은 비운다
      const doubtful = own !== null && !capped && read.gains.some((g) => g !== null && g > own);
      const result: MenuRead = doubtful ? { ...read, gains: read.gains.map(() => null) } : read;
      // 낼 것으로 견준다: 상한을 뒤늦게 읽으면 비워 낸 것은 고쳐 내고, 이미 낸 것은 다시 내지 않는다
      const text = JSON.stringify(result);
      const seen = JSON.stringify([read, shownZeros(total, cells.shown)]);
      same = seen === last ? same + 1 : 1;
      last = seen;
      const settled = (e: MenuRead) => complete(e) && mainVotes.sure() && extraVotes.sure();
      if (event && text === sent) {
        done = settled(event);
        return update(frame, ctx);
      }
      if (same < 2 || text === sent) return [];
      if (own === 0 && !capped) return [];
      if (doubtful) {
        if (reads < MAX_READS || same < CERTAIN) return [];
      } else {
        mainVotes.hold();
        extraVotes.hold();
      }
      sent = text;
      withheld = doubtful;
      done = settled(result);
      const e: MenuEvent = {
        type: 'training-menu',
        at: frame.at,
        key: `m${visit}:${TRAINING_STATS[now]}`,
        selected: TRAINING_STATS[now]!,
        ...result,
      };
      const n = (v: number | null) => v ?? 'n';
      ctx.debug?.(
        `UmaCapture menu key=${e.key} gains=${e.gains.map(n).join(',')} pt=${n(e.skillPt)} fail=${n(e.failRate)} extra=${extra.map(n).join(',')} reads=${reads}`,
      );
      return emit(ctx, e);
    },
  };
}
