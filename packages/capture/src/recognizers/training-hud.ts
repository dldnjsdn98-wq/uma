/** 육성 HUD 인식(TRN-02): 시기·남은 턴·스탯·스킬 Pt·의욕·체력 */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  binarizeForOcr,
  findLightBands,
  measureBar,
  regionSignature,
  signatureMaxDiff,
  stripHorizontalLines,
  type BarSpan,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import {
  attempt,
  CHANGED,
  contentKey,
  covered,
  fixDigits,
  MAX_TEXT_READS,
  readRegion,
  region,
  voteKey,
} from './training-region.ts';
import { createCapsReader, noteRoom } from './training-caps.ts';
import { createGoalReader } from './training-goal.ts';
import { readInfirmary } from './training-infirmary.ts';
import { createIslandMainReader, islandMainAreas } from './training-island.ts';
import { createMainButtons } from './training-main.ts';
import { createMenuWatch } from './training-menu.ts';
import {
  createNumberReader,
  PT_RULE,
  STAT_RULE,
  TURNS_RULE,
  type NumberRule,
  type NumberValue,
} from './training-number.ts';
import { noteMain } from './training-spots.ts';

/**
 * 체력 글자 "80/100"(최대 체력이 늘면 "100/110") → 0~100. 막대 테두리에 걸쳐 '/'가 5·-로 읽히거나 빠지므로
 * 숫자만 남겨 끝 세 자리(1xx)를 최대로, 앞에서 1~3자리를 현재로 보는 후보를 만들고,
 * 막대 비율(bar)이 있으면 그와 6 이내로 가장 가까운 후보를 고른다(막대는 끝 오차로 ±1이 흔하다)
 */
export function energyFromText(
  text: string | null | undefined,
  bar?: number | null,
): number | null {
  if (!text) return null;
  const t = fixDigits(text);
  const candidates: number[] = [];
  const push = (hp: number, max: number) => {
    if (max >= 50 && max <= 200 && hp >= 0 && hp <= max)
      candidates.push(Math.round((hp / max) * 100));
  };
  const m = /(\d{1,3})\s*[/／]\s*(\d{2,3})/.exec(t);
  if (m) push(Number(m[1]), Number(m[2]));
  // 막대 비율이 없으면 '/'가 제대로 읽힌 경우만 믿는다
  if (bar == null) return candidates[0] ?? null;
  const digits = t.replace(/\D/g, '');
  const tail = /(1\d\d)$/.exec(digits);
  if (tail) {
    const max = Number(tail[1]);
    const head = digits.slice(0, -3);
    // 현재 값은 앞에서 1~3자리(앞에 잡티 한 글자가 붙은 경우도)
    for (const h of [head, head.slice(1)])
      for (let n = 1; n <= Math.min(3, h.length); n++) push(Number(h.slice(0, n)), max);
  }
  if (!candidates.length) return null;
  const best = candidates.reduce((a, b) => (Math.abs(b - bar) < Math.abs(a - bar) ? b : a));
  return Math.abs(best - bar) <= 6 ? best : null;
}

/** 줄어들 부분이 막대의 이만큼(%)은 돼야 미리보기로 본다. 채운 부분 끝의 번진 한두 열은 미리보기가 아니다 */
const PREVIEW_MIN = 3;

/**
 * 훈련을 고른 화면의 지금 체력(%). 훈련을 고르면 줄어들 만큼이 막대에 어두운 갈색으로 남고(빈 칸은 회색), 글자도 훈련 뒤의
 * 값을 보여 준다(실기기 APK 120: 실제 100 → 80). 지금 체력 = 채운 부분 + 줄어들 부분. 미리보기가 없으면 null
 */
