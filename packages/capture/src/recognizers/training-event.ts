/** 이벤트 화면 인식(TRN-04): 제목, 선택지, 선택 뒤 결과 대화창의 힌트 문구(TRN-03) */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  binarizeForOcr,
  findLightBands,
  majorityVote,
  regionSignature,
  resultInk,
  signatureMaxDiff,
  type OcrLine,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { cleanOcrText } from './factor.ts';
import { energyCovered, energyOverrun, readHp, type ReadCache } from './training-hud.ts';
import { similarity } from './support-name.ts';
import { HINT_RESULT, inheritReader } from './training-inherit.ts';
import { menuState } from './training-menu.ts';
import {
  AGREE,
  attempt,
  CHANGED,
  contentKey,
  COVER_LINE,
  covered,
  coveredBy,
  eraseCovered,
  gameColumn,
  MAX_TEXT_READS,
  NEW_TEXT,
  readRegion,
  region,
  voteKey,
  withLatin,
} from './training-region.ts';
import { eventOpened, noteEvent } from './training-spots.ts';

/**
 * 띠가 이만큼 덮였으면 단추가 아니라 우리 라이트 패널의 끝이 창에 걸친 것이다(D365). 단추가 조금이라도 비어져 나왔으면 이보다
 * 덜 덮여 단추로 남고, 전처럼 읽기를 미룬다(D85)
 */
const PANEL_BAND = 0.9;

/** 선택지 칸 두 개로 단추 간격(step)과 탐색 창을 정한다(게임 영역 안으로 자름) */
function choiceGeometry(frame: AnalyzedFrame) {
  const c0 = region(frame, 'choice0');
  const c1 = region(frame, 'choice1');
  if (!c0 || !c1 || c1.y <= c0.y) return null;
  const a = frame.info.area;
  const step = c1.y - c0.y;
  const clampY = (y: number) => Math.max(a.y, Math.min(a.y + a.height, y));
  return { c0, c1, step, a, clampY };
}

/**
 * 선택지 단추 찾기: 칸 위아래로 넉넉한 창(첫 칸 − 2.5간격 ~ 둘째 칸 + 3간격)에서 밝은 가로 띠를 찾고,
 * 단추 높이(칸 높이의 0.6~2.2배)인 띠만 단추로 본다(대화창처럼 큰 띠는 뺀다). 가로는 칸 범위(아이콘 제외).
 */
