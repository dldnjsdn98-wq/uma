/**
 * 육성 화면 인식기(T15, TRN-01~04). 화면의 글자·숫자·그림만 읽어 사건으로 낸다.
 * 이벤트·스킬 DB 대조와 세션 상태는 `@uma/domain/training`이 한다(안드로이드 T19도 이 인식기를 그대로 쓴다).
 *
 * - 글자 영역은 화면 프로필의 `regions`(정규화 사각형)에서 읽는다. 게임 UI가 바뀌면 프로필만 고친다.
 * - OCR은 느리다: 영역 서명이 바뀐 때만 다시 읽고(HUD), 표가 모이면 그만 읽는다(이벤트·힌트·스킬).
 * - 화면에 들어올 때마다(종류가 바뀌면) 새 key. 같은 화면에서 글자 영역이 크게 바뀌어도 새 key.
 * - 프레임은 메모리에서만 다룬다. 게임에 입력을 보내지 않는다.
 */
import type { CandidateAlternative, RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import {
  barFill,
  binarizeForOcr,
  findLightBands,
  binarizeWhitish,
  majorityVote,
  normRect,
  regionSignature,
  signatureDiff,
  signatureMaxDiff,
  stripHorizontalLines,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { cleanOcrText } from './factor.ts';
import { alternativesOf } from './ownership.ts';

/** 서명 칸 하나라도 이만큼 바뀌면 글자가 바뀐 것으로 본다(HUD 다시 읽기) */
const CHANGED = 14;
/** 서명 평균 차이가 이보다 크면 다른 글자(같은 화면에서 다음 이벤트·다음 힌트) */
const NEW_TEXT = 12;
/** 글자 표가 이만큼 같으면 그만 읽는다 */
const AGREE = 2;
const MAX_TEXT_READS = 5;

const voteKey = (s: string) => s.replace(/\s+/g, '');

function region(frame: AnalyzedFrame, name: string): Rect | null {
  const r = frame.info.layout?.regions?.[name];
  return r ? normRect(r, frame.info.area) : null;
}

/** 영역을 잘라 이진화해 한 줄 OCR. 서명도 같이 돌려준다 */
async function readRegion(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  rect: Rect,
  opts: {
    numeric?: boolean;
    skipIf?: Uint8Array | null;
    /** 채도 높은 바탕 위 흰 글씨일 수 있음: 밝기 이진화와 흰빛 이진화를 둘 다 읽어 OCR 신뢰도가 높은 쪽 */
    white?: boolean;
  } = {},
): Promise<{ text: string | null; sig: Uint8Array; skipped: boolean }> {
  const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  const sig = regionSignature(img);
  if (opts.skipIf && signatureMaxDiff(sig, opts.skipIf) <= CHANGED)
    return { text: null, sig, skipped: true };
  if (!ctx.ocr) return { text: null, sig, skipped: false };
  // 글자가 없는 평평한 영역(빈 선택지 칸 등)은 읽지 않는다(JPEG 잡음이 글자로 읽히지 않게)
  let lo = 255;
  let hi = 0;
  for (const v of sig) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (hi - lo < 12) return { text: null, sig, skipped: false };
  const read = async (bin: typeof img) => {
    const res = await ctx.ocr!.recognize(bin, { psm: 7, signal: ctx.signal });
    const conf = res.lines.length
      ? res.lines.reduce((sum, l) => sum + l.confidence, 0) / res.lines.length
      : 0;
    return { text: cleanOcrText(res.text), conf };
  };
  // 실기기 이벤트 제목·기분은 채도 높은 띠·단추 위 흰 글씨다: 밝기(Otsu) 이진화가 띠와 배경 장면을 가르면
  // 글자가 깨진다. 흰빛 이진화도 읽어 신뢰도가 높은 쪽(폴드 실측: 제목 3/3·기분 3/3)
  let best = await read(binarizeForOcr(img));
  if (opts.white) {
    const alt = await read(binarizeWhitish(img));
    if (alt.text && (!best.text || alt.conf > best.conf)) best = alt;
  }
  let text = best.text;
  if (opts.numeric) text = text.replace(/[^\dOolI|]/g, '');
  return { text: text || null, sig, skipped: false };
}

const toNumber = (s: string | null, max = 9999): number | null => {
  if (!s) return null;
  const t = s.replace(/[oO]/g, '0').replace(/[lI|]/g, '1').replace(/\D/g, '');
  if (!t) return null;
  const n = Number(t);
  return n <= max ? n : null;
};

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
  const t = text.replace(/[oO]/g, '0').replace(/[lI|]/g, '1');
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

/**
 * 막대 비율 보정: 97 이상은 가득, 3 이하는 빔, 그 사이는 1 뺀다. 채운 부분 끝의 둥근 머리 때문에 막대만 재면 1~1.5 높게 나온다
 * (실기기 APK 108 85→86·90→91, 폴드 80→81). 글자를 읽으면 글자가 우선
 */
export const snapBar = (v: number): number => (v >= 97 ? 100 : v <= 3 ? 0 : v - 1);

// ── 육성 HUD ────────────────────────────────────────────────────────────────

const HUD_TEXT = ['date', 'turns', 'mood'] as const;
const HUD_NUM = ['stat0', 'stat1', 'stat2', 'stat3', 'stat4', 'pt'] as const;

/**
 * 체력 글자: 막대 아래 테두리에 걸친 "현재 / 최대"(가운데 30~75%, 막대 높이 0.5~1.35). 테두리 줄을 지우고 한 줄 OCR.
 * 영역 서명이 같으면 다시 읽지 않는다
 */
async function readEnergyText(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  bar: Rect,
  cache: Map<string, { sig: Uint8Array; text: string | null }>,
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

/** 육성 HUD(TRN-02): 시기·남은 턴·스탯 5종·스킬 Pt·의욕·체력 막대. 힌트 문구가 떠 있는 화면에서도 읽는다 */
export function trainingHudRecognizer(): ScreenRecognizer {
  // 시기 글자가 바뀌면 새 key(턴마다 기록 하나). 영역 서명이 같으면 다시 읽지 않는다
  let segment = 0;
  const cache = new Map<string, { sig: Uint8Array; text: string | null }>();
  let last = '';
  let dateKey = '';
  return {
    id: 'training:hud',
    kinds: ['training-hud', 'training-hint'],
    async recognize(frame, ctx) {
      const read = async (name: string, numeric: boolean) => {
        const rect = name === 'turns' ? await turnsBody(frame, ctx) : region(frame, name);
        if (!rect) return null;
        const prev = cache.get(name);
        const r = await readRegion(frame, ctx, rect, {
          numeric,
          skipIf: prev?.sig ?? null,
          // 기분 단추는 색 바탕 위 흰(크림색) 글씨
          white: name === 'mood',
        });
        if (r.skipped) return prev!.text;
        // 못 읽었으면 이전 값을 지우지 않는다(서명만 갱신하면 다음에 다시 읽지 않으므로 그대로 둔다)
        if (r.text !== null || !prev) cache.set(name, { sig: r.sig, text: r.text });
        return r.text ?? prev?.text ?? null;
      };
      const texts: Record<string, string | null> = {};
      for (const n of HUD_TEXT) texts[n] = await read(n, false);
      for (const n of HUD_NUM) texts[n] = await read(n, true);
      let energy: number | null = null;
      let bar: number | null = null;
      let hpText: string | null = null;
      const er = region(frame, 'energy');
      if (er) {
        // 막대 안 "100/100" 글자가 있으면 그것(실기기: 막대 비율은 끝 둥근 모서리 때문에 99로 읽혔다), 없으면 막대 비율
        bar = barFill(await ctx.analyzer.crop(frame.info.id, er, 400));
        hpText = await readEnergyText(frame, ctx, er, cache);
        energy = energyFromText(hpText, bar) ?? snapBar(bar);
      }
      const dk = voteKey(texts['date'] ?? '');
      if (dk && dk !== dateKey) {
        if (dateKey) segment++;
        dateKey = dk;
      }
      const e: RecognitionEvent = {
        type: 'training-hud',
        at: frame.at,
        key: `h${segment}`,
        dateText: texts['date'] ?? null,
        turnsLeft: toNumber(texts['turns'] ?? null, 99),
        stats: [0, 1, 2, 3, 4].map((i) => toNumber(texts[`stat${i}`] ?? null, 2000)),
        skillPt: toNumber(texts['pt'] ?? null, 9999),
        moodText: texts['mood'] ?? null,
        energy,
      };
      const sig = JSON.stringify({ ...e, at: 0 });
      if (sig === last) return [];
      last = sig;
      // 진단(숫자만): 글자 원문은 남기지 않고 길이만
      ctx.debug?.(
        `UmaCapture hud key=${e.key} date_len=${e.dateText?.length ?? 0} left=${e.turnsLeft ?? 'n'} hp=${e.energy ?? 'n'} stats=${e.stats.map((v) => v ?? 'n').join(',')} pt=${e.skillPt ?? 'n'} mood_len=${e.moodText?.length ?? 0} hpbar=${bar ?? 'n'} hptxt=${hpText?.replace(/\D/g, '') || 'n'}`,
      );
      return [e];
    },
  };
}

// ── 이벤트 화면 ─────────────────────────────────────────────────────────────

/** 힌트 결과 문구: "「X」의 힌트 Lv이 N 올랐다", "힌트 Lv UP: X +N"(선택지의 '힌트' 낱말만으로는 고르지 않는다) */
const HINT_RESULT = /힌트\s*(?:L\s*[vV]|레벨)|힌트.*올랐/;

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
): Promise<{ bands: Rect[]; window: Rect | null }> {
  const g = choiceGeometry(frame);
  if (!g) return { bands: [], window: null };
  const top = g.clampY(g.c0.y - 2.5 * g.step);
  const bottom = g.clampY(g.c1.y + g.c1.height + 3 * g.step);
  const window: Rect = {
    x: g.a.x + g.a.width * 0.03,
    y: top,
    width: g.a.width * 0.94,
    height: Math.max(1, bottom - top),
  };
  const maxWidth = 400;
  const img = await ctx.analyzer.crop(frame.info.id, window, maxWidth);
  const k = img.width / window.width;
  const slotH = g.c0.height * k;
  const bands = findLightBands(img, { minHeight: Math.max(3, Math.round(slotH * 0.6)) }).filter(
    (b) => b.height <= slotH * 2.2,
  );
  return {
    window,
    // 가로는 보정된 칸 범위(왼쪽 아이콘 제외)를 그대로 쓰고, 세로만 찾은 띠로 바꾼다
    bands: bands.slice(0, 5).map((b) => ({
      x: g.c0.x,
      y: window.y + b.y / k,
      width: g.c0.width,
      height: b.height / k,
    })),
  };
}

/** 대화창(선택 결과·힌트 문구) 자리: 둘째 칸 아래 0.8간격부터 3.2간격 */
function dialogRect(frame: AnalyzedFrame): Rect | null {
  const g = choiceGeometry(frame);
  if (!g) return null;
  const top = g.clampY(g.c1.y + 0.8 * g.step);
  const bottom = g.clampY(g.c1.y + 4 * g.step);
  if (bottom - top < g.step) return null;
  return { x: g.a.x + g.a.width * 0.05, y: top, width: g.a.width * 0.9, height: bottom - top };
}

/** 이벤트 화면(TRN-04): 제목(다수결)과 선택지 원문 */
export function trainingEventRecognizer(): ScreenRecognizer {
  let segment = 0;
  let titleSig: Uint8Array | null = null;
  let titles: string[] = [];
  let tries = 0;
  let choices: string[] = [];
  let choiceReads = 0;
  let hintReads = 0;
  let dialogSig: Uint8Array | null = null;
  let hintSeen = new Set<string>();
  let last = '';
  const reset = () => {
    segment++;
    titleSig = null;
    titles = [];
    tries = 0;
    choices = [];
    choiceReads = 0;
    hintReads = 0;
    dialogSig = null;
    hintSeen = new Set();
  };
  return {
    id: 'training:event',
    kinds: ['training-event'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) reset();
      const tr = region(frame, 'title');
      if (!tr) return [];
      const vote = () => majorityVote(titles, voteKey);
      const v0 = vote();
      const done = v0.votes >= AGREE && !v0.conflict;
      if (!done && tries < MAX_TEXT_READS) {
        const r = await readRegion(frame, ctx, tr, { white: true });
        if (titleSig && signatureDiff(r.sig, titleSig) > NEW_TEXT) reset();
        titleSig ??= r.sig;
        tries++;
        if (r.text) titles.push(r.text);
      } else {
        // 다 읽은 뒤에도 제목 영역이 크게 바뀌면 다음 이벤트
        const img = await ctx.analyzer.crop(frame.info.id, tr, 4096);
        if (titleSig && signatureDiff(regionSignature(img), titleSig) > NEW_TEXT) {
          reset();
          return this.recognize(frame, ctx);
        }
      }
      // 선택지: 들어온 다음 프레임부터(등장 효과가 끝난 뒤) 두 번까지.
      // 단추를 색(밝은 가로 띠)으로 찾는다: 기기 화면비에 따라 단추 높이가 달라 고정 칸이 빗나갔다(태블릿 choices=0)
      const out: RecognitionEvent[] = [];
      if (!frame.kindChanged && choiceReads < 2) {
        const found = await findChoices(frame, ctx);
        let read: string[] = [];
        if (found.bands.length) {
          for (const b of found.bands) {
            const r = await readRegion(frame, ctx, b);
            if (r.text && r.text.length >= 2) read.push(r.text);
          }
        } else {
          for (let i = 0; i < 5; i++) {
            const cr = region(frame, `choice${i}`);
            if (!cr) break;
            const r = await readRegion(frame, ctx, cr);
            if (r.text && r.text.length >= 2) read.push(r.text);
          }
        }
        read = read.filter((t) => !/힌트/.test(t));
        choiceReads++;
        if (read.length >= choices.length) choices = read;
        ctx.debug?.(
          `UmaCapture choices key=e${segment} bands=${found.bands.length} read=${read.length} window=${found.window ? 1 : 0}`,
        );
      }
      // 힌트 문구: 선택 뒤 결과 화면(같은 이벤트 화면)의 대화창에 "힌트 Lv UP: 이름 +n"이 나온다
      // 선택지가 있었던 이벤트도(실기기: '성장의 힌트' 선택지 1개 → 결과 「X」의 힌트 Lv이 4 올랐다를 놓침) 결과 창을 본다
      if (!frame.kindChanged && hintReads < MAX_TEXT_READS) {
        const dr = dialogRect(frame);
        if (dr && ctx.ocr) {
          const img = await ctx.analyzer.crop(frame.info.id, dr, 4096);
          const sig = regionSignature(img);
          if (!dialogSig || signatureMaxDiff(sig, dialogSig) > CHANGED) {
            dialogSig = sig;
            hintReads++;
            const res = await ctx.ocr.recognize(binarizeForOcr(img), {
              psm: 6,
              signal: ctx.signal,
            });
            const lines = res.lines
              .map((l) => cleanOcrText(l.text))
              .filter((t) => HINT_RESULT.test(t));
            for (const text of lines) {
              const k = voteKey(text);
              if (hintSeen.has(k)) continue;
              hintSeen.add(k);
              const hint: RecognitionEvent = {
                type: 'training-hint',
                at: frame.at,
                key: `e${segment}:${hintSeen.size}`,
                text,
                raw: [text],
                votes: { text: 1, total: 1 },
              };
              out.push(hint);
              ctx.debug?.(
                `UmaCapture hint key=${hint.key} text_len=${text.length} votes=1/1 from=event`,
              );
            }
          }
        }
      }
      const v = vote();
      const e: RecognitionEvent = {
        type: 'training-event',
        at: frame.at,
        key: `e${segment}`,
        title: v.value,
        titleRaw: v.tally.map((t) => t.value),
        choices,
        votes: { title: v.votes, total: v.total },
      };
      const sig = JSON.stringify({ ...e, at: 0 });
      if (sig === last || (!v.value && !choices.length)) return out;
      last = sig;
      ctx.debug?.(
        `UmaCapture event key=${e.key} title_len=${v.value?.length ?? 0} votes=${v.votes}/${v.total} choices=${choices.length}`,
      );
      return [e, ...out];
    },
  };
}

// ── 힌트 문구 ───────────────────────────────────────────────────────────────

/** 힌트 획득 문구(TRN-03). 문구가 바뀌면(연달아 두 개) 새 key */
export function trainingHintRecognizer(): ScreenRecognizer {
  let segment = 0;
  let sig0: Uint8Array | null = null;
  let reads: string[] = [];
  let tries = 0;
  let last = '';
  const reset = () => {
    segment++;
    sig0 = null;
    reads = [];
    tries = 0;
  };
  return {
    id: 'training:hint',
    kinds: ['training-hint'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) reset();
      const rect = region(frame, 'hint');
      if (!rect) return [];
      const v0 = majorityVote(reads, voteKey);
      if (v0.votes >= AGREE && !v0.conflict) {
        const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
        if (!sig0 || signatureDiff(regionSignature(img), sig0) <= NEW_TEXT) return [];
        reset();
      }
      if (tries >= MAX_TEXT_READS) return [];
      const r = await readRegion(frame, ctx, rect);
      if (sig0 && signatureDiff(r.sig, sig0) > NEW_TEXT) reset();
      sig0 ??= r.sig;
      tries++;
      if (r.text) reads.push(r.text);
      const v = majorityVote(reads, voteKey);
      if (!v.value) return [];
      const e: RecognitionEvent = {
        type: 'training-hint',
        at: frame.at,
        key: `n${segment}`,
        text: v.value,
        raw: v.tally.map((t) => t.value),
        votes: { text: v.votes, total: v.total },
      };
      const s = JSON.stringify({ ...e, at: 0 });
      if (s === last) return [];
      last = s;
      ctx.debug?.(
        `UmaCapture hint key=${e.key} text_len=${v.value.length} votes=${v.votes}/${v.total}`,
      );
      return [e];
    },
  };
}

