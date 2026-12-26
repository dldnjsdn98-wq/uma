/**
 * 인자 인식기(CAP-05): 계승 상세 화면을 천천히 스크롤하면 카드마다 이름(OCR)·별 수·색을 여러 프레임에서 읽어
 * 다수결로 정한다. 스크롤 추적으로 같은 카드를 알아보고, 표가 충분히 모인 카드는 다시 OCR하지 않는다.
 * 스크롤 추적이 크게 깨지면(탭 전환 등) "다른 개체로 보입니다" 사건만 내고 자동으로 나누지 않는다.
 */
import { normalizeText } from '@uma/core';
import type { FactorColor, RecognitionEvent, RgbaPixels } from '@uma/schema/capture';
import { createTracker, majorityVote, type FactorCardHit, type Tracker } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { cleanOcrText, covered } from './training-region.ts';

export { cleanOcrText };

/** 이름 표가 이만큼 모이면(그리고 충돌이 없으면) 더 읽지 않는다 */
const NAME_READS = 3;
/** 카드 하나에 OCR을 시도하는 최대 횟수 */
const MAX_OCR = 6;

/** 인자 한 줄(카드)에 모인 표. 재획득 줄 읽기(`factor-reroll.ts`)도 함께 쓴다 */
export interface FactorTrack {
  names: (string | null)[];
  /** 사전 보정이 애매했던 이름과 그 읽기 번호 */
  ambiguous: Set<string>;
  ambiguousAt: number[];
  /** 사전과 글자까지 똑같이 읽힌 적이 있는 이름 */
  exact: Set<string>;
  /** 그 이름을 영문도 함께 읽어서 얻음(다음에도 그렇게 읽는다) */
  english: boolean;
  /** 영문을 함께 읽지 못했음(학습 데이터를 못 받음 등). 한글로만 읽는다 */
  koreanOnly: boolean;
  raw: string[];
  stars: (1 | 2 | 3 | null)[];
  colors: FactorColor[];
  tries: number;
  thumb?: RgbaPixels;
  lastEmitted: string;
  lastFrame: number;
}

/** 편집 거리 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[n]!;
}

/**
 * 인자 이름 키: 정규화(NFKC·공백·기호 제거)하되 등급 기호 ○·◎·×는 글자로 남긴다(코너○와 코너◎는 다른 스킬).
 */
export function factorKey(s: string): string {
  return normalizeText(
    s.replace(/◎/g, ' qqd ').replace(/[○◯]/g, ' qqo ').replace(/[×✕]/g, ' qqx '),
  );
}

/** OCR이 흔히 틀리는 끝 기호를 고친다: "()"·"("·"0" → ○, "@"·"0@" → ◎, "x" → × (한글 뒤에서만) */
export function fixTrailingSymbol(s: string): string {
  return s
    .replace(/([가-힣])\s*(0?@|©|◎)[.\s]*$/, '$1◎')
    .replace(/([가-힣])\s*(\(\)|\(|\)|[oO0]|◯|○)[.\s]*$/, '$1○')
    .replace(/([가-힣])\s*[xX×]\s*$/, '$1×');
}

export interface NameCorrection {
  name: string;
  similarity: number;
  /** 같은 정도로 가까운 다른 이름이 있음(예: 코너○ / 코너◎) */
  ambiguous: boolean;
}

export interface NameDictionary {
  correct(raw: string): NameCorrection | null;
}

/**
 * 인자 이름 사전: OCR 원문을 정규화(NFKC·공백·기호 제거)해 가장 가까운 이름을 찾는다.
 * 비슷함(1 − 거리/긴 길이)이 minSimilarity(기본 0.55) 이상일 때만 고친다.
 */
