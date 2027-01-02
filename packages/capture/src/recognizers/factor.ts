/**
 * 인자 인식기(CAP-05): 계승 상세 화면을 천천히 스크롤하면 카드마다 이름(OCR)·별 수·색을 여러 프레임에서 읽어
 * 다수결로 정한다. 스크롤 추적으로 같은 카드를 알아보고, 표가 충분히 모인 카드는 다시 OCR하지 않는다.
 * 스크롤 추적이 크게 깨지면(탭 전환 등) "다른 개체로 보입니다" 사건만 내고 자동으로 나누지 않는다.
 */
import { normalizeText } from '@uma/core';
import type { FactorColor, FactorOwner, RecognitionEvent, RgbaPixels } from '@uma/schema/capture';
import {
  createTracker,
  majorityVote,
  type FactorCardHit,
  type Rect,
  type Track,
  type Tracker,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { editDistance } from './edit-distance.ts';
import {
  createOwnerWatch,
  FACTOR_PITCH,
  PORTRAIT_TRIES,
  selfStart,
  startPortrait,
} from './factor-owner.ts';
import { pairColumns } from './factor-lines.ts';
import { resolvePeople, type FactorSegment, type PersonStart } from './factor-people.ts';
import { sameName, STILL, THUMB } from './factor-same.ts';
import { attempt, cleanOcrText, covered } from './training-region.ts';

export { cleanOcrText, editDistance };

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
  /** 누구의 줄인지(사람을 나눌 때만) */
  owner?: FactorOwner;
  lastEmitted: string;
  lastFrame: number;
}

/**
 * 인자 이름 키: 정규화(NFKC·공백·기호 제거)하되 등급 기호 ○·◎·×는 **한 글자로** 남긴다(코너○와 코너◎는 다른 스킬). 여러
 * 글자로 바꿔 두면 기호 하나를 잘못 읽은 것이 세 글자 틀린 것이 되어, '시계(우) 방향이'가 ○보다 '각성'에 가까워진다(D400)
 */
export function factorKey(s: string): string {
  return normalizeText(
    s
      .replace(/◎/g, ' qqd ')
      .replace(/[○◯〇]/g, ' qqo ')
      .replace(/[×✕]/g, ' qqx '),
  ).replace(/qq[dox]/g, (m) => GRADES[m]!);
}
const GRADES: Readonly<Record<string, string>> = { qqd: '◎', qqo: '○', qqx: '×' };

