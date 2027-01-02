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
  /** 처음 본 높이(줄 간격 = 1, 사람을 나누지 않을 때만) */
  line?: number;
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

/** 한 줄에 하나씩인 목록(재획득, 인자획득)의 줄 간격(카드 폭 비율) */
export const ROW_PITCH = 120 / 984;
/** 그 목록의 이름 읽기. 한글 글자 인식은 끝의 ○를 낱자 ㅇ으로 읽는다. 인자 이름은 ㅇ으로 끝나지 않는다 */
export const ROW_NAME_READ: ReadNameOptions = {
  clean: (raw) => raw.replace(/ㅇ[.\s]*$/, '○'),
  english: true,
};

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
  cell: Track<FactorTrack>;
}
/** 옆 사람의 초상이 걸칠 수 있는 거리(줄 간격 대비). 한 줄뿐인 사람도 다음 사람의 첫 줄과는 1.69 떨어져 있다 */
const FACE_REACH = 1.5;
/**
 * 본인의 초상을 모를 때의 그 거리. 본인의 둘째 줄(1줄)과 다음 사람의 첫 줄(1.69줄) 사이다: 둘째 줄을 잘못 읽고 본인의 초상이 걸쳐
 * 맞은 것만 거른다
 */
const UNKNOWN_REACH = 1.345;

/**
 * 사람 나누기: 구간마다 본 줄과 사람의 첫 줄을 모아 누구의 줄인지 정한다. 규칙은 `factor-people.ts`, 화면에서 읽는 것은
 * `factor-owner.ts`
 */