export function energyInPreview(img: RgbaImage, bar: BarSpan): number | null {
  const y0 = Math.floor(img.height * 0.35);
  const n = Math.max(1, Math.ceil(img.height * 0.6) - y0);
  let dark = 0;
  for (let x = bar.x; x < bar.x + bar.width; x++) {
    let sat = 0;
    let val = 0;
    for (let y = y0; y < y0 + n; y++) {
      const o = (y * img.width + x) * 4;
      const [r, g, b] = [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
      sat += Math.max(r, g, b) - Math.min(r, g, b);
      val += Math.max(r, g, b);
    }
    if (sat / n >= 50 && val / n >= 60 && val / n < 180) dark++;
  }
  // 전체 길이는 `measureBar`와 같게: 안쪽 폭 + 둥근 끝이 덮는 자리
  const full = bar.width + img.height * 0.2;
  if ((dark / full) * 100 < PREVIEW_MIN) return null;
  const now = (bar.fill / 100) * full + dark;
  return now >= bar.width - 2 ? 100 : Math.round((now / full) * 100);
}

/** 영역 이름 → 마지막으로 읽은 서명과 글자(서명이 같으면 다시 읽지 않는다) */
export type ReadCache = Map<string, { sig: Uint8Array; text: string | null; tries?: number }>;

const HUD_TEXT = ['date', 'mood'] as const;
const HUD_STATS = ['stat0', 'stat1', 'stat2', 'stat3', 'stat4'] as const;

/**
 * 숫자가 칸 끝에 닿으면 잘린 조각과 구별할 수 없어 조금 넓혀 자른다: 스탯은 숫자 밑동이 칸 아래 끝에 닿고,
 * 남은 턴은 두 자리일 때 앞의 1이 왼쪽 끝에 걸린다(실기기 태블릿: 10 → 0)
 */
function numberCell(name: string, r: Rect): Rect {
  if (name === 'turns') return { ...r, x: r.x - r.width * 0.12, width: r.width * 1.12 };
  return name === 'pt' ? r : { ...r, height: r.height * 1.2 };
}

/**
 * 체력 글자: 막대 아래 테두리에 걸친 "현재 / 최대"(가운데 30~75%, 막대 높이 0.5~1.35). 테두리 줄을 지우고 한 줄 OCR.
 * 영역 서명이 같으면 다시 읽지 않는다
 */
async function readEnergyText(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  bar: Rect,
  cache: ReadCache,
): Promise<string | null> {
  if (!ctx.ocr) return null;
  const rect: Rect = {
    x: bar.x + bar.width * 0.3,
    y: bar.y + bar.height * 0.5,
    width: bar.width * 0.45,
    height: bar.height * 0.85,
  };
  const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  const sig = regionSignature(img);
  const prev = cache.get('energy');
  if (prev && signatureMaxDiff(sig, prev.sig) <= CHANGED) return prev.text;
  const res = await ctx.ocr.recognize(stripHorizontalLines(binarizeForOcr(img)), {
    psm: 7,
    signal: ctx.signal,
  });
  const text = res.text.trim() || null;
  cache.set('energy', { sig, text });
  return text;
}

/** 체력 칸이 덮였는지. 체력 글자는 막대 아래로 조금 걸친다 */
export const energyCovered = (frame: AnalyzedFrame): boolean => {
  const r = region(frame, 'energy');
  return !!r && covered(frame, { ...r, height: r.height * 1.35 });
};

/** 막대를 찾는 폭: 최대 체력이 늘면 오른쪽으로 길어진다(100 → 108에서 9%) */
const barWindow = (er: Rect): Rect => ({
  ...er,
  x: Math.max(0, er.x - er.width * 0.1),
  width: er.width * 1.35,
});

/**
 * 체력(최대치 대비 %): 막대 안 "98/108" 글자가 있으면 그것, 없으면 막대 비율. 막대 양 끝이 뚜렷하지 않으면 틀린 값 대신
 * 비운다(D119). bar·text는 진단용
 */
export async function readHp(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  cache: ReadCache,
  last: number | null,
  menu: boolean,
): Promise<{ energy: number | null; bar: number | null; text: string | null }> {
  const er = region(frame, 'energy');
  if (!er) return { energy: null, bar: null, text: null };
  const win = barWindow(er);
  const img = await ctx.analyzer.crop(frame.info.id, win, 600);
  const span = measureBar(img);
  // 훈련 메뉴에서는 체력이 바뀌지 않는다: 막대가 움직이는 중이라 못 재어도 메인에서 읽은 값이다
  if (!span) return { energy: menu ? last : null, bar: null, text: null };
  const now = energyInPreview(img, span);
  if (now !== null) {
    // 메인에서 읽은 값과 가까우면 그 값(막대는 1~2 어긋난다)
    const energy = last != null && Math.abs(last - now) <= 6 ? last : now;
    return { energy, bar: span.fill, text: null };
  }
  // 훈련 메뉴의 막대와 글자는 훈련 뒤의 값이다. 지능처럼 회복하는 훈련은 채운 부분이 늘어나 지금 값을 알 수 없으니
  // 메인에서 읽은 값을 그대로 둔다(메뉴에서는 체력이 바뀌지 않는다, D137)
  if (menu) return { energy: last, bar: span.fill, text: null };
  const k = win.height / img.height;
  const inner: Rect = { ...er, x: win.x + span.x * k, width: span.width * k };
  // 글자를 읽다가 오류가 나도 막대로 잰 값은 낸다
  const text = await attempt(ctx, 'hud energy', () => readEnergyText(frame, ctx, inner, cache));
  return { energy: energyFromText(text, span.fill) ?? span.fill, bar: span.fill, text };
}

/** 체력 막대가 최대 체력 100일 때의 끝에서 얼마나 길어졌는지. 의욕 단추가 그만큼 오른쪽으로 밀린다. 막대를 못 찾으면 0 */
export async function energyOverrun(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<number> {
  const er = region(frame, 'energy');
  if (!er || energyCovered(frame)) return 0;
  const win = barWindow(er);
  const img = await ctx.analyzer.crop(frame.info.id, win, 600);
  const span = measureBar(img);
  if (!span) return 0;
  const end = win.x + ((span.x + span.width) * win.width) / img.width;
  return Math.max(0, Math.min(er.width * 0.25, end - er.x - er.width));
}

/**
 * 남은 턴 숫자 칸: 칸 위아래(−1.5 ~ +2배 높이)에서 흰 바탕 띠(카드 본문)를 찾아 그 띠만 읽는다.
 * 무인도 등은 첫 평가회 뒤 바로 아래에 주황 바탕 "평가회까지 N턴" 칸이 생겨, 화면비가 다르면 고정 칸이 그쪽 숫자를 읽었다
 * (실기기 태블릿: 실제 9·8·7·6턴 → 6·6·6·9). 본문은 흰 바탕이고 평가회 칸은 주황이라 색으로 가른다. 못 찾으면 고정 칸
 */
async function turnsBody(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<Rect | null> {
  const r = region(frame, 'turns');
  if (!r) return null;
  const a = frame.info.area;
  const top = Math.max(a.y, r.y - r.height * 1.5);
  const bottom = Math.min(a.y + a.height, r.y + r.height * 3);
  const win: Rect = { x: r.x, y: top, width: r.width, height: Math.max(1, bottom - top) };
  const img = await ctx.analyzer.crop(frame.info.id, win, 200);
  const k = img.height / win.height;
  const h = r.height * k;
  const centre = (r.y + r.height / 2 - top) * k;
  const bands = findLightBands(img, {
    left: 0.05,
    right: 0.95,
    minFraction: 0.35,
    minHeight: Math.max(3, Math.round(h * 0.5)),
  }).filter((b) => b.height <= h * 1.8);
  if (!bands.length) return r;
  const best = bands.reduce((p, b) =>
    Math.abs(b.y + b.height / 2 - centre) < Math.abs(p.y + p.height / 2 - centre) ? b : p,
  );
  return { x: r.x, y: top + best.y / k, width: r.width, height: best.height / k };
}

/** 남은 턴 칸에 숫자 대신 '실전'이 적혔는지(레이스만 할 수 있는 날). 그림이 그대로면 앞의 답을 쓰고, 아니라는 답은 몇 번 다시 본다 */
function createRaceDayReader() {
  let last: { sig: Uint8Array; yes: boolean; tries: number } | null = null;
  return async (frame: AnalyzedFrame, ctx: RecognizerContext): Promise<boolean> => {
    const rect = region(frame, 'turns');
    if (!rect || covered(frame, rect)) return false;
    const settled = last && (last.yes || last.tries >= RACE_TRIES);
    const r = await readRegion(frame, ctx, rect, { skipIf: settled ? last!.sig : null });
    if (r.skipped) return last!.yes;
    const same = !!last && signatureMaxDiff(r.sig, last.sig) <= CHANGED;
    const yes = /실.?전/.test(voteKey(r.text ?? ''));
    last = { sig: r.sig, yes, tries: same ? last!.tries + 1 : 1 };
    return yes;
  };
}
const RACE_TRIES = 3;

type Hp = Awaited<ReturnType<typeof readHp>>;

/** 시기로 읽히는 글자인지. 아니면 잘못 읽은 것이다. 뜻은 domain의 `parseTrainingDate`가 정한다 */
const isDate = (text: string) => {
  const t = text.normalize('NFKC').replace(/\s/g, '');
  const month = Number(/(\d{1,2})월/.exec(t)?.[1]);
  return (
    /데뷔|파이널|final/i.test(t) ||
    (/주니어|클래식|시니어/.test(t) && /[전후]반/.test(t) && month >= 1 && month <= 12)
  );
};

/** 데뷔 전의 턴 key에서 남은 턴을 뺀 것: 그 프레임에서 남은 턴만 못 읽은 것이다 */
const withoutTurns = (key: string) => (key.includes('|') ? `${key.split('|')[0]}|` : null);

/** 목표 칸 읽기를 미루는 프레임 수 */
const GOAL_WAIT = 2;

/** 육성 HUD(TRN-02): 시기·남은 턴·스탯 5종·스킬 Pt·의욕·체력 막대. 힌트 문구가 떠 있는 화면에서도 읽는다 */
export function trainingHudRecognizer(): ScreenRecognizer {
  // 시기 글자가 바뀌면 새 key(턴마다 기록 하나). 영역 서명이 같으면 다시 읽지 않는다.
  // 데뷔 전에는 시기 글자가 늘 같아 남은 턴으로도 가른다(D106). 남은 턴을 잘못 읽어 key가 늘어도 상태 계산이 같은 턴으로 모은다
  let segment = 0;
  const cache: ReadCache = new Map();
  const numbers = createNumberReader();
  let last = '';
  /** 목표를 뺀 마지막 사건 */
  let lastRest = '';
  /** 값이 이어서 바뀐 프레임 수 */
  let busy = 0;
  let dateKey = '';
  /** 의욕과 체력을 덮이지 않은 채 본 턴 */
  let moodAt = '';
  let hpAt = '';
  /** 체력을 본 뒤로 육성 화면을 떠나지 않았는지. 턴은 훈련 장면이나 이벤트를 거쳐야 넘어간다 */
  let stayed = false;
  let lastHp: Hp = { energy: null, bar: null, text: null };
  /** 같은 턴에 바뀐 체력을 처음 본 것. 다음 프레임도 같아야 받는다 */
  let newHp: number | null = null;
  const inMenu = createMenuWatch();
  const readGoal = createGoalReader();
  const readRaceDay = createRaceDayReader();
  const readIslandMain = createIslandMainReader();
  const mainButtons = createMainButtons();
  const readCaps = createCapsReader();
  return {
    id: 'training:hud',
    kinds: ['training-hud', 'training-hint'],
    async recognize(frame, ctx) {
      const read = async (name: string) => {
        const rect = region(frame, name);
        const prev = cache.get(name);
        // 우리 패널이 덮은 칸은 읽지 않고 앞의 값을 지킨다(D85)
        if (!rect || covered(frame, rect)) return prev?.text ?? null;
        // 아직 한 번도 못 읽었으면 그림이 그대로여도 몇 번은 다시 읽는다(D317)
        // 화면이 바뀌는 중에 잘못 읽은 시기도 그렇다: 그대로 두면 그림이 바뀔 때까지 턴을 모른다(D486)
        const known = !!prev?.text && (name !== 'date' || isDate(prev.text));
        const settled = !!prev && (known || (prev.tries ?? 0) >= MAX_TEXT_READS);
        const r = await readRegion(frame, ctx, rect, {
          skipIf: settled ? prev.sig : null,
          // 기분 단추는 색 바탕 위 흰(크림색) 글씨
          white: name === 'mood',
        });
        if (r.skipped) return prev!.text;
        // 못 읽었으면 이전 값을 지우지 않는다(서명만 갱신하면 다음에 다시 읽지 않으므로 그대로 둔다)
        const same = !!prev && signatureMaxDiff(r.sig, prev.sig) <= CHANGED;
        const tries = same ? (prev.tries ?? 0) + 1 : 1;
        if (r.text !== null) cache.set(name, { sig: r.sig, text: r.text, tries });
        else if (!known) cache.set(name, { sig: r.sig, text: prev?.text ?? null, tries });
        return r.text ?? prev?.text ?? null;
      };
      const readNumber = async (name: string, rule: NumberRule) => {
        const slot = region(frame, name);
        // 가려진 칸의 값은 이 화면에서 읽은 것이 아니다(agree 0): 새 육성에서도 앞 육성의 값이 남는다(D126)
        const unread = () => ({ value: numbers.last(name).value, agree: 0 });
        if (!slot || covered(frame, slot)) return unread();
        const rect = name === 'turns' ? await turnsBody(frame, ctx) : slot;
        if (!rect || covered(frame, rect)) return unread();
        return (
          (await attempt(ctx, `hud ${name}`, () =>
            numbers.read(frame, ctx, name, numberCell(name, rect), rule),
          )) ?? unread()
        );
      };
      const texts: Record<string, string | null> = {};
      // 한 칸에서 난 글자 인식 오류로 나머지 값을 잃지 않는다. 그 칸은 앞의 값을 지키고 다음 프레임에 다시 읽는다(D68).
      // 시기는 그림이 바뀌었을 때만 읽으니, 아는 시기가 있는데 실패하면 턴이 넘어갔을 수 있다: 새 턴의 값을 앞 턴에 적지
      // 않게 이 프레임은 버린다
      for (const n of HUD_TEXT) {
        const known = cache.get(n)?.text ?? null;
        texts[n] =
          n === 'date' && known
            ? await read(n)
            : ((await attempt(ctx, `hud ${n}`, () => read(n))) ?? known);
      }
      const turns = await readNumber('turns', TURNS_RULE);
      // 숫자 대신 '실전'이면 레이스만 할 수 있는 날이다: 남은 턴 0(D332). 숫자 0은 잘못 읽은 것이다
      const raceDay =
        turns.agree === 0 &&
        ((await attempt(ctx, 'hud race', () => readRaceDay(frame, ctx))) ?? false);
      // 남은 턴은 앞의 값으로 메우지 않는다: 턴이 넘어갔는데 앞 턴으로 적힌다(D106)
      const turnsLeft = raceDay ? 0 : turns.agree > 0 && turns.value ? turns.value : null;
      const stats: NumberValue[] = [];
      for (const n of HUD_STATS) stats.push(await readNumber(n, STAT_RULE));
      const skillPt = await readNumber('pt', PT_RULE);
      const menu = await inMenu(frame, ctx);
      const date = voteKey(texts['date'] ?? '');
      const dk = date.includes('데뷔') ? `${date}|${turnsLeft ?? ''}` : date;
      if (dk && dk !== dateKey) {
        if (dateKey) segment++;
        dateKey = dk;
      }
      // 앞 턴의 체력은 이번 턴의 것이 아니다. 메뉴의 막대만으로는 지금 체력을 모르므로 비운다(D409)
      if (frame.kindChanged) stayed = false;
      // 떠나지 않은 채 턴 글자를 못 읽었거나(lost) 이제 읽은 것이면 같은 턴이다
      const lost = stayed && hpAt !== dateKey && dateKey === withoutTurns(hpAt);
      const found = stayed && (!hpAt || hpAt === withoutTurns(dateKey));
      const sameTurn = hpAt === dateKey || lost || found;
      const hpNow = energyCovered(frame)
        ? lastHp
        : await readHp(frame, ctx, cache, sameTurn ? lastHp.energy : null, menu);
      // 훈련 메뉴가 뜨는 첫 프레임에는 [돌아간다]가 아직 없어 메인으로 보이는데, 막대는 이미 훈련 뒤의 예상 체력이다(D396).
      // 메인에서 체력을 읽은 턴이면, 바뀐 값은 이어진 두 프레임이 같을 때만 받는다. 그사이 메뉴로 드러나면 버린다
      const { energy: was } = lastHp;
      const changed =
        !menu && sameTurn && was !== null && hpNow.energy !== null && hpNow.energy !== was;
      const hp = changed && hpNow.energy !== newHp ? { ...hpNow, energy: was } : hpNow;
      newHp = changed ? hpNow.energy : null;
      lastHp = hp.energy === null && sameTurn ? { ...hp, energy: was } : hp;
      // 덮인 채 턴이 넘어갔으면 앞에서 읽은 의욕과 체력은 지난 턴의 것이다(D350)
      const moodRect = region(frame, 'mood');
      const moodHidden = !!moodRect && covered(frame, moodRect);
      if (!moodHidden) moodAt = dateKey;
      // 남은 턴을 못 읽은 프레임으로는 턴을 옮기지 않는다: 다음 턴까지 이어 쓰게 된다
      if (!energyCovered(frame) && !lost) {
        hpAt = dateKey;
        stayed = true;
      }
      const e: RecognitionEvent = {
        type: 'training-hud',
        at: frame.at,
        key: `h${segment}`,
        dateText: texts['date'] ?? null,
        turnsLeft,
        stats: stats.map((v) => v.value),
        skillPt: skillPt.value,
        moodText: moodHidden && moodAt !== dateKey ? null : (texts['mood'] ?? null),
        energy: sameTurn || hpAt === dateKey ? hp.energy : null,
        agree: { stats: stats.map((v) => v.agree), skillPt: skillPt.agree },
      };
      // 목표 글자는 다른 값이 그대로인 프레임에서 읽는다: 바뀐 턴·스탯이 글자 인식을 기다리지 않게. 계속 바뀌면 더 미루지 않는다
      const rest = contentKey(e);
      const quiet = rest === lastRest;
      busy = quiet ? 0 : busy + 1;
      // 덧붙이는 칸이다: 여기서 난 오류로 나머지 값을 잃지 않는다
      const goal = await attempt(ctx, 'goal', () =>
        readGoal(frame, ctx, quiet || busy > GOAL_WAIT),
      );
      const turn = { key: dateKey, ...(dateKey.includes('데뷔') && { debut: turnsLeft }) };
      const statCaps = await attempt(ctx, 'hud caps', () => readCaps(frame, ctx, turn, stats));
      if (statCaps) noteRoom(frame, stats, statCaps);
      const islandMain =
        !menu && (await attempt(ctx, 'island main', () => readIslandMain(frame, ctx, dateKey)));
      const main = !menu && frame.info.kind === 'training-hud';
      const infirmary = main
        ? await attempt(ctx, 'infirmary', () => readInfirmary(frame, ctx))
        : undefined;
      const soft = await attempt(ctx, 'main buttons', () => mainButtons(frame, ctx, main));
      if (main)
        noteMain(frame, { avoid: islandMain ? islandMainAreas(frame) : [], soft: soft ?? [] });
      const full: RecognitionEvent = {
        ...e,
        ...(goal && { goal }),
        ...(islandMain && { islandMain }),
        ...(statCaps && { statCaps }),
        ...(typeof infirmary === 'boolean' && { infirmary }),
      };
      const sig = contentKey(full);
      if (sig === last) return [];
      last = sig;
      lastRest = rest;
      // 진단(숫자만): 글자 원문은 남기지 않고 길이만
      ctx.debug?.(
        `UmaCapture hud key=${e.key} date_len=${e.dateText?.length ?? 0} left=${e.turnsLeft ?? 'n'} hp=${e.energy ?? 'n'} stats=${e.stats.map((v) => v ?? 'n').join(',')} pt=${e.skillPt ?? 'n'} mood_len=${e.moodText?.length ?? 0} hpbar=${hp.bar ?? 'n'} hptxt=${hp.text?.replace(/\D/g, '') || 'n'} agree=${[...stats, skillPt].map((v) => v.agree).join(',')}${islandMain ? ` isle=${islandMain.goal ?? '-'}/${islandMain.left ?? 'n'}/${+islandMain.done}/${islandMain.raceGain ?? 'n'}` : ''}${statCaps ? ` caps=${statCaps.map((v) => v ?? 'n').join(',')}` : ''}${main ? ` infirmary=${typeof infirmary === 'boolean' ? +infirmary : 'n'}` : ''}`,
      );
      return [full];
    },
  };
}