/** OCR이 흔히 틀리는 끝 기호를 고친다: "()"·"("·"0"·"ㅇ" → ○, "@"·"0@" → ◎, "x" → × (한글 뒤에서만) */
export function fixTrailingSymbol(s: string): string {
  return s
    .replace(/([가-힣])\s*(0?@|©|◎)[.\s]*$/, '$1◎')
    .replace(/([가-힣])\s*(\(\)|\(|\)|[oO0ㅇ]|◯|○)[.\s]*$/, '$1○')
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
        // 끝의 등급 기호만 놓친 이름이 먼저다
        const graded = ['○', '◎', '×'].flatMap((g) => exact.get(key + g) ?? []);
        if (graded.length)
          return {
            name: graded[0]!,
            similarity: 1 - 1 / (key.length + 1),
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
    votes: { name: name.votes, stars: stars.votes, total: name.total },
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

/**
 * 맨 위 화면에서는 첫 줄(파란·분홍 인자)의 이름 칸이 목록 자리 위로 몇 px 걸쳐 빠진다(태블릿 둘 다, 폴드 분홍).
 * 목록이 그려지는 창은 폭의 0.1만큼 더 위에서 시작하므로 조금 올려 찾는다
 */
const ABOVE = 0.05;
const widened = (list: Rect): Rect => {
  const up = Math.min(list.y, Math.round(list.width * ABOVE));
  return { ...list, y: list.y - up, height: list.height + up };
};

/** 다시 보낼지 정하는 값(썸네일·원문은 빼고) */
const signature = (e: FactorEvent) =>
  `${JSON.stringify(e.owner)}|${e.name}|${e.stars}|${e.color}|${e.votes.name}/${e.votes.stars}/${e.votes.total}|${e.conflict}`;

/** 이름부터 별 줄 아래까지의 카드 썸네일. 자를 수 없으면 undefined */
async function cropThumb(ctx: RecognizerContext, frameId: number, card: FactorCardHit) {
  const r = card.name;
  try {
    return await ctx.analyzer.crop(
      frameId,
      {
        x: r.x - r.width * THUMB.left,
        y: r.y,
        width: r.width * THUMB.width,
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

/** 사람의 첫 줄에만 있는 색: 왼쪽은 파랑, 오른쪽은 분홍 */
const startsPerson = (color: FactorColor | null, column: number): boolean =>
  color === (column ? 'red' : 'blue');

/** 읽은 카드와 그 칸 */
interface ReadCard {
  card: FactorCardHit;
  /** 바탕색. 우리 창이 이름을 덮었으면 모른다 */
  color: FactorColor | null;
  cell: Track<FactorTrack>;
}
/** 한 프레임에서 두 열의 칸이 이만큼(줄 간격 대비) 안에 있으면 한 줄일 수 있다. 위아래 줄은 1이다 */
const SAME_LINE = 0.75;
/** 왼쪽 칸이 이 안에서(줄 간격 대비) 이어지면 같은 사람의 다음 줄이다. 같은 사람은 1, 다음 사람의 첫 줄은 1.69 떨어져 있다 */
const NEXT_LINE = 1.345;
/** 여러 프레임의 짝을 견줄 때, 오른쪽이 비면 안 되는 줄을 비우는 대신 봐주는 차이(줄 간격 대비) */
const LONE = 0.5;
/** 옆 사람의 초상이 걸칠 수 있는 거리(줄 간격 대비). 한 줄뿐인 사람도 다음 사람의 첫 줄과는 1.69 떨어져 있다 */
const FACE_REACH = 1.5;

/**
 * 사람 나누기: 구간마다 본 줄과 사람의 첫 줄을 모아 누구의 줄인지 정한다. 규칙은 `factor-people.ts`, 화면에서 읽는 것은
 * `factor-owner.ts`
 */
function createPeopleReader() {
  type Cell = Track<FactorTrack>;
  interface Start extends PersonStart {
    tries: number;
    /** 첫 줄의 색으로 읽힌 적이 있는 칸들. 처음 본 자리(y)는 어긋날 수 있어 이 칸들로 찾는다 */
    cells: Cell[];
  }
  interface Segment {
    id: number;
    owner: string | null;
    guess: string | null;
    portrait: number | null;
    pitch: number;
    starts: Start[];
    /** 지금까지 찾은 첫 줄의 수(합친 것 포함). 다음 번호로 쓴다 */
    found: number;
    /** 한 프레임에서 한 줄로 묶인 왼쪽 칸 → 오른쪽 칸 → 그때의 세로 차이 가운데 가장 작은 것 */
    gaps: Map<Cell, Map<Cell, number>>;
    tracks: () => Cell[];
    /** 두 열을 가르는 x */
    middle: number;
  }
  const columnOf = (g: Segment, x: number): 0 | 1 => (x < g.middle ? 0 : 1);
  /**
   * 왼쪽 칸의 오른쪽이 비면 안 되는 줄인지: 같은 사람의 줄이 아래에 더 있다(오른쪽이 비는 것은 한 사람의 끝줄뿐이다). 바로 아래가
   * 파랑이면 다음 사람의 첫 줄이다
   */
  const needsRight = (g: Segment, y: number, below?: { y: number; color: FactorColor | null }) =>
    !!below && below.y - y < g.pitch * NEXT_LINE && !startsPerson(below.color, 0);
  /**
   * 칸마다 그 줄의 자리. 두 칸의 평균 자리는 따로 쌓여 반 줄 넘게 벌어질 수 있으므로, 한 프레임에서 한 줄이었던 두 칸의
   * 가운데를 쓴다. 프레임마다 묶인 짝이 다르면 차이가 작았던 짝을 더 믿는다: 크게 어긋난 한 프레임이 끝까지 남지 않는다
   */
  const linesOf = (g: Segment): ((t: Cell) => number) => {
    const mates = new Map<Cell, Cell>();
    const down = (cells: Iterable<Cell>) => [...cells].sort((a, b) => a.y - b.y);
    const left = down(g.tracks().filter((t) => !columnOf(g, t.x)));
    const pairs = pairColumns(
      left,
      down(g.tracks().filter((t) => columnOf(g, t.x))),
      (l, r) => g.gaps.get(l)?.get(r) ?? null,
      g.pitch * SAME_LINE,
      (i) => {
        const next = left[i + 1];
        const below = next && { y: next.y, color: majorityVote(next.data.colors).value };
        return needsRight(g, left[i]!.y, below) ? g.pitch * LONE : 0;
      },
    );
    for (const [l, r] of pairs) mates.set(l, r).set(r, l);
    return (t) => (t.y + (mates.get(t) ?? t).y) / 2;
  };
  /** 첫 줄의 지금 자리: 칸을 알면 그 줄의 자리 */
  const startLine = (s: Start, line: (t: Cell) => number): number =>
    s.cells.length ? s.cells.reduce((n, t) => n + line(t), 0) / s.cells.length : s.y;
  /**
   * 이 프레임에서 한 줄인 두 칸을 적는다. 되도록 많이 묶고, 그 가운데 오른쪽이 비면 안 되는 줄을 덜 비우고, 그다음 차이가 작은
   * 쪽이다. hidden = 그 칸의 오른쪽 자리를 우리 창이 덮었는지(비어 보여도 된다)
   */
  const pairUp = (
    g: Segment,
    cards: readonly ReadCard[],
    hidden: (left: FactorCardHit) => boolean,
  ) => {
    const sorted = [...cards].sort((a, b) => a.card.center.y - b.card.center.y);
    const left = sorted.filter((c) => !c.card.column);
    const gapOf = (a: ReadCard, b: ReadCard) => Math.abs(a.card.center.y - b.card.center.y);
    const big = g.pitch * (cards.length + 1);
    const pairs = pairColumns(
      left,
      sorted.filter((c) => c.card.column),
      (a, b) => (gapOf(a, b) < g.pitch * SAME_LINE ? gapOf(a, b) : null),
      big * (cards.length + 1),
      (i) => {
        const { card } = left[i]!;
        const next = left[i + 1];
        const below = next && { y: next.card.center.y, color: next.color };
        return needsRight(g, card.center.y, below) && !hidden(card) ? big : 0;
      },
    );
    for (const [a, b] of pairs) {
      const row = g.gaps.get(a.cell) ?? new Map<Cell, number>();
      g.gaps.set(a.cell, row.set(b.cell, Math.min(row.get(b.cell) ?? Infinity, gapOf(a, b))));
    }
  };
  /** 같은 줄을 둘로 찾아 둔 첫 줄을 먼저 찾은 것으로 합친다(나란한 두 칸인 줄 뒤에 알았을 때) */
  const mergeStarts = (g: Segment) => {
    const line = linesOf(g);
    const kept: Start[] = [];
    for (const s of g.starts) {
      const same = kept.find(
        (k) => Math.abs(startLine(k, line) - startLine(s, line)) < g.pitch / 2,
      );
      if (!same) {
        kept.push(s);
        continue;
      }
      same.self ||= s.self;
      same.cardId ??= s.cardId;
      same.cells.push(...s.cells);
    }
    g.starts = kept;
  };
  /** 첫 줄이라는 색의 근거. 열마다, 여러 프레임의 색 가운데 첫 줄의 색이었던 비율로 잰다 */
  const evidence = (g: Segment, s: Start) => {
    const shares = [0, 0];
    for (const { x, data } of s.cells) {
      const column = columnOf(g, x);
      const first = data.colors.filter((c) => startsPerson(c, column)).length;
      // 색을 읽은 적이 없으면 근거가 없다
      if (first) shares[column] = Math.max(shares[column]!, first / data.colors.length);
    }
    return {
      most: Math.max(...shares),
      columns: shares.filter((x) => x > 0).length,
      sum: shares[0]! + shares[1]!,
    };
  };
  /**
   * 첫 줄로 볼 것들. 한 프레임의 색만 믿으면 흰 줄을 한 번 잘못 읽은 것이 남아 본인의 아래 줄이 계승 근원으로 떨어진다(D500).
   * 색이 같은 수로 갈리면 첫 줄로 본다: 섞는 것보다 떼어 두는 편이 낫다. 다른 색이 더 많아도 옆의 초상을 알아봤으면 첫 줄이다.
   * 다만 초상은 두 줄 높이라 위나 아래 줄에서 봐도 걸친다. 가까이에 더 뚜렷한 첫 줄이 있으면 그 사람의 초상을 본 것이다.
   * 뚜렷한 순서: 본인이거나 첫 줄의 색이 더 많은 줄, 두 열에서 모두 첫 줄의 색을 본 줄, 그 비율이 큰 줄, 위쪽 줄(초상은 아래로
   * 더 걸친다)
   */
  const startsOf = (g: Segment): Start[] => {
    const line = linesOf(g);
    const ranked = g.starts
      .map((s) => {
        const e = evidence(g, s);
        const clear = Number(s.self || e.most > 0.5);
        return { s, ...e, clear, sure: s.self || e.most >= 0.5, y: startLine(s, line) };
      })
      .filter((x) => x.sure || x.s.cardId)
      .sort((a, b) => b.clear - a.clear || b.columns - a.columns || b.sum - a.sum || a.y - b.y);
    const out: typeof ranked = [];
    for (const x of ranked)
      if (x.sure || !out.some((o) => Math.abs(o.y - x.y) < g.pitch * FACE_REACH)) out.push(x);
    return out.map((x) => x.s);
  };
  const segments: Segment[] = [];
  const watch = createOwnerWatch();
  let cur: Segment | null = null;
  let last = '';
  return {
    /** 다른 개체를 열었으면 true. 초상을 아직 못 본 구간이면 이제야 그 구간의 초상을 본 것이다 */
    async changed(frame: AnalyzedFrame, ctx: RecognizerContext, list: Rect): Promise<boolean> {
      const other = await watch.look(frame, ctx, list);
      return other && cur?.portrait !== null;
    },
    open(id: number, tracks: Segment['tracks']) {
      // 줄을 하나도 못 본 구간은 남기지 않는다
      if (cur && !cur.tracks().length) segments.pop();
      cur = {
        id,
        owner: null,
        guess: null,
        portrait: null,
        pitch: 1,
        starts: [],
        found: 0,
        gaps: new Map(),
        tracks,
        middle: 0,
      };
      segments.push(cur);
    },
    /** 이 프레임에서 사람의 첫 줄을 찾는다. cards = 읽은 카드와 그 칸, offset = 프레임 y를 구간의 y로 바꾸는 값 */
    async look(
      frame: AnalyzedFrame,
      ctx: RecognizerContext,
      list: Rect,
      cards: readonly ReadCard[],
      offset: number,
    ) {
      const seg = cur!;
      // 초상을 못 봤으면 이 구간에서 앞서 안 것을 둔다(새 구간이면 모름)
      if (watch.cardId !== undefined) {
        seg.owner = watch.cardId;
        seg.guess = watch.guess;
        seg.portrait = watch.portrait;
      }
      seg.pitch = FACTOR_PITCH * list.width;
      seg.middle = list.x + list.width / 2;
      const beside = (r: Rect): Rect => ({ ...r, x: r.x + list.width / 2 });
      pairUp(seg, cards, (c) => covered(frame, beside(c.name)) && covered(frame, beside(c.band)));
      const line = linesOf(seg);
      const startAt = (y: number): Start => {
        const old = seg.starts.find((s) => Math.abs(startLine(s, line) - y) < seg.pitch / 2);
        if (old) return old;
        const s = { id: seg.found++, y, self: false, cardId: null, tries: 0, cells: [] };
        seg.starts.push(s);
        return s;
      };
      for (const { card, color, cell } of cards) {
        if (!startsPerson(color, card.column)) continue;
        if (seg.starts.some((s) => s.cells.includes(cell))) continue;
        startAt(line(cell)).cells.push(cell);
      }
      const self = await attempt(ctx, 'factor header', () => selfStart(frame, ctx, list));
      if (self !== null) startAt(self + offset).self = true;
      mergeStarts(seg);
      for (const s of seg.starts) {
        if (s.self || s.cardId || s.tries >= PORTRAIT_TRIES) continue;
        const id = await startPortrait(frame, ctx, list, startLine(s, line) - offset);
        if (id === undefined) continue;
        s.tries++;
        s.cardId = id;
      }
    },
    /** 지금까지 본 모든 줄의 주인. 앞에서 정한 뒤로 달라진 것이 없으면 null */
    resolve(): { track: FactorTrack; key: string; owner: FactorOwner }[] | null {
      const all = new Map<string, FactorTrack>();
      const input: FactorSegment[] = segments.map((g) => {
        const line = linesOf(g);
        return {
          id: g.id,
          owner: g.owner,
          guess: g.guess,
          portrait: g.portrait,
          pitch: g.pitch,
          starts: startsOf(g).map((s) => ({
            id: s.id,
            y: Math.round(startLine(s, line)),
            self: s.self,
            cardId: s.cardId,
          })),
          cards: g.tracks().map((t) => {
            all.set(t.key, t.data);
            return {
              key: t.key,
              y: Math.round(line(t)),
              column: columnOf(g, t.x),
              name: majorityVote(t.data.names).value,
              stars: majorityVote(t.data.stars).value,
            };
          }),
        };
      });
      const sig = JSON.stringify(input);
      if (sig === last) return null;
      last = sig;
      return [...resolvePeople(input)].map(([key, { person, row, column }]) => ({
        key,
        track: all.get(key)!,
        owner: { ...person, row, column },
      }));
    },
  };
}

export interface FactorRecognizerOptions {
  /** 본인·부모·조부모를 나눈다(가져오기). 초상 대조가 필요해 비싸다 */
  people?: boolean;
}

export function factorRecognizer(opts: FactorRecognizerOptions = {}): ScreenRecognizer {
  const people = opts.people ? createPeopleReader() : null;
  let tracker: Tracker<FactorTrack> = createTracker<FactorTrack>(1, 'factor:');
  let segment = 0;
  let offset = 0;
  /** 이번 연결에서 인자를 하나라도 읽었는지 */
  let found = false;
  let dict: NameDictionary | null = null;
  let dictSource: readonly string[] | undefined;

  const newSegment = (radius: number) => {
    segment++;
    offset = 0;
    const mine = createTracker<FactorTrack>(radius, `factor:s${segment}:`);
    tracker = mine;
    people?.open(segment, () => mine.all());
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

  const place = (card: FactorCardHit, list: Rect) => ({
    x: card.center.x,
    y: card.center.y - list.y + offset,
  });

  /**
   * 옮긴 자리의 카드가 앞에서 본 카드와 다른지. 이름 그림과 별을 견줘, 어긋난 것보다 같은 것이 많아야 같은 목록이다. 하나가
   * 어긋난 것은 같은 것이 둘 이상일 때만 잘못 본 것으로 넘긴다: 다른 사람도 인자 하나는 같은 자리에 가질 수 있다
   */
  const otherList = async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    list: Rect,
    cards: readonly FactorCardHit[],
  ): Promise<boolean> => {
    let [same, other] = [0, 0];
    for (const card of cards) {
      const track = tracker.find(place(card, list))?.data;
      if (!track?.thumb || covered(frame, card.name) || covered(frame, card.band)) continue;
      const now = await cropThumb(ctx, frame.info.id, card);
      if (!now) continue;
      const stars = majorityVote(track.stars).value;
      const otherStars = !!stars && !!card.stars && stars !== card.stars;
      if (!otherStars && sameName(track.thumb, now, card.name.height / card.name.width)) same++;
      else other++;
    }
    return same <= other;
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
      // 사람을 나누면 끊긴 구간도 이어 보거나 따로 묻는다: 다른 개체인지 알리지 않는다
      const opened = (await people?.changed(frame, ctx, list)) ?? false;
      if (opened) newSegment(radius);
      else if (followScroll(frame, radius) && !people)
        out.push({ type: 'individual-change', at: frame.at });

      const cards = await ctx.analyzer.factorCards(info.id, widened(list), columns);
      // 스크롤로 이은 목록이라도, 우리 창이 덮은 화면이면 정말 같은 목록인지 본다
      const followed = !opened && !frame.kindChanged && info.scroll?.ok;
      if (followed && info.occlusions?.length && info.scroll!.error > STILL)
        if (await otherList(frame, ctx, list, cards)) newSegment(radius);
      const touched = new Map<string, FactorTrack>();
      const read: ReadCard[] = [];
      const ocrQueue: { card: FactorCardHit; track: FactorTrack }[] = [];
      for (const card of cards) {
        // 우리 버블·패널이 덮은 이름과 별은 읽지 않는다(D320). 색은 이름의 바탕에서 온다
        const hidden = { name: covered(frame, card.name), stars: covered(frame, card.band) };
        if (hidden.name && hidden.stars) continue;
        const { track } = tracker.assign(place(card, list), newFactorTrack);
        found = true;
        const t = track.data;
        if (t.lastFrame === frame.index) continue;
        t.lastFrame = frame.index;
        read.push({ card, color: hidden.name ? null : card.color, cell: track });
        if (!hidden.stars) t.stars.push(card.stars);
        if (card.color && !hidden.name) t.colors.push(card.color);
        if (!hidden.name && !hidden.stars) t.thumb ??= await cropThumb(ctx, info.id, card);
        touched.set(track.key, t);
        if (ctx.ocr && !hidden.name && needsOcr(t)) ocrQueue.push({ card, track: t });
      }
      await readNames(ocrQueue, info.id, ctx, dict);
      const emit = (key: string, t: FactorTrack) => {
        const e: FactorEvent = { ...toEvent(key, t, frame.at), ...(t.owner && { owner: t.owner }) };
        const sig = signature(e);
        if (sig === t.lastEmitted) return;
        t.lastEmitted = sig;
        out.push(e);
        // 글자를 못 읽었는지(text=0) 사전에 없었는지(name=0/0) 기기 로그로 가른다
        ctx.debug?.(
          `UmaCapture factor key=${key} color=${e.color} stars=${e.stars ?? 'n'} name=${e.votes.name}/${e.votes.total} text=${t.raw.length} tries=${t.tries} conflict=${+e.conflict}`,
        );
      };
      if (people) {
        await people.look(frame, ctx, list, read, offset - list.y);
        // 앞에서 본 줄도 주인이 정해지거나 바뀌면 다시 낸다
        for (const { key, track, owner } of people.resolve() ?? []) {
          const moved = JSON.stringify(track.owner) !== JSON.stringify(owner);
          track.owner = owner;
          if (moved && !touched.has(key)) emit(key, track);
        }
      }
      for (const [key, t] of touched) emit(key, t);
      return out;
    },
    finish(at) {
      return found ? [{ type: 'list-end', at, target: 'factors' }] : [];
    },
  };
}