export function createNameDictionary(
  names: readonly string[],
  minSimilarity = 0.55,
): NameDictionary {
  const entries = [...new Set(names)]
    .map((name) => ({ name, key: factorKey(name) }))
    .filter((e) => e.key);
  const exact = new Map(entries.map((e) => [e.key, e.name]));
  return {
    correct(raw) {
      // 원문을 먼저 본다: 끝 기호 보정은 "트릭(앞)"·"플랜 X"처럼 괄호·X로 끝나는 진짜 이름을 ○·×로 바꿔
      // 정확히 읽혀도 대조에 실패하게 했다(리뷰 보통 8). 원문이 정확히 맞지 않을 때만 보정본을 쓴다
      const rawKey = factorKey(raw);
      const fixedKey = factorKey(fixTrailingSymbol(raw));
      if (Math.max(rawKey.length, fixedKey.length) < 2) return null;
      for (const k of [rawKey, fixedKey]) {
        const hit = exact.get(k);
        if (hit) return { name: hit, similarity: 1, ambiguous: false };
      }
      // 비슷한 이름: 원문·보정본 중 더 가까운 쪽(같으면 원문)
      const fuzzy = (key: string): NameCorrection | null => {
        if (key.length < 2) return null;
        // 끝의 등급 기호만 놓친 이름이 먼저다: 기호가 세 글자로 세어져 '가와사키 경기장'이 '가와사키 기념'에 더 가까웠다
        const graded = ['qqo', 'qqd', 'qqx'].flatMap((g) => exact.get(key + g) ?? []);
        if (graded.length)
          return {
            name: graded[0]!,
            similarity: 1 - 3 / (key.length + 3),
            ambiguous: graded.length > 1,
          };
        let best: NameCorrection | null = null;
        for (const e of entries) {
          if (
            Math.abs(e.key.length - key.length) >
            Math.max(e.key.length, key.length) * (1 - minSimilarity)
          )
            continue;
          const sim = 1 - editDistance(key, e.key) / Math.max(key.length, e.key.length);
          if (sim < minSimilarity) continue;
          if (!best || sim > best.similarity)
            best = { name: e.name, similarity: sim, ambiguous: false };
          else if (sim === best.similarity && e.name !== best.name) best.ambiguous = true;
        }
        return best;
      };
      const a = fuzzy(rawKey);
      const b = fixedKey === rawKey ? null : fuzzy(fixedKey);
      if (!a) return b;
      if (!b) return a;
      return b.similarity > a.similarity ? b : a;
    },
  };
}

export const newFactorTrack = (): FactorTrack => ({
  names: [],
  ambiguous: new Set<string>(),
  ambiguousAt: [],
  exact: new Set<string>(),
  english: false,
  koreanOnly: false,
  raw: [],
  stars: [],
  colors: [],
  tries: 0,
  lastEmitted: '',
  lastFrame: -1,
});

export function needsOcr(t: FactorTrack): boolean {
  if (t.tries >= MAX_OCR) return false;
  const v = majorityVote(t.names);
  return v.total < NAME_READS || v.conflict;
}

type FactorEvent = Extract<RecognitionEvent, { type: 'factor' }>;

/** 지금까지의 표로 정한 카드 값 */
export function toEvent(key: string, t: FactorTrack, at: number): FactorEvent {
  const name = majorityVote(t.names);
  const stars = majorityVote(t.stars);
  const color = majorityVote(t.colors);
  const rawTally = majorityVote(t.raw).tally.map((x) => x.value);
  return {
    type: 'factor',
    at,
    key,
    name: name.value,
    stars: stars.value,
    color: color.value,
    votes: { name: name.votes, stars: stars.votes, total: Math.max(name.total, stars.total) },
    // 다수 이름이 애매한 보정(○/◎ 등)에서만 나왔으면 확인 필요
    conflict:
      name.conflict ||
      stars.conflict ||
      (name.value !== null &&
        t.ambiguous.has(name.value) &&
        !t.names.some((n, i) => n === name.value && !t.ambiguousAt.includes(i))),
    raw: rawTally,
    ...(t.thumb ? { thumb: t.thumb } : {}),
  };
}

/** 다시 보낼지 정하는 값(썸네일·원문은 빼고) */
const signature = (e: FactorEvent) =>
  `${e.name}|${e.stars}|${e.color}|${e.votes.name}/${e.votes.stars}/${e.votes.total}|${e.conflict}`;

/** 이름부터 별 줄 아래까지의 카드 썸네일. 자를 수 없으면 undefined */
async function cropThumb(ctx: RecognizerContext, frameId: number, card: FactorCardHit) {
  const r = card.name;
  try {
    return await ctx.analyzer.crop(
      frameId,
      {
        x: r.x - r.width * 0.12,
        y: r.y,
        width: r.width * 1.2,
        height: card.band.y + card.band.height - r.y + 4,
      },
      120,
    );
  } catch {
    return undefined;
  }
}

export interface ReadNameOptions {
  /** 원문을 사전에 맞추기 전에 한 번 더 다듬는다 */
  clean?: (raw: string) => string;
  /** 사전과 똑같이 읽히지 않으면 다음 번에는 영문도 함께 읽는다(NHK·FS 같은 이름) */
  english?: boolean;
}

/**
 * 카드 이름을 차례로 읽어 이름 표를 더한다(사전이 있으면 사전 이름으로 보정).
 * 읽기가 끝난 것만 횟수로 센다: 글자 인식 준비가 잠시 실패해도 되살아나면 다시 읽는다(D79). 한 카드의 실패가 나머지
 * 카드와 이미 본 별·색까지 버리지 않게 하고, 사용자가 멈춘 경우만 오류를 올린다
 */