async function findChoices(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<{ bands: Rect[]; window: Rect | null; under: boolean }> {
  const g = choiceGeometry(frame);
  if (!g) return { bands: [], window: null, under: false };
  const top = g.clampY(g.c0.y - 2.5 * g.step);
  const bottom = g.clampY(g.c1.y + g.c1.height + 3 * g.step);
  // 넓은 화면에서 양옆의 배경까지 넣으면 단추가 띠의 일부로만 보여, 글자가 긴 단추가 위아래로 나뉜다(D364)
  const column = gameColumn(g.a);
  const window: Rect = {
    x: column.x + column.width * 0.03,
    y: top,
    width: column.width * 0.94,
    height: Math.max(1, bottom - top),
  };
  // 줄여서 찾으면 단추의 위아래가 1~2px 어긋나 글자가 달리 읽힌다('중간' → '증간', 접은 폴드)
  const img = await ctx.analyzer.crop(frame.info.id, window, 4096);
  const k = img.width / window.width;
  const slotH = g.c0.height * k;
  const bands = findLightBands(img, { minHeight: Math.max(3, Math.round(slotH * 0.6)) }).filter(
    (b) => b.height <= slotH * 2.2,
  );
  // 가로는 보정된 칸 범위(왼쪽 아이콘 제외)를 그대로 쓰고, 세로만 찾은 띠로 바꾼다
  const rects = bands.map((b) => ({
    x: g.c0.x,
    y: window.y + b.y / k,
    width: g.c0.width,
    height: b.height / k,
  }));
  // 창이 단추 하나를 가릴 만큼 걸쳤는지
  const under = !!frame.info.occlusions?.some(
    (o) =>
      Math.min(g.c0.x + g.c0.width, o.x + o.width) - Math.max(g.c0.x, o.x) > g.c0.width / 2 &&
      Math.min(bottom, o.y + o.height) - Math.max(top, o.y) > g.c0.height,
  );
  return { window, under, bands: rects.filter((r) => !covered(frame, r, PANEL_BAND)).slice(0, 5) };
}

/** 대화창(선택 결과·힌트 문구) 자리: 둘째 칸 아래 0.8간격부터 4간격 */
function dialogRect(frame: AnalyzedFrame): Rect | null {
  const g = choiceGeometry(frame);
  if (!g) return null;
  const top = g.clampY(g.c1.y + 0.8 * g.step);
  const bottom = g.clampY(g.c1.y + 4 * g.step);
  if (bottom - top < g.step) return null;
  return { x: g.a.x + g.a.width * 0.05, y: top, width: g.a.width * 0.9, height: bottom - top };
}

/**
 * 다 읽은 뒤 제목 그림의 한 칸이라도 이보다 바뀌면 제목을 다시 읽어 본다(D130). 띠 색이 같은 이벤트끼리는 평균 차이가
 * 작아(태블릿 실측 3~6) NEW_TEXT로는 모른다. 칸이 크면 글자 수와 자리가 비슷한 제목이 묻힌다: 32×6에서는 '성장의 힌트'와
 * '전설급 회식!?'의 차이가 38~41이었다(D197). 64×10에서 같은 제목은 흐려지거나 어두워져도 24 이하, 다른 제목은 85 이상
 */
const TITLE_GRID = [64, 10] as const;
const TITLE_CHANGED = 45;
/** 다시 읽은 제목이 앞의 제목과 이보다 닮았으면 같은 제목(글자 몇 개를 잘못 읽음) */
const SAME_TITLE = 0.6;

/**
 * 제목 칸에서 띠 안쪽인 왼쪽 부분. 그 오른쪽은 띠가 끝나고 뒤의 장면이 보여, 제목이 바뀌었는지 볼 때 넣으면 장면이 바뀔
 * 때마다 새 이벤트가 된다(D178). 태블릿·폴드 실측으로 띠의 아랫변이 0.748까지다
 */
const TITLE_BAND = 0.74;
/** 대화창을 MAX_TEXT_READS번 읽은 뒤에는 이만큼(ms) 지나야 다시 읽는다 */
const DIALOG_AGAIN_MS = 1000;
/** 제목이 바뀐 듯할 때 선택지 읽기를 미루는 프레임 수. 넘어가는 효과는 그 안에 끝난다 */
const SETTLE_FRAMES = 2;
/** 결과 창이 보이지 않게 된 뒤에도 이만큼(ms)은 선택지를 찾지 않는다 */
const RESULT_LINGER_MS = 1000;
/** 제목의 보이는 몫이 앞서 읽은 때보다 이만큼 넘게 줄었으면 같은 표에 넣지 않는다 */
const LESS_VISIBLE = 0.05;

/** 자르고 남은 자리를 쓸 만한 크기(제목 칸 높이 대비): 글자 서너 개의 폭, 글자가 읽히는 높이 */
const OPEN_MIN = { width: 3, height: 0.5 };

/**
 * 제목 칸에서 우리 버블·패널이 걸친 끝을 잘라 낸 자리. 창의 글자나 테두리가 섞이면 제목을 못 읽거나 잘못 읽는다(D197).
 * 창마다 오른쪽·위·아래 가운데 가장 많이 남는 쪽을 자른다. 왼쪽은 글자의 처음이라, 창이 왼쪽 끝에 닿아 다른 쪽이 거의
 * 남지 않을 때만 자른다(D316). 실기기 캡처로 재면 창을 섞어 읽는 것보다 첫 글자 없이 읽는 쪽이 제목에 가깝다
 */
function uncovered(frame: AnalyzedFrame, title: Rect): Rect {
  return (frame.info.occlusions ?? []).reduce((r, o) => {
    if (!coveredBy([o], r, 0)) return r;
    const [right, bottom] = [r.x + r.width, r.y + r.height];
    const cuts: Rect[] = [
      { ...r, width: o.x - r.x },
      { ...r, y: o.y + o.height, height: bottom - o.y - o.height },
      { ...r, height: o.y - r.y },
    ];
    const usable = (c: Rect) =>
      c.width >= title.height * OPEN_MIN.width && c.height >= title.height * OPEN_MIN.height;
    const [best] = cuts.filter(usable).sort((a, b) => b.width * b.height - a.width * a.height);
    if (best) return best;
    const x = o.x + o.width;
    const tail = { ...r, x, width: right - x };
    return usable(tail) ? tail : r;
  }, title);
}

/** 제목 띠에서 잘리지 않고 남은 몫(0~1) */
function visibleShare(title: Rect, left: Rect): number {
  const band = title.width * TITLE_BAND;
  const width = Math.min(title.x + band, left.x + left.width) - left.x;
  return (Math.max(0, width) / band) * (left.height / title.height);
}

/** 제목 띠의 그림과, 그때 우리 버블·패널이 덮고 있던 칸 */
interface TitleView {
  sig: Uint8Array;
  hidden: boolean[];
}

async function viewTitle(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  title: Rect,
): Promise<TitleView> {
  const [cols, rows] = TITLE_GRID;
  const band = { ...title, width: title.width * TITLE_BAND };
  const sig = regionSignature(await ctx.analyzer.crop(frame.info.id, band, 4096), cols, rows);
  const [w, h] = [band.width / cols, band.height / rows];
  // 창의 그림자와 자리의 반올림까지 넉넉히
  const pad = band.height * 0.2;
  const hidden = Array.from({ length: cols * rows }, (_, i) =>
    covered(
      frame,
      {
        x: band.x + (i % cols) * w - pad,
        y: band.y + Math.floor(i / cols) * h - pad,
        width: w + pad * 2,
        height: h + pad * 2,
      },
      0,
    ),
  );
  return { sig, hidden };
}

/** 두 때에 모두 보이던 칸만 견준 차이(평균, 최대) */
function titleDiff(a: TitleView, b: TitleView): { mean: number; max: number } {
  let [sum, n, max] = [0, 0, 0];
  a.sig.forEach((v, i) => {
    if (a.hidden[i] || b.hidden[i]) return;
    const d = Math.abs(v - b.sig[i]!);
    sum += d;
    n++;
    max = Math.max(max, d);
  });
  return { mean: n ? sum / n : 0, max };
}

/** 이벤트에 들어왔을 때의 체력과 의욕. 한 번 정해지면 그대로 둔다 */
interface Condition {
  cache: ReadCache;
  /** 앞 프레임에서 읽은 체력: 두 번 같아야 정한다(막대가 차오르는 중일 수 있다) */
  hp: number | null;
  energy?: number;
  moodText?: string;
  tries: number;
}
/** 체력과 의욕을 읽어 보는 횟수. 덮인 프레임은 세지 않는다 */
const CONDITION_READS = 6;

/** 아직 모르는 체력과 의욕을 한 번 더 읽는다. 새로 정해진 것이 있으면 true */
async function readCondition(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  c: Condition,
): Promise<boolean> {
  if (c.tries >= CONDITION_READS || (c.energy !== undefined && c.moodText !== undefined))
    return false;
  const slot = region(frame, 'mood');
  const mood = slot && { ...slot, x: slot.x + (await energyOverrun(frame, ctx)) };
  const wantsHp = c.energy === undefined && !energyCovered(frame);
  const wantsMood = c.moodText === undefined && !!mood && !covered(frame, mood);
  if (!wantsHp && !wantsMood) return false;
  c.tries++;
  let found = false;
  if (wantsHp) {
    const { energy } = await readHp(frame, ctx, c.cache, null, false);
    if (energy !== null && energy === c.hp) {
      c.energy = energy;
      found = true;
    }
    c.hp = energy;
  }
  if (wantsMood) {
    const { text } = await readRegion(frame, ctx, mood, { white: true });
    if (text) {
      c.moodText = text;
      found = true;
    }
  }
  return found;
}

/** 이벤트 하나(같은 key)를 읽는 동안 모은 것 */
interface EventReads {
  titleView: TitleView | null;
  titles: string[];
  /** 그 제목들을 읽은 때 가운데 가장 많이 보인 몫 */
  visible: number;
  tries: number;
  /** 다 읽은 뒤 다르게 읽힌 제목과, 그것을 읽어 본 횟수 */
  other: { title: string | null; tries: number; view?: TitleView; at?: number };
  choices: string[];
  /** 그 선택지를 읽은 단추의 그림. 단추마다 하나씩 읽지 못했으면 null */
  choicesSeen: ChoiceSeen[] | null;
  choiceReads: number;
  /** 제목이 바뀐 듯해 선택지를 미룬 프레임 수(이어진 것만) */
  waits: number;
  /** 마지막으로 읽을 때 찾은 단추 수 */
  bands: number;
  /** 선택지를 읽을 때 패널이 단추 하나를 숨길 수 있었으면 그때의 창 자리. 창이 움직이면 다시 읽어 본다(D365) */
  under: string | null;
  dialogSig: Uint8Array | null;
  /** 마지막으로 읽은 결과 창의 글자 그림 */
  resultSig: Uint8Array | null;
  /** 결과 창을 마지막으로 본 때(frame.at) */
  resultAt: number;
  hintReads: number;
  /** 대화창을 마지막으로 읽은 때(frame.at) */
  hintAt: number;
  hintSeen: Set<string>;
  condition: Condition;
}

const newReads = (): EventReads => ({
  titleView: null,
  titles: [],
  visible: 0,
  tries: 0,
  other: { title: null, tries: 0 },
  choices: [],
  choicesSeen: null,
  choiceReads: 0,
  waits: 0,
  bands: 0,
  under: null,
  dialogSig: null,
  resultSig: null,
  resultAt: -Infinity,
  hintReads: 0,
  hintAt: 0,
  hintSeen: new Set(),
  condition: { cache: new Map(), hp: null, tries: 0 },
});

/**
 * 선택지 글자. 단추를 색(밝은 가로 띠)으로 찾는다: 기기 화면비에 따라 단추 높이가 달라 고정 칸이 빗나갔다
 * (태블릿 choices=0). 띠가 없으면 고정 칸
 */
async function readChoices(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  key: string,
  /** 다 읽은 뒤: 단추가 둘 이상 새로 나온 때만 다시 읽는다 */
  lateOnly: boolean,
): Promise<{
  read: string[];
  seen: ChoiceSeen[] | null;
  bands: number;
  under: boolean;
} | null> {
  const found = await findChoices(frame, ctx);
  if (lateOnly && found.bands.length < 2) return null;
  const slots = found.bands.length ? found.bands : fixedChoices(frame);
  // 단추 하나라도 패널에 덮이면 일부만 읽게 되니 다음 프레임으로 미룬다(D85)
  if (slots.some((s) => covered(frame, s, COVER_LINE))) return null;
  const read: string[] = [];
  const seen: ChoiceSeen[] = [];
  for (const b of slots) {
    const r = await readRegion(frame, ctx, b);
    if (found.bands.length) seen.push({ rect: b, sig: await choiceSig(frame, ctx, b) });
    if (r.text && r.text.length >= 2 && !/힌트/.test(r.text)) read.push(r.text);
  }
  ctx.debug?.(
    `UmaCapture choices key=${key} bands=${found.bands.length} read=${read.length} window=${found.window ? 1 : 0}`,
  );
  // 글자를 못 읽은 단추가 있으면 어느 글자가 어느 단추인지 모른다
  const matched = found.bands.length > 0 && read.length === found.bands.length;
  return { read, seen: matched ? seen : null, bands: found.bands.length, under: found.under };
}

/** 읽어 둔 선택지의 단추 하나: 읽은 자리와 그때의 그림 */
interface ChoiceSeen {
  rect: Rect;
  sig: Uint8Array;
}
/**
 * 단추의 그림을 견주는 칸과, 이보다 다르면 다른 글자다. 화면을 줄이는 자리가 1px 미만으로 밀려도 같은 단추는 37 이하, 다른
 * 선택지끼리는 98 이상이었다. 글자 줄에 쓰는 32×6칸은 30과 47로 가깝다(D383)
 */
const CHOICE_GRID = [64, 10] as const;
const CHOICE_CHANGED = 60;
const choiceSig = async (frame: AnalyzedFrame, ctx: RecognizerContext, rect: Rect) =>
  regionSignature(await ctx.analyzer.crop(frame.info.id, rect, 4096), ...CHOICE_GRID);
/** 단추 하나의 그림만 달라졌을 때(반짝임) 이만큼은 그대로 둔다 */
const CHOICE_HOLD_FRAMES = 1;

/**
 * 읽어 둔 선택지의 단추들이 지금도 있는지(같은 순서, T26). 누르면 단추만 사라지고 이벤트는 이어지므로 프레임마다 본다. 글자는
 * 다시 읽지 않는다. **읽은 자리 그대로** 견준다: 새로 찾은 띠로 견주면, 우리 테두리를 메우며 단추 바로 바깥 줄이 밝아져 띠가
 * 1px만 늘어도 다른 그림이 되어 테두리가 깜박였다(D383). 그 자리에 없으면 단추가 조금 움직였을 수 있어 찾은 띠에 맞춰 본다
 */
function createChoiceWatch() {
  let held = 0;
  let shown = false;
  return async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    key: string,
    seen: readonly ChoiceSeen[] | null,
  ): Promise<Rect[] | null> => {
    if (!seen) {
      shown = false;
      return null;
    }
    const diffAt = async ({ rect, sig }: ChoiceSeen, dy: number) => {
      const at = { ...rect, y: rect.y + dy };
      // 버블이 걸친 단추는 그림이 달라도 같은 단추로 본다: 그 자리는 어차피 비운다
      if (covered(frame, at, 0)) return 0;
      return signatureMaxDiff(await choiceSig(frame, ctx, at), sig);
    };
    const rects = seen.map((c) => c.rect);
    let diffs: number[] = [];
    for (const c of seen) diffs.push(await diffAt(c, 0));
    const fits = () => diffs.every((d) => d <= CHOICE_CHANGED);
    let found: Rect[] | null = fits() ? rects : null;
    let bands: number | null = null;
    if (!found) {
      const now = (await findChoices(frame, ctx)).bands;
      bands = now.length;
      const slide = bands === seen.length ? Math.round(now[0]!.y - rects[0]!.y) : 0;
      for (const dy of slide ? [slide, slide - 1, slide + 1] : []) {
        diffs = [];
        for (const c of seen) diffs.push(await diffAt(c, dy));
        if (!fits()) continue;
        found = rects.map((r) => ({ ...r, y: r.y + dy }));
        break;
      }
      // 단추가 모두 제자리에 있고 일부의 그림만 다르면 한 프레임은 기다린다. 모두 달라졌으면 다음 선택지다
      const partly = bands === seen.length && diffs.some((d) => d <= CHOICE_CHANGED);
      if (!found && shown && partly && held < CHOICE_HOLD_FRAMES) {
        held++;
        return rects;
      }
    }
    if (!found && shown)
      ctx.debug?.(
        `UmaCapture choices gone key=${key} bands=${bands ?? 'n'}/${seen.length} diff=${diffs.join(',')} held=${held}`,
      );
    held = 0;
    shown = !!found;
    return found;
  };
}