function createPeopleReader() {
  interface Start extends PersonStart {
    tries: number;
    /** 처음 찾은 프레임. y는 그 프레임의 자리다 */
    frame: number;
    /** 첫 줄의 색으로 읽힌 적이 있는 칸들 */
    cells: Track<FactorTrack>[];
    /** 이 줄의 왼쪽·오른쪽 칸. 색을 못 읽은 반대쪽 칸은 한 프레임에서 나란히 본 것이다 */
    row: (Track<FactorTrack> | undefined)[];
    /** 본인의 목록 안 초상. 옆 사람과 가르는 데만 쓰고 사람의 카드로 내지 않는다(D405) */
    face: string | null;
  }
  interface Segment {
    id: number;
    owner: string | null;
    guess: string | null;
    portrait: number | null;
    pitch: number;
    starts: Start[];
    tracks: () => Track<FactorTrack>[];
    /** 두 열을 가르는 x */
    middle: number;
  }
  const columnOf = (g: Segment, x: number): 0 | 1 => (x < g.middle ? 0 : 1);
  /** 그 줄의 칸들이 여러 프레임에서 쌓은 자리의 가운데. 칸을 모르면 처음 본 자리 */
  const rowY = (s: Start): number => {
    const row = s.row.filter((t) => t !== undefined);
    return row.length ? row.reduce((n, t) => n + t.y, 0) / row.length : s.y;
  };
  /**
   * 첫 줄의 자리. 처음 색을 읽은 프레임만 튀어 제 줄의 칸 하나라도 반 줄 넘게 벌어졌으면 두 칸의 가운데를 쓴다: 그대로 두면 그
   * 칸이 윗사람의 것이 된다
   */
  const startY = (g: Segment, s: Start): number =>
    s.row.some((t) => t && Math.abs(Math.round(s.y) - Math.round(t.y)) >= g.pitch / 2)
      ? rowY(s)
      : s.y;
  /**
   * 첫 줄이라는 색의 근거. most = 칸마다 첫 줄의 색이었던 비율 가운데 큰 것, votes = 첫 줄의 색을 본 횟수(두 열의 합), frames = 그
   * 색을 본 프레임 수(한 열에서)
   */
  const evidence = (g: Segment, s: Start) => {
    const counts = [0, 0];
    let most = 0;
    for (const { x, data } of s.cells) {
      const column = columnOf(g, x);
      const first = data.colors.filter((c) => startsPerson(c, column)).length;
      counts[column]! += first;
      // 색을 읽은 적이 없으면 근거가 없다
      if (first) most = Math.max(most, first / data.colors.length);
    }
    return { most, votes: counts[0]! + counts[1]!, frames: Math.max(counts[0]!, counts[1]!) };
  };
  /**
   * x에서 알아본 초상이 o의 것일 수 있는 거리(줄 간격 대비). o의 초상이 다른 카드면 0이다. 본인의 초상은 위쪽 패널에서 읽고, 못
   * 읽었으면 목록에서 읽은 것을 쓴다. 추정(`guess`)은 보일 때만 쓰는 것이라 믿지 않는다(D494)
   */
  const faceReach = (g: Segment, o: Start, x: Start): number => {
    const sure = o.self ? (g.owner ?? o.face) : o.cardId;
    if (sure) return sure === x.cardId ? FACE_REACH : 0;
    return o.self ? UNKNOWN_REACH : FACE_REACH;
  };
  /**
   * 첫 줄로 볼 것들. 한 프레임의 색만 믿으면 흰 줄을 한 번 잘못 읽은 것이 남아 본인의 아래 줄이 계승 근원으로 떨어진다(D500).
   * 색이 같은 수로 갈리면 첫 줄로 본다: 섞는 것보다 떼어 두는 편이 낫다. 다른 색이 더 많아도 옆의 초상을 알아봤으면 첫 줄이다.
   * 다만 초상은 두 줄 높이라 위나 아래 줄에서 봐도 걸친다. 가까이에 더 뚜렷한 첫 줄이 있으면 그 사람의 초상을 본 것이다.
   * 그 사람의 초상이 다른 카드면 걸친 것이 아니므로 둘 다 남긴다(`faceReach`).
   * 한 프레임에서만 본 색은 오독일 수 있어 그 위의 초상을 지우지 못한다. 어느 줄이 잘못 읽은 것인지 가를 수 없으면 윗줄도 남기고,
   * 아랫줄을 두 프레임째 보면 거둔다.
   * 뚜렷한 순서: 본인이거나 첫 줄의 색이 더 많은(두 프레임 이상) 줄, 첫 줄의 색을 더 여러 번 본 줄, 위쪽 줄(초상은 아래로 더 걸친다)
   */
  const startsOf = (g: Segment): Start[] => {
    const ranked = g.starts
      .map((s) => {
        const e = evidence(g, s);
        const clear = Number(s.self || (e.most > 0.5 && e.frames >= 2));
        return { s, ...e, clear, sure: s.self || e.most >= 0.5, y: rowY(s) };
      })
      .filter((x) => x.sure || x.s.cardId)
      .sort((a, b) => b.clear - a.clear || b.votes - a.votes || a.y - b.y);
    const out: typeof ranked = [];
    type Ranked = (typeof ranked)[number];
    /** x의 초상이 o의 것이 걸쳐 보인 것인지 */
    const spilled = (o: Ranked, x: Ranked) =>
      (o.s.self || o.frames >= 2 || o.y <= x.y) &&
      Math.abs(o.y - x.y) < g.pitch * faceReach(g, o.s, x.s);
    for (const x of ranked) if (x.sure || !out.some((o) => spilled(o, x))) out.push(x);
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
      const add = (frameY: number, self: boolean, read?: ReadCard) => {
        const cell = read?.cell;
        const y = frameY + offset;
        const near = (a: number, b: number) => Math.abs(a - b) < seg.pitch / 2;
        // 같은 기준끼리 견준다: 평균으로 바로잡은 자리는 칸의 평균과, 처음 본 자리는 이 프레임의 자리와. 바로잡은 첫 줄의 처음
        // 자리는 튄 것이라, 바로 이 프레임에서 찾았을 때만 견준다
        const sameLine = (s: Start) => {
          const at = startY(seg, s);
          return (
            near(at, cell?.y ?? y) || ((at === s.y || s.frame === frame.index) && near(s.y, y))
          );
        };
        let start =
          seg.starts.find((s) => cell && (s.cells.includes(cell) || s.row.includes(cell))) ??
          seg.starts.find(sameLine);
        if (!start) {
          start = {
            id: seg.starts.length,
            y,
            self,
            cardId: null,
            tries: 0,
            frame: frame.index,
            cells: [],
            row: [],
            face: null,
          };
          seg.starts.push(start);
        }
        start.self ||= self;
        // 본인인 줄 알기 전에 읽은 초상
        if (start.self && start.cardId) {
          start.face ??= start.cardId;
          start.cardId = null;
        }
        if (!read) return;
        if (!start.cells.includes(read.cell)) start.cells.push(read.cell);
        // 이 줄의 두 칸은 볼 때마다 고쳐 적는다: 튄 프레임에서는 아랫줄의 칸에 이어졌을 수 있다
        start.row[read.card.column] = read.cell;
        // 반대쪽은 반 줄 안의 가장 위 칸이다: 사람의 첫 줄 위는 멀고, 어긋나면 제 아랫줄이 더 가까울 수 있다
        const beside = cards
          .filter((c) => c.card.column !== read.card.column && near(c.card.center.y, frameY))
          .sort((a, b) => a.card.center.y - b.card.center.y)[0];
        // 쌓인 자리가 한 줄 안이면 두 칸의 가운데에서 둘 다 반 줄 안이다. 그보다 멀면 다른 줄의 칸에 이어진 것이다
        if (beside && Math.abs(beside.cell.y - read.cell.y) < seg.pitch)
          start.row[1 - read.card.column] = beside.cell;
      };
      for (const read of cards)
        if (startsPerson(read.card.color, read.card.column) && !covered(frame, read.card.name))
          add(read.card.center.y, false, read);
      const self = await attempt(ctx, 'factor header', () => selfStart(frame, ctx, list));
      if (self !== null) add(self, true);
      for (const s of seg.starts) {
        // 본인의 카드는 위쪽 초상으로 안다. 그것을 못 읽었을 때만 목록 안의 것을 본다
        if (s.cardId || s.face || (s.self && seg.owner) || s.tries >= PORTRAIT_TRIES) continue;
        const id = await startPortrait(frame, ctx, list, startY(seg, s) - offset);
        if (id === undefined) continue;
        s.tries++;
        if (s.self) s.face = id;
        else s.cardId = id;
      }
    },
    /** 지금까지 본 모든 줄의 주인. 앞에서 정한 뒤로 달라진 것이 없으면 null */
    resolve(): { track: FactorTrack; key: string; owner: FactorOwner }[] | null {
      const all = new Map<string, FactorTrack>();
      const input: FactorSegment[] = segments.map((g) => ({
        id: g.id,
        owner: g.owner,
        guess: g.guess,
        portrait: g.portrait,
        pitch: g.pitch,
        starts: startsOf(g).map((s) => ({
          id: s.id,
          y: Math.round(startY(g, s)),
          self: s.self,
          cardId: s.cardId,
        })),
        cards: g.tracks().map((t) => {
          all.set(t.key, t.data);
          return {
            key: t.key,
            y: Math.round(t.y),
            column: columnOf(g, t.x),
            name: majorityVote(t.data.names).value,
            stars: majorityVote(t.data.stars).value,
          };
        }),
      }));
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
  /** 육성 끝의 `인자획득` 화면을 읽는다: 한 줄에 하나씩이고 모두 본인의 인자다(D504) */
  result?: boolean;
}

/** 육성 끝의 `인자획득` 화면. 인자 상세와 함께 등록하므로 key의 앞부분이 다르다 */
export const factorResultRecognizer = (): ScreenRecognizer => factorRecognizer({ result: true });

export function factorRecognizer(opts: FactorRecognizerOptions = {}): ScreenRecognizer {
  const people = opts.people ? createPeopleReader() : null;
  const id = opts.result ? 'factor-result' : 'factor';
  let tracker: Tracker<FactorTrack> = createTracker<FactorTrack>(1, `${id}:`);
  let segment = 0;
  let offset = 0;
  /** 이번 연결에서 인자를 하나라도 읽었는지 */
  let found = false;
  let dict: NameDictionary | null = null;
  let dictSource: readonly string[] | undefined;

  const newSegment = (radius: number) => {
    segment++;
    offset = 0;
    const mine = createTracker<FactorTrack>(radius, `${id}:s${segment}:`);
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
    const pairs = cards.flatMap((card) => {
      const track = tracker.find(place(card, list))?.data;
      const hidden = covered(frame, card.name) || covered(frame, card.band);
      return track?.thumb && !hidden ? [{ card, track, thumb: track.thumb }] : [];
    });
    for (const [i, { card, track, thumb }] of pairs.entries()) {
      // 움직인 프레임마다 하는 일이다: 남은 것이 모두 어긋나도 같은 목록이면 그만 본다
      if (same > other + pairs.length - i) break;
      const now = await cropThumb(ctx, frame.info.id, card);
      if (!now) continue;
      const stars = majorityVote(track.stars).value;
      const otherStars = !!stars && !!card.stars && stars !== card.stars;
      if (!otherStars && sameName(thumb, now, card.name.height / card.name.width)) same++;
      else other++;
    }
    return same <= other;
  };

  return {
    id,
    kinds: [opts.result ? 'factor-result' : 'factor-detail'],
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
      const pitch = list.width * (opts.result ? ROW_PITCH : FACTOR_PITCH);
      const radius = Math.max(8, opts.result ? pitch * 0.4 : (list.width / columns) * 0.12);
      // 사람을 나누면 끊긴 구간도 이어 보거나 따로 묻는다: 다른 개체인지 알리지 않는다
      const opened = (await people?.changed(frame, ctx, list)) ?? false;
      if (opened) newSegment(radius);
      else if (followScroll(frame, radius) && !people)
        out.push({ type: 'individual-change', at: frame.at });

      const cards = await ctx.analyzer.factorCards(
        info.id,
        opts.result ? list : widened(list),
        columns,
      );
      // 스크롤로 이은 목록이라도 정말 같은 목록인지 본다. 사람마다 줄의 모양과 간격이 같아, 여러 줄을 단숨에 넘기면 부모의 끝에
      // 본인의 끝이 이어진다(D506). 한 줄에 하나씩인 목록도 한 줄 밀려 이어질 수 있다
      const followed = !opened && !frame.kindChanged && info.scroll?.ok;
      if (followed && info.scroll!.error > STILL)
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
        read.push({ card, cell: track });
        if (!people) t.line ??= Math.round((track.y / pitch) * 100) / 100;
        if (!hidden.stars) t.stars.push(card.stars);
        if (card.color && !hidden.name) t.colors.push(card.color);
        if (!hidden.name && !hidden.stars) t.thumb ??= await cropThumb(ctx, info.id, card);
        touched.set(track.key, t);
        if (ctx.ocr && !hidden.name && needsOcr(t)) ocrQueue.push({ card, track: t });
      }
      await readNames(ocrQueue, info.id, ctx, dict, opts.result ? ROW_NAME_READ : {});
      if (opts.result) {
        // 올려 보면 맨 윗줄이 바뀐다. 화면을 벗어난 줄도 번호를 고쳐 다시 내야 새로 나온 줄과 겹치지 않는다
        const all = tracker.all();
        const top = Math.min(...all.map((t) => t.y));
        for (const { key, y, data } of all) {
          const row = Math.round((y - top) / pitch);
          if (data.owner?.row === row) continue;
          data.owner = { id: 'result', role: 'self', cardId: null, row, column: 0 };
          touched.set(key, data);
        }
      }
      const emit = (key: string, t: FactorTrack) => {
        const e: FactorEvent = {
          ...toEvent(key, t, frame.at),
          ...(t.owner && { owner: t.owner }),
          ...(t.line !== undefined && { line: t.line }),
        };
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