export async function readNames(
  queue: readonly { card: FactorCardHit; track: FactorTrack }[],
  frameId: number,
  ctx: RecognizerContext,
  dict: NameDictionary | null,
  opts: ReadNameOptions = {},
): Promise<void> {
  if (!ctx.ocr || !queue.length) return;
  const images = await ctx.analyzer.factorNames(
    frameId,
    queue.map((q) => q.card),
  );
  for (const [i, { track }] of queue.entries()) {
    if (ctx.signal.aborted) break;
    const english =
      !!opts.english &&
      !track.koreanOnly &&
      (track.exact.size ? track.english : track.tries % 2 === 1);
    let raw: string;
    try {
      raw = cleanOcrText(
        (
          await ctx.ocr.recognize(images[i]!, {
            psm: 7,
            signal: ctx.signal,
            ...(english ? { lang: 'kor+eng' as const } : {}),
          })
        ).text,
      );
      if (opts.clean) raw = opts.clean(raw);
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      if (english) track.koreanOnly = true;
      ctx.debug?.('UmaCapture factor-name error=1');
      continue;
    }
    track.tries++;
    if (raw) track.raw.push(raw);
    const fix = raw && dict ? dict.correct(raw) : null;
    // 사전이 있으면 사전 이름만 쓴다
    const fixed = dict ? (fix?.name ?? null) : raw || null;
    if (fix?.ambiguous) {
      track.ambiguous.add(fix.name);
      track.ambiguousAt.push(track.names.length);
    }
    if (fix?.similarity === 1) {
      if (!track.exact.size) track.english = english;
      track.exact.add(fix.name);
    }
    track.names.push(fixed);
  }
}

export function factorRecognizer(): ScreenRecognizer {
  let tracker: Tracker<FactorTrack> = createTracker<FactorTrack>(1, 'factor:');
  let segment = 0;
  let offset = 0;
  let dict: NameDictionary | null = null;
  let dictSource: readonly string[] | undefined;

  const newSegment = (radius: number) => {
    segment++;
    offset = 0;
    tracker = createTracker<FactorTrack>(radius, `factor:s${segment}:`);
  };

  /** 스크롤만큼 옮기거나 새 구간을 시작한다. 추적이 크게 깨졌으면(다른 개체·탭 전환일 수 있음) true */
  const followScroll = (frame: AnalyzedFrame, radius: number): boolean => {
    const { scroll } = frame.info;
    if (!frame.kindChanged && scroll?.ok) {
      offset += scroll.dy;
      return false;
    }
    const broken = !frame.kindChanged && !!scroll && scroll.error > 25 && tracker.all().length > 0;
    newSegment(radius);
    return broken;
  };

  return {
    id: 'factor',
    kinds: ['factor-detail'],
    async recognize(frame, ctx: RecognizerContext) {
      const { info } = frame;
      const list = info.list;
      const columns = info.layout?.columns ?? 2;
      if (!list) return [];
      const out: RecognitionEvent[] = [];
      if (ctx.options.factorNames !== dictSource) {
        dictSource = ctx.options.factorNames;
        dict = dictSource ? createNameDictionary(dictSource) : null;
      }
      // 줄 간격(열 폭의 약 0.3)보다 충분히 작게: 이웃 줄 카드와 섞이지 않게
      const radius = Math.max(8, (list.width / columns) * 0.12);
      if (followScroll(frame, radius)) out.push({ type: 'individual-change', at: frame.at });

      const cards = await ctx.analyzer.factorCards(info.id, list, columns);
      const touched = new Map<string, FactorTrack>();
      const ocrQueue: { card: FactorCardHit; track: FactorTrack }[] = [];
      for (const card of cards) {
        // 우리 버블·패널이 덮은 이름과 별은 읽지 않는다(D320). 색은 이름의 바탕에서 온다
        const hidden = { name: covered(frame, card.name), stars: covered(frame, card.band) };
        if (hidden.name && hidden.stars) continue;
        const content = { x: card.center.x, y: card.center.y - list.y + offset };
        const { track } = tracker.assign(content, newFactorTrack);
        const t = track.data;
        if (t.lastFrame === frame.index) continue;
        t.lastFrame = frame.index;
        if (!hidden.stars) t.stars.push(card.stars);
        if (card.color && !hidden.name) t.colors.push(card.color);
        if (!hidden.name && !hidden.stars) t.thumb ??= await cropThumb(ctx, info.id, card);
        touched.set(track.key, t);
        if (ctx.ocr && !hidden.name && needsOcr(t)) ocrQueue.push({ card, track: t });
      }
      await readNames(ocrQueue, info.id, ctx, dict);
      for (const [key, t] of touched) {
        const e = toEvent(key, t, frame.at);
        const sig = signature(e);
        if (sig === t.lastEmitted) continue;
        t.lastEmitted = sig;
        out.push(e);
      }
      return out;
    },
    finish(at) {
      return tracker.all().length ? [{ type: 'list-end', at, target: 'factors' }] : [];
    },
  };
}