/** 프로필의 고정 선택지 칸(처음부터 이어진 것만) */
function fixedChoices(frame: AnalyzedFrame): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i < 5; i++) {
    const r = region(frame, `choice${i}`);
    if (!r) break;
    out.push(r);
  }
  return out;
}

/** 대화창 자리의 그림. result = 결과 창이면 그 글자, 아니면 null */
interface DialogView {
  img: RgbaImage;
  result: RgbaImage | null;
}

async function viewDialog(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<DialogView | null> {
  const dr = dialogRect(frame);
  if (!dr) return null;
  const img = await ctx.analyzer.crop(frame.info.id, dr, 4096);
  eraseCovered(frame, img, dr);
  return { img, result: resultInk(img) };
}

/**
 * 힌트 문구: 선택 뒤 결과 화면(같은 이벤트 화면)의 대화창에 "힌트 Lv UP: 이름 +n"이 나온다.
 * 선택지가 있었던 이벤트도(실기기: '성장의 힌트' 선택지 1개 → 결과 「X」의 힌트 Lv이 4 올랐다를 놓침) 결과 창을 본다.
 * 대화창이 바뀐 때만 읽고, 같은 문구는 한 번만 낸다
 */
async function readDialogHints(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  reads: EventReads,
  key: string,
  { img, result }: DialogView,
): Promise<RecognitionEvent[]> {
  if (!ctx.ocr) return [];
  // 결과 창(주황 글자)은 곧 지나가므로 뜨는 대로 읽는다(D186). 글자만 남긴 그림이라 뒤의 장면이 움직여도 다시 읽지 않는다
  if (result) {
    const sig = regionSignature(result);
    if (reads.resultSig && signatureMaxDiff(sig, reads.resultSig) <= CHANGED) return [];
    const res = await ctx.ocr.recognize(result, { psm: 6, signal: ctx.signal });
    // 읽은 뒤에 적는다: 오류가 나면 다음 프레임에 다시 읽는다(D68, D79)
    reads.resultSig = sig;
    return hintsIn(frame, ctx, reads, key, await hintLines(ctx, result, res.lines), 'result');
  }
  // 긴 이벤트는 대화가 여러 번 넘어간 뒤에 결과가 나온다: 횟수로 끊지 않고 뜸하게 읽는다(D178)
  if (reads.hintReads >= MAX_TEXT_READS && frame.at - reads.hintAt < DIALOG_AGAIN_MS) return [];
  const sig = regionSignature(img);
  if (reads.dialogSig && signatureMaxDiff(sig, reads.dialogSig) <= CHANGED) return [];
  const bin = binarizeForOcr(img);
  const res = await ctx.ocr.recognize(bin, { psm: 6, signal: ctx.signal });
  reads.hintReads++;
  reads.hintAt = frame.at;
  reads.dialogSig = sig;
  return hintsIn(frame, ctx, reads, key, await hintLines(ctx, bin, res.lines), 'dialog');
}

/** 힌트 문구의 스킬 이름이 영문인 듯하면 그 줄만 영어까지 켜서 다시 읽는다(D354) */
async function hintLines(
  ctx: RecognizerContext,
  img: RgbaImage,
  lines: readonly OcrLine[],
): Promise<{ text: string }[]> {
  const again = async (lang: 'kor+eng', { bbox }: OcrLine) => {
    const pad = Math.round((bbox.y1 - bbox.y0) / 4);
    const x = Math.max(0, bbox.x0 - pad);
    const y = Math.max(0, bbox.y0 - pad);
    const rect: Rect = {
      x,
      y,
      width: Math.min(img.width, bbox.x1 + pad) - x,
      height: Math.min(img.height, bbox.y1 + pad) - y,
    };
    return (await ctx.ocr!.recognize(img, { psm: 7, lang, rect, signal: ctx.signal })).text;
  };
  const out: { text: string }[] = [];
  for (const line of lines) {
    const { text } = line;
    const hint = HINT_RESULT.test(text);
    out.push({ text: hint ? await withLatin(ctx, text, (lang) => again(lang, line)) : text });
  }
  return out;
}

/** 읽은 줄 가운데 새 힌트 문구 */
function hintsIn(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  reads: EventReads,
  key: string,
  lines: readonly { text: string }[],
  from: 'result' | 'dialog',
): RecognitionEvent[] {
  const out: RecognitionEvent[] = [];
  for (const line of lines) {
    const text = cleanOcrText(line.text);
    const k = voteKey(text);
    if (!HINT_RESULT.test(text) || reads.hintSeen.has(k)) continue;
    reads.hintSeen.add(k);
    const hint: RecognitionEvent = {
      type: 'training-hint',
      at: frame.at,
      key: `${key}:${reads.hintSeen.size}`,
      text,
      raw: [text],
      votes: { text: 1, total: 1 },
    };
    out.push(hint);
    ctx.debug?.(`UmaCapture hint key=${hint.key} text_len=${text.length} votes=1/1 from=event`);
  }
  ctx.debug?.(
    `UmaCapture dialog key=${key} from=${from} lines=${lines.length} hints=${out.length}`,
  );
  return out;
}

const sameTitle = (a: string, b: string | null): boolean =>
  !!b && similarity(voteKey(b), voteKey(a)) >= SAME_TITLE;

/**
 * 다른 화면 없이 바로 이어진 다음 이벤트인지(D130): 제목 그림이 바뀌었고 두 번 연달아 같은 다른 제목으로 읽히면 true.
 * 우리 패널·버블이 덮은 칸은 견주지 않는다(D111): 창이 바뀐 것은 제목이 바뀐 것이 아니고, 창이 띠에 조금 걸쳤다고 다음
 * 이벤트를 놓쳐서도 안 된다(D197)
 */
async function titleReplaced(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  reads: EventReads,
  rect: Rect,
  view: TitleView,
  /** 지금 이벤트의 제목으로 읽은 것들 */
  titles: readonly string[],
): Promise<boolean> {
  if (!reads.titleView || titleDiff(view, reads.titleView).max <= TITLE_CHANGED) {
    reads.other = { title: null, tries: 0 };
    return false;
  }
  // 반짝임 때문에 횟수를 다 썼어도, 그 뒤에 그림이 또 바뀌면 다시 읽는다
  const { view: tried, at = 0 } = reads.other;
  if (reads.other.tries >= MAX_TEXT_READS) {
    // 계속 반짝이는 동안 프레임마다 읽지 않게 뜸하게
    if (frame.at - at < DIALOG_AGAIN_MS) return false;
    if (!tried || titleDiff(view, tried).max <= TITLE_CHANGED) return false;
    reads.other.tries = 0;
  }
  const r = await readRegion(frame, ctx, uncovered(frame, rect), { white: true });
  const before = reads.other.title;
  const now = r.text && voteKey(r.text);
  const other = now && !titles.some((t) => sameTitle(t, now)) ? now : null;
  reads.other = { title: other, tries: reads.other.tries + 1, view, at: frame.at };
  ctx.debug?.(`UmaCapture title again tries=${reads.other.tries} new=${other ? 1 : 0}`);
  return !!other && !!before && sameTitle(before, other);
}

/** 게임 폭의 이만큼은 돼야 패널이다. 늘 떠 있는 버블 때문에 모든 이벤트를 늦추지 않게 */
const PANEL_WIDTH = 0.3;
/** 창이 이만큼(프레임 폭 대비) 넘게 움직이거나 커지면 옮기는 중으로 본다 */
const WINDOW_MOVED = 0.01;
const sameWindow = (a: Rect, b: Rect, slack: number) =>
  Math.abs(a.x - b.x) <= slack &&
  Math.abs(a.y - b.y) <= slack &&
  Math.abs(a.width - b.width) <= slack &&
  Math.abs(a.height - b.height) <= slack;

/** 두 자리를 모두 담는 사각형: 창이 그 사이 어디에 찍혔어도 들어간다 */
const spanning = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

/**
 * 우리 창이 방금 지나간 자리(D131). 알려 준 창 자리와 화면에 찍힌 자리는 한 박자 어긋날 수 있어, 옮기는 동안에는 앞의
 * 자리와 지금 자리 사이를 모두 덮인 것으로 본다. 창이 열리거나 닫힌 때는 그 창의 자리다. 그대로면 빈 목록
 */
function sweptBy(before: readonly Rect[], now: readonly Rect[], slack: number): Rect[] {
  if (before.length !== now.length) return [...before, ...now];
  return now.flatMap((o, i) => (sameWindow(before[i]!, o, slack) ? [] : [spanning(before[i]!, o)]));
}

/** 이벤트 화면(TRN-04): 제목(다수결)과 선택지 원문 */
export function trainingEventRecognizer(): ScreenRecognizer {
  let segment = 0;
  let reads = newReads();
  let last = '';
  /** 바로 앞에 처리한 이벤트 프레임의 우리 창 자리 */
  let windows: readonly Rect[] = [];
  /** 패널을 띄운 채 다른 화면에서 막 왔다: 제목이 두 번 같게 읽힐 때까지 알리지 않는다 */
  let unsure = false;
  /** 바로 앞 프레임이 이벤트로 잘못 보인 훈련 메뉴였다: 다음 이벤트는 화면이 새로 바뀐 것으로 본다 */
  let menu = false;
  /** 이벤트에 들어온 첫 프레임의 결과 창에서 읽은 힌트. 나타나는 중일 수 있어 다음 프레임이 이벤트면 버리고 새로 읽는다 */
  let first: { hints: RecognitionEvent[]; seen: Set<string> } | null = null;
  const reset = () => {
    segment++;
    reads = newReads();
  };
  /** 화면을 떠나지 않고 다음 이벤트로: 기다리는 동안 이미 읽은 결과 창을 새 이벤트에서 또 세지 않는다 */
  const replace = () => {
    const { resultSig, resultAt, hintSeen } = reads;
    reset();
    reads.resultSig = resultSig;
    reads.resultAt = resultAt;
    reads.hintSeen = hintSeen;
  };
  const inherit = inheritReader();
  const vote = () => majorityVote(reads.titles, voteKey);
  const recognizer: ScreenRecognizer = {
    id: 'training:event',
    // 인자 계승은 HUD가 없어 `other`로 보인다. 앞뒤 이벤트의 결과 창과 겹쳐 세지 않게 여기서 함께 본다
    kinds: ['training-event', 'training-hud', 'other'],
    async recognize(input, ctx) {
      const left = menu;
      // 우리 창이 육성 화면의 탐침을 덮으면 파란 이름 띠의 훈련 메뉴가 이벤트로 보인다(D327)
      menu =
        input.info.kind === 'training-event' &&
        !!input.info.occlusions?.length &&
        (await attempt(ctx, 'event menu', () => menuState(input, ctx))) === 'in';
      const frame = left && !menu ? { ...input, kindChanged: true } : input;
      // 한 프레임만 보고 끝난 이벤트였다: 그 프레임의 힌트가 전부다(D352)
      const only = menu || frame.info.kind !== 'training-event' ? first : null;
      first = null;
      for (const k of only?.seen ?? []) reads.hintSeen.add(k);
      if (frame.info.kind === 'other')
        return [
          ...(only?.hints ?? []),
          ...((await attempt(ctx, 'inherit', () => inherit.read(frame, ctx, reads.hintSeen))) ??
            []),
        ];
      const inherited = inherit.leave(frame.info);
      if (menu || frame.info.kind !== 'training-event') {
        // 육성 메인을 거쳤으면 앞 이벤트의 결과 창은 끝났다
        reads.hintSeen = new Set();
        return only?.hints ?? [];
      }
      // 육성 메인을 거치지 않았으면 앞 이벤트의 결과 창이 아직 떠 있을 수 있다
      const before = reads.hintSeen;
      if (frame.kindChanged) reset();
      for (const text of inherited) reads.hintSeen.add(voteKey(text));
      const tr = region(frame, 'title');
      const { occlusions = [], width, area } = frame.info;
      // 다른 화면에서 막 왔으면 앞의 창 자리를 모른다
      const swept = frame.kindChanged ? [] : sweptBy(windows, occlusions, width * WINDOW_MOVED);
      windows = occlusions;
      const panel = occlusions.some((o) => o.width >= area.width * PANEL_WIDTH);
      unsure = panel && (frame.kindChanged || unsure);
      if (!tr) return [];
      if (coveredBy(swept, tr, 0)) return [];
      if (covered(frame, tr, COVER_LINE)) return [];
      const v0 = vote();
      const done = v0.votes >= AGREE && !v0.conflict;
      const view = await viewTitle(frame, ctx, tr);
      const changed = !!reads.titleView && titleDiff(view, reads.titleView).mean > NEW_TEXT;
      /** 제목이 바뀐 듯하지만 아직 모른다 */
      let unsettled = false;
      const open = uncovered(frame, tr);
      const visible = visibleShare(tr, open);
      // 창이 띠를 더 덮었다: 잘린 글자는 늘 똑같이 잘못 읽혀, 조금씩 다르게 읽힌 맞는 제목을 표에서 이긴다(D210).
      // 표에 넣지는 않아도 다음 이벤트로 바뀌었는지는 본다(D228)
      const less =
        !done && !changed && !!reads.titles.length && visible < reads.visible - LESS_VISIBLE;
      if (!less && !done && reads.tries < MAX_TEXT_READS) {
        const { text } = await readRegion(frame, ctx, open, { white: true });
        if (changed && reads.titles.length) {
          // 띠의 그림이 달라져도 글자가 그대로면 같은 이벤트다(D178). 못 읽었으면 바뀌는 중일 수 있어 다음에 정한다
          if (!text) unsettled = true;
          else if (reads.titles.some((t) => sameTitle(t, text))) reads.titleView = view;
          else replace();
        } else if (changed) reset();
        reads.titleView ??= view;
        reads.tries++;
        if (text) {
          reads.titles.push(text);
          reads.visible = Math.max(reads.visible, visible);
        }
      } else {
        // 다 읽은 뒤에도 제목이 바뀌면 다음 이벤트
        const title = v0.value;
        const titles = less ? reads.titles : title ? [title] : [];
        const next =
          reads.titleView &&
          (title
            ? await attempt(ctx, 'event title', async () => {
                if (!changed) {
                  const replaced = await titleReplaced(frame, ctx, reads, tr, view, titles);
                  unsettled = !!reads.other.title;
                  return replaced;
                }
                const { text } = await readRegion(frame, ctx, open, { white: true });
                if (sameTitle(title, text)) reads.titleView = view;
                unsettled = !text;
                return !!text && !sameTitle(title, text);
              })
            : changed);
        if (next) {
          replace();
          return recognizer.recognize(frame, ctx);
        }
      }
      const key = `e${segment}`;
      // 들어온 다음 프레임부터(등장 효과가 끝난 뒤). 선택지는 두 번까지. 대화가 먼저 나오는 이벤트는 단추가 늦게 나오므로,
      // 그동안 단추를 못 찾았으면 나온 뒤에 다시 읽는다(D114)
      const late = reads.choiceReads >= 2;
      // 다음 이벤트의 선택지를 이 이벤트에 적지 않게 미룬다. 제목이 계속 안 읽히면 이 이벤트로 본다(D186)
      reads.waits = unsettled ? reads.waits + 1 : 0;
      const waiting = unsettled && reads.waits <= SETTLE_FRAMES;
      if (frame.kindChanged)
        first = await attempt(ctx, `first dialog key=${key}`, async () => {
          const seen = await viewDialog(frame, ctx);
          if (!seen?.result) return null;
          const own = { ...newReads(), hintSeen: new Set([...before, ...reads.hintSeen]) };
          const hints = await readDialogHints(frame, ctx, own, key, seen);
          return hints.length ? { hints, seen: own.hintSeen } : null;
        });
      const dialog = frame.kindChanged
        ? null
        : await attempt(ctx, `dialog key=${key}`, () => viewDialog(frame, ctx));
      // 결과 창과 함께 뜨는 '힌트 Lv UP'의 스킬 이름판은 단추처럼 생겼다(D209). 창이 막 닫힌 때에도 이름판은 남아 있다
      if (dialog?.result) reads.resultAt = frame.at;
      const showing = frame.at - reads.resultAt < RESULT_LINGER_MS;
      const place = JSON.stringify(occlusions);
      // 막 움직인 프레임에는 창이 아직 앞의 자리에 찍혀 있을 수 있다(D131)
      const moved = !swept.length && reads.under !== null && reads.under !== place;
      if (!frame.kindChanged && !waiting && !showing && (!late || reads.bands < 2 || moved)) {
        const got = await attempt(ctx, `choices key=${key}`, () =>
          readChoices(frame, ctx, key, late),
        );
        if (got) reads.under = got.under ? place : null;
        // 창을 치운 뒤에는 단추가 더 보일 때만 바꾼다
        if (got && (!late || reads.bands < 2 || got.bands > reads.bands)) {
          // 늦게 나온 단추는 등장 효과가 끝난 다음 프레임에 한 번 더 읽는다
          reads.choiceReads = late ? 1 : reads.choiceReads + 1;
          // 단추 없이 읽은 글자는 배경 그림일 수 있다: 단추를 찾으면 그쪽을 쓴다
          if (got.read.length >= reads.choices.length || (got.bands >= 2 && reads.bands < 2)) {
            reads.choices = got.read;
            reads.choicesSeen = got.seen;
          }
          reads.bands = Math.max(reads.bands, got.bands);
        }
      }
      const hints =
        (dialog &&
          (await attempt(ctx, `hint key=${key}`, () =>
            readDialogHints(frame, ctx, reads, key, dialog),
          ))) ||
        [];
      const v = vote();
      if (unsure && (v.votes < AGREE || v.conflict)) return hints;
      unsure = false;
      const { choices } = reads;
      const eventNow = (): RecognitionEvent => ({
        type: 'training-event',
        at: frame.at,
        key,
        title: v.value,
        titleRaw: v.tally.map((t) => t.value),
        choices,
        votes: { title: v.votes, total: v.total },
        ...(reads.condition.energy !== undefined && { energy: reads.condition.energy }),
        ...(reads.condition.moodText !== undefined && { moodText: reads.condition.moodText }),
      });
      let e = eventNow();
      if (!v.value && !choices.length) return hints;
      let sig = contentKey(e);
      if (sig === last) {
        // 제목과 선택지를 다 낸 뒤에만 읽는다: 그것들이 체력과 의욕을 기다리지 않게
        const ready = (reads.choiceReads >= 2 || showing) && !unsettled;
        if (
          !ready ||
          !(await attempt(ctx, `condition key=${key}`, () =>
            readCondition(frame, ctx, reads.condition),
          ))
        )
          return hints;
        e = eventNow();
        sig = contentKey(e);
      }
      last = sig;
      ctx.debug?.(
        `UmaCapture event key=${key} title_len=${v.value?.length ?? 0} votes=${v.votes}/${v.total} choices=${choices.length} hp=${reads.condition.energy ?? 'n'} mood_len=${reads.condition.moodText?.length ?? 'n'}`,
      );
      return [e, ...hints];
    },
  };
  let opened = 0;
  const watchChoices = createChoiceWatch();
  return {
    ...recognizer,
    async recognize(frame, ctx) {
      const events = await recognizer.recognize(frame, ctx);
      if (frame.info.kind !== 'training-event' || menu) return events;
      const choices = await attempt(ctx, 'choice spots', () =>
        watchChoices(frame, ctx, `e${segment}`, reads.choicesSeen),
      );
      const dialog = dialogRect(frame);
      const note = {
        key: `e${segment}`,
        choices,
        avoid: [...(choices ?? []), ...(dialog ? [dialog] : [])],
      };
      if (segment === opened) {
        noteEvent(frame, note);
        return events;
      }
      opened = segment;
      const clear = eventOpened(frame, note);
      noteEvent(frame, { ...note, opened: clear });
      return [clear, ...events];
    },
  };
}
