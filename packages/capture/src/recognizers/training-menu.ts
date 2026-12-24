/**
 * 훈련 메뉴 읽기(T21 2단계): 고른 훈련, 상승량, 실패율. 게임은 고른 훈련 하나의 값만 보여 준다.
 * 글자 인식 엔진 없이 색과 모양으로만 읽는다. 자리는 HUD 스탯 칸과 게임 열 폭에서 구한다(태블릿·폴드 실측).
 */
import { TRAINING_STATS, type RecognitionEvent } from '@uma/schema/capture';
import { binarizeForOcr, readDigits, readGains, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { readIsland } from './training-island.ts';
import { readButtonMarks, readPartners } from './training-partners.ts';
import { attempt, covered, region } from './training-region.ts';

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

/** 훈련 메뉴인지('돌아간다' 단추가 있다). 우리 오버레이가 그 자리를 덮었으면 null */
export async function inTrainingMenu(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<boolean | null> {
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
  if ([...white, text].some((up) => covered(frame, strip(up)))) return null;
  for (const up of white)
    if ((await share(up, (r, g, b) => Math.min(r, g, b) >= 220)) < 0.9) return false;
  const brown = await share(text, (r, g, b) => r < 190 && r - b >= 40 && g < r);
  return brown >= 0.1 && brown <= 0.7;
}

/** 훈련 단추 다섯: 첫 단추의 가운데와 간격(열 폭 대비) */
const BUTTON = { first: 0.093, pitch: 0.1625 };
/** 고른 단추 아래의 노란 '결정' 화살표 자리: 가운데에서 좌우, 아래 끝에서의 높이 */
const CONFIRM = { half: 0.05, up: 0.17, height: 0.09 };
/** 고른 단추 위 말풍선에서 "실패율" 뒤의 숫자 자리 */
const FAIL_RATE = { from: -0.01, width: 0.095, up: 0.442, height: 0.04 };
/** 상승량이 뜨는 줄(스탯 칸 윗변 기준)과 숫자 높이 */
const GAIN_ROW = { above: 0.09, height: 0.08, digit: 0.032 };

const buttonX = (c: ReturnType<typeof column>, i: number) =>
  c.left + (BUTTON.first + i * BUTTON.pitch) * c.unit;

/** 고른 훈련(0~4). '결정' 화살표가 하나만 뚜렷하지 않으면 null */
async function selectedButton(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<number | null> {
  const c = column(frame);
  const share: number[] = [];
  for (let i = 0; i < TRAINING_STATS.length; i++) {
    const rect: Rect = {
      x: buttonX(c, i) - CONFIRM.half * c.unit,
      y: c.bottom - (CONFIRM.up + CONFIRM.height) * c.unit,
      width: 2 * CONFIRM.half * c.unit,
      height: CONFIRM.height * c.unit,
    };
    if (covered(frame, rect)) return null;
    const { data } = await ctx.analyzer.crop(frame.info.id, rect, 60);
    let n = 0;
    for (let k = 0; k < data.length; k += 4)
      if (data[k]! >= 225 && data[k + 1]! >= 180 && data[k + 2]! <= 110) n++;
    share.push(n / (data.length / 4));
  }
  const best = share.indexOf(Math.max(...share));
  const rest = Math.max(...share.filter((_, i) => i !== best));
  return share[best]! >= 0.3 && rest <= share[best]! / 2 ? best : null;
}

/** 스탯 다섯 칸과 스킬 Pt의 상승량. 칸이 덮였거나 못 읽었으면 null, 표시가 없으면 0 */
async function gainCells(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<(number | null)[] | null> {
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
  const row: Rect = {
    x: Math.round(left),
    y: Math.round(s0.y - GAIN_ROW.above * unit),
    width: Math.round(right - left),
    height: Math.round(GAIN_ROW.height * unit),
  };
  const img = await ctx.analyzer.crop(frame.info.id, row, 4096);
  const found = readGains(img, GAIN_ROW.digit * unit);
  return centres.map((x) => {
    const cell = { x: x - pitch * 0.45, y: row.y, width: pitch * 0.9, height: row.height };
    if (covered(frame, cell)) return null;
    const here = found.filter((g) => Math.abs(row.x + g.x - x) < pitch * 0.4);
    return here.length ? (here.length === 1 ? here[0]!.value : null) : 0;
  });
}

/** 왼쪽 끝에 글자가 걸쳤는지: 두 자리 수의 앞자리가 잘리면 25를 5로 읽는다(둘레의 흰 여백 8px은 뺀다) */
function cutAtLeft({ data, width, height }: RgbaImage): boolean {
  for (let y = 0; y < height; y++)
    for (let x = 8; x < 10; x++) if (data[(y * width + x) * 4]! < 128) return true;
  return false;
}

async function failRate(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  selected: number,
): Promise<number | null> {
  const c = column(frame);
  const rect: Rect = {
    x: buttonX(c, selected) + FAIL_RATE.from * c.unit,
    y: c.bottom - (FAIL_RATE.up + FAIL_RATE.height) * c.unit,
    width: FAIL_RATE.width * c.unit,
    height: FAIL_RATE.height * c.unit,
  };
  if (covered(frame, rect)) return null;
  const bin = binarizeForOcr(await ctx.analyzer.crop(frame.info.id, rect, 4096));
  if (cutAtLeft(bin)) return null;
  const r = readDigits(bin);
  const value = r.sure ? Number(r.text) : null;
  return value !== null && value <= 100 ? value : null;
}

type MenuEvent = Extract<RecognitionEvent, { type: 'training-menu' }>;
type MenuRead = Pick<MenuEvent, 'gains' | 'skillPt' | 'failRate'>;

/** 추천(TRN-13)에 쓰는 선택 칸 */
type MenuExtras = Pick<MenuEvent, 'partners' | 'hintButtons' | 'friendshipButtons' | 'island'>;

async function menuExtras(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  selected: number,
): Promise<MenuExtras> {
  const c = column(frame);
  const partners = await readPartners(frame, ctx);
  const buttons = await readButtonMarks(frame, ctx, (i) => buttonX(c, i), selected);
  const island = await readIsland(frame, ctx);
  return { ...(partners && { partners }), ...buttons, ...(island && { island }) };
}

/** `!`는 뜨고 가라앉는다: 한 번이라도 또렷이 보였으면 있는 것 */
const seenMark = (a: boolean | null, b: boolean | null) => (a || b ? true : (b ?? a));
/** 우정 테두리는 반짝이며 옅어진다: 두 번 모두 또렷이 없어야 없는 것 */
const seenRing = (a: boolean | null | undefined, b: boolean | null | undefined) =>
  a || b ? true : a === false && b === false ? false : null;
const agreed = <T>(a: T | null, b: T | null): T | null => (a === b ? b : null);

/** 이어진 두 프레임에서 같은 것만 남긴다. 얼굴 수나 유형이 다르면 나타나는 중이다 */
function confirmed(a: MenuExtras, b: MenuExtras): MenuExtras {
  const same =
    a.partners?.length === b.partners?.length &&
    !!b.partners?.every((p, i) => p.type === a.partners![i]!.type);
  return {
    ...(same && {
      partners: b.partners!.map((p, i) => {
        const was = a.partners![i]!;
        const steady = p.bond === was.bond;
        return {
          ...p,
          bond: steady ? p.bond : null,
          band: steady ? p.band : null,
          hint: seenMark(was.hint, p.hint),
          friendship: seenRing(was.friendship, p.friendship),
        };
      }),
    }),
    ...(a.hintButtons &&
      b.hintButtons && {
        hintButtons: b.hintButtons.map((v, i) => seenMark(a.hintButtons![i]!, v)),
      }),
    ...(a.friendshipButtons &&
      b.friendshipButtons && {
        friendshipButtons: b.friendshipButtons.map((v, i) => seenRing(a.friendshipButtons![i], v)),
      }),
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

/** 고른 훈련 하나를 읽는 횟수: 두 번 같아야 내고, 못 읽은 칸이 있으면 이만큼까지 더 읽는다 */
const MAX_READS = 6;
/** 뜻밖의 값은 이만큼 이어서 같아야 한다 */
const CERTAIN = 4;

const complete = (r: MenuRead) => ![...r.gains, r.skillPt, r.failRate].includes(null);

/** 훈련 메뉴에서만 돌고, 고른 훈련이 바뀐 뒤 값이 정해지면 더 읽지 않는다 */
export function trainingMenuRecognizer(): ScreenRecognizer {
  let visit = 0;
  let inside = false;
  let selected: number | null = null;
  let reads = 0;
  /** 같은 값이 이어서 나온 횟수 */
  let same = 0;
  /** 바로 앞에 읽은 것과 마지막으로 낸 것 */
  let last = '';
  let sent = '';
  let done = false;
  /** 바로 앞에 읽은 선택 칸 */
  let extras: MenuExtras = {};
  const start = (i: number | null) => {
    selected = i;
    reads = 0;
    same = 0;
    last = '';
    sent = '';
    done = false;
    extras = {};
  };
  return {
    id: 'training:menu',
    kinds: ['training-hud'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) inside = false;
      const menu = (await inTrainingMenu(frame, ctx)) ?? inside;
      if (menu && !inside) {
        visit++;
        start(null);
      }
      inside = menu;
      if (!menu) return [];
      const now = await selectedButton(frame, ctx);
      // 바뀌는 중이거나 덮였다: 앞에 고른 것을 그대로 둔다(다시 고른 것으로 보지 않게)
      if (now === null) return [];
      if (now !== selected) start(now);
      if (done || reads >= MAX_READS) return [];
      const cells = await gainCells(frame, ctx);
      if (!cells) return [];
      reads++;
      const read: MenuRead = {
        gains: cells.slice(0, 5),
        skillPt: cells[5]!,
        failRate: await failRate(frame, ctx, now),
      };
      // 덧붙이는 칸이다: 여기서 난 오류로 상승량을 잃지 않는다. 사건이 나오는 때에도 끼어들지 않는다
      const before = extras;
      extras = (await attempt(ctx, 'menu extras', () => menuExtras(frame, ctx, now))) ?? {};
      const own = read.gains[now]!;
      const text = JSON.stringify(read);
      same = text === last ? same + 1 : 1;
      last = text;
      if (same < 2 || text === sent) return [];
      // 고른 훈련의 스탯이 오르지 않았으면 단추 자리가 다른 화면이거나 숫자가 아직 나타나지 않았다
      if (own === 0) return [];
      // 보통은 고른 훈련의 스탯이 가장 많이 오른다. 서포트 보너스로 뒤집혔는지 숫자가 덜 나타났는지 알 수 없으니,
      // 끝까지 그대로면 눌러 봤다는 것만 알리고 상승량은 비운다
      if (own !== null && read.gains.some((g) => g !== null && g > own)) {
        if (reads < MAX_READS || same < CERTAIN) return [];
        read.gains = read.gains.map(() => null);
      }
      sent = text;
      done = complete(read);
      const e: MenuEvent = {
        type: 'training-menu',
        at: frame.at,
        key: `m${visit}:${TRAINING_STATS[now]}`,
        selected: TRAINING_STATS[now]!,
        ...read,
        ...confirmed(before, extras),
      };
      const n = (v: number | null) => v ?? 'n';
      ctx.debug?.(
        `UmaCapture menu key=${e.key} gains=${e.gains.map(n).join(',')} pt=${n(e.skillPt)} fail=${n(e.failRate)} reads=${reads}`,
      );
      return [e];
    },
  };
}