// ── 스킬 화면(목록) ─────────────────────────────────────────────────────────

interface SkillRowTrack {
  names: string[];
  lvs: (number | null)[];
  costs: (number | null)[];
  tries: number;
  last: string;
}

/**
 * 육성 중 스킬 화면(TRN-03): 줄마다 이름·힌트 Lv·필요 Pt. 스크롤 추적으로 같은 줄을 알아본다.
 * 줄 위치는 프로필 regions의 'row0.name'·'row0.lv'·'row0.cost'와 다음 줄 'row1.name'(간격)으로 정한다.
 */
export function trainingSkillsRecognizer(): ScreenRecognizer {
  let segment = 0;
  let offset = 0;
  let rows = new Map<number, SkillRowTrack>();
  return {
    id: 'training:skills',
    kinds: ['training-skills'],
    async recognize(frame, ctx) {
      const { info } = frame;
      const list = info.list;
      const n0 = region(frame, 'row0.name');
      const n1 = region(frame, 'row1.name');
      const lv0 = region(frame, 'row0.lv');
      const c0 = region(frame, 'row0.cost');
      if (!list || !n0 || !n1) return [];
      if (frame.kindChanged || !info.scroll || !info.scroll.ok) {
        segment++;
        offset = 0;
        rows = new Map();
      } else offset += info.scroll.dy;
      const step = n1.y - n0.y;
      if (step <= 0) return [];
      const phase = ((offset % step) + step) % step;
      const out: RecognitionEvent[] = [];
      for (let k = -1; k * step < list.height + step; k++) {
        const dy = k * step - phase;
        const top = n0.y + dy;
        const bottom = Math.max(top + n0.height, lv0 ? lv0.y + dy + lv0.height : 0);
        if (top < list.y || bottom > list.y + list.height) continue;
        const index = Math.round((n0.y + dy - n0.y + offset) / step);
        let t = rows.get(index);
        if (!t) {
          t = { names: [], lvs: [], costs: [], tries: 0, last: '' };
          rows.set(index, t);
        }
        const v = majorityVote(t.names, voteKey);
        if ((v.votes < AGREE || v.conflict) && t.tries < MAX_TEXT_READS) {
          t.tries++;
          const name = await readRegion(frame, ctx, { ...n0, y: n0.y + dy });
          if (name.text && name.text.length >= 2) t.names.push(name.text);
          if (lv0) {
            const lv = await readRegion(frame, ctx, { ...lv0, y: lv0.y + dy });
            // "힌트 Lv3": 끝 숫자 하나(Lv 글자가 숫자로 읽혀도 마지막 자리가 단계)
            const d = lv.text ? /(\d)\D*$/.exec(lv.text) : null;
            t.lvs.push(d ? Math.min(5, Number(d[1])) : lv.text ? null : 0);
          }
          if (c0) {
            const c = await readRegion(frame, ctx, { ...c0, y: c0.y + dy }, { numeric: true });
            t.costs.push(toNumber(c.text, 9999));
          }
        }
        const nv = majorityVote(t.names, voteKey);
        if (!nv.value) continue;
        const e: RecognitionEvent = {
          type: 'training-skill',
          at: frame.at,
          key: `k${segment}:${index}`,
          name: nv.value,
          hintLv: majorityVote(t.lvs).value,
          cost: majorityVote(t.costs).value,
          raw: nv.tally.map((x) => x.value),
        };
        const s = JSON.stringify({ ...e, at: 0 });
        if (s === t.last) continue;
        t.last = s;
        ctx.debug?.(
          `UmaCapture skill key=${e.key} name_len=${nv.value.length} votes=${nv.votes}/${nv.total} lv=${e.hintLv ?? 'n'} sp=${e.cost ?? 'n'}`,
        );
        out.push(e);
      }
      return out;
    },
  };
}

// ── 육성 시작 확인 화면 ─────────────────────────────────────────────────────

/** 시작 화면에서 그림 대조를 하는 프레임 수(ORB는 비싸다) */
const START_MATCH_FRAMES = 3;

/**
 * 육성 시작 확인 화면(TRN-01): 육성마·서포트 6장·부모 2명 그림을 ORB로 대조한다.
 * 칸 위치는 regions 'trainee'·'support0'~'support5'·'parent0'·'parent1'.
 */
export function trainingStartRecognizer(): ScreenRecognizer {
  let segment = 0;
  let frames = 0;
  let slots = new Map<string, Map<string, number>>();
  const add = (slot: string, hits: { id: string; count: number }[]) => {
    const m = slots.get(slot) ?? new Map<string, number>();
    slots.set(slot, m);
    for (const h of hits) m.set(h.id, (m.get(h.id) ?? 0) + h.count);
  };
  const alts = (slot: string): CandidateAlternative[] => {
    const m = slots.get(slot);
    if (!m || !m.size) return [];
    const best = new Map<string, number>();
    // 프레임 평균 일치 수로 점수를 매긴다
    for (const [id, c] of m) best.set(id, c / Math.max(1, frames));
    return alternativesOf({ hits: best }).slice(0, 3);
  };
  return {
    id: 'training:start',
    kinds: ['training-start'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) {
        segment++;
        frames = 0;
        slots = new Map();
      }
      if (frames >= START_MATCH_FRAMES) return [];
      frames++;
      const layout: ScreenLayout | null = frame.info.layout;
      const names = Object.keys(layout?.regions ?? {});
      const match = async (slot: string, kind: 'cards' | 'supports') => {
        const rect = region(frame, slot);
        if (!rect) return;
        const groups = await ctx.analyzer.match(frame.info.id, rect, kind);
        // 칸 안에서 가장 많이 맞은 묶음 하나
        const g = groups
          .map((x) => ({ x, top: Math.max(0, ...x.hits.map((h) => h.count)) }))
          .sort((a, b) => b.top - a.top)[0];
        if (g) add(slot, g.x.hits);
      };
      if (names.includes('trainee')) await match('trainee', 'cards');
      for (let i = 0; i < 6; i++)
        if (names.includes(`support${i}`)) await match(`support${i}`, 'supports');
      for (let i = 0; i < 2; i++)
        if (names.includes(`parent${i}`)) await match(`parent${i}`, 'cards');
      const e = {
        type: 'training-start' as const,
        at: frame.at,
        key: `s${segment}`,
        trainee: alts('trainee'),
        supports: [0, 1, 2, 3, 4, 5].map((i) => alts(`support${i}`)),
        parents: [0, 1].map((i) => alts(`parent${i}`)),
      };
      const top = (a: CandidateAlternative[]) =>
        a[0] ? `${a[0].id}:${a[0].score.toFixed(2)}` : 'n';
      ctx.debug?.(
        `UmaCapture start key=${e.key} frame=${frames} trainee=${top(e.trainee)} supports=${e.supports.map(top).join(',')} parents=${e.parents.map(top).join(',')}`,
      );
      return [e];
    },
  };
}
