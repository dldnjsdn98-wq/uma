/**
 * 재획득 인식기(FAC-11): `인자선택` 화면에서 회차(쪽)마다 목록을 내리면 줄마다 이름·별을 읽는다.
 *
 * - 회차를 섞지 않는다: 제목과 쪽 점이 서로 맞고 직전 프레임과도 같아야 그 회차로 센다. 옆으로 넘기면 제목이 목록보다
 *   먼저 바뀐다. 어긋나거나 못 읽은 프레임은 버린다.
 * - 줄 번호는 스크롤 막대와 줄 자리로 프레임마다 바로 구한다. 앞 프레임을 이어 따라가지 않으므로, 빨리 내려 건너뛴
 *   줄은 빈 번호로 남는다(덜 읽음).
 * - 빨리 내리는 중에는 막대와 목록이 어긋나 번호가 밀릴 수 있다. 이름 그림을 앞서 본 줄과 견줘 밀린 프레임을 버리고,
 *   멈춘 프레임을 더 믿는다(D162).
 * - 이름·별을 모으고 다수결로 정하는 것은 계승 상세(`factor.ts`)와 같다.
 */
import type { FactorRerollRow, RecognitionEvent } from '@uma/schema/capture';
import {
  cropRgba,
  majorityVote,
  readPageDots,
  readScrollThumb,
  normRect,
  probeMatches,
  regionStats,
  regionSignature,
  signatureMaxDiff,
  type FactorCardHit,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import {
  createNameDictionary,
  needsOcr,
  newFactorTrack,
  readNames,
  type ReadNameOptions,
  toEvent,
  type FactorTrack,
  type NameDictionary,
} from './factor.ts';
import { attempt, covered, readRegion, region } from './training-region.ts';

type RerollEvent = Extract<RecognitionEvent, { type: 'factor-reroll' }>;
type PageAt = RerollEvent['page'];

/** 줄 간격(카드 폭 비율)과, 줄 간격을 1로 본 치수: 목록 위에서 첫 카드까지·목록 끝에서 남는 여백(폴드 실측) */
const PITCH = 120 / 984;
const TOP_GAP = 9 / 120;
const END_GAP = 28 / 120;
/** 맨 아래까지 내렸을 때 마지막 카드와 목록 끝 사이 */
const BOTTOM_GAP = 44 / 120;
/** 줄 번호가 정수에서 이만큼 넘게 벗어나면 그 프레임은 버린다(목록이 끝에서 튕기는 중 등) */
const INDEX_ERROR = 0.3;
/** 믿을 만한 이름·별 표 수 */
const SURE_VOTES = 2;
/** 제목을 못 읽거나 쪽 점과 어긋난 채 같은 쪽이 이만큼 이어지면 회차를 모르는 채로 읽는다(사용자에게 묻는다) */
const UNKNOWN_FRAMES = 4;
/** 앞서 읽은 회차로 돌아왔을 때 같은 목록인지 다시 읽어 볼 줄 수 */
const RECHECK_ROWS = 3;
/** 다른 목록으로 보이는 프레임이 이만큼 이어지면 새 묶음으로 본다 */
const DIFFERENT_FRAMES = 2;
/** 견줄 줄이 안 보이는 프레임이 이만큼 이어지면 기다리는 중이라고 알린다 */
const WAITING_FRAMES = 3;
/** 이만큼 못 본 뒤에 다시 나오면 다른 육성으로 본다 */
const NEW_SET_MS = 10 * 60_000;
/** 줄 그림(이름부터 별까지) 폭 */
const THUMB_WIDTH = 320;
/** 목록 끝에서 튕기는 중으로 보는 어긋남(줄 간격 비율). 그동안은 막대 길이도 줄어 전체 줄 수를 잴 수 없다 */
const BOUNCE = 0.15;

/** 한글 글자 인식은 끝의 ○를 낱자 ㅇ으로 읽는다. 인자 이름은 ㅇ으로 끝나지 않는다 */
const NAME_READ: ReadNameOptions = {
  clean: (raw) => raw.replace(/ㅇ[.\s]*$/, '○'),
  english: true,
};

/** 이름 그림의 서명 차이가 이 안이면 같은 줄. 캡처 실측: 같은 줄은 21 이하, 다른 줄은 99%가 32 이상 */
const SAME_ROW = 26;
/** 줄 간격의 이 비율보다 덜 움직였으면 멈춘 프레임 */
const STILL = 0.05;

/**
 * 번호가 서로 맞는 프레임들의 묶음. 겹치는 줄로 이어진 프레임은 번호가 다 같이 맞거나 다 같이 밀려 있다.
 * still = 멈춘 프레임이 들어 있다(막대와 목록이 어긋날 수 없으니 번호를 믿는다)
 */
interface Run {
  still: boolean;
  frames: number;
}

interface RowTrack extends FactorTrack {
  run: Run;
  sig: Uint8Array;
  /** 줄 그림을 자른 프레임에서 읽은 이름(못 읽었으면 null) */
  thumbName: string | null;
}

interface PlacedRow {
  index: number;
  card: FactorCardHit;
}

interface Page {
  at: PageAt;
  round: number | null;
  rows: Map<number, RowTrack>;
  totals: number[];
  last: string;
}

/** `재획득 인자 3` → 3, `기존 인자` → 0, 그 밖은 null */
export function rerollRoundOf(text: string | null): number | null {
  const t = (text ?? '').replace(/\s+/g, '');
  if (/^기존인?자?/.test(t)) return 0;
  const m = /^재?획득인자(\d{1,2})$/.exec(t);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/** 쪽 순서는 마지막 회차부터 `기존 인자`까지다 */
const roundOfPage = (p: PageAt) => p.count - 1 - p.index;

/** 목록이 맨 위나 맨 아래에서 튕기는 중인지: 끝에 닿았는데 첫(끝) 카드가 제자리보다 안쪽에 있다 */
function bouncing(
  cards: readonly FactorCardHit[],
  list: Rect,
  thumb: { top: number; size: number },
): boolean {
  const first = cards[0];
  const last = cards.at(-1);
  if (!first || !last) return false;
  const pitch = list.width * PITCH;
  const above = (first.band.y - list.y) / pitch;
  const below = (list.y + list.height - last.band.y - last.band.height) / pitch;
  return (
    (thumb.top < 0.005 && above > TOP_GAP + BOUNCE) ||
    (thumb.top + thumb.size > 0.995 && below > BOTTOM_GAP + BOUNCE)
  );
}

/** 자리를 재지 않은 탐침을 위아래로 찾아보는 범위와 간격(게임 영역 높이 비율) */
const BUTTON_REACH = 0.03;
const BUTTON_STEP = 0.0025;

/**
 * 진단: 자리를 재지 않은 화면비에서 [인자 목록] 단추 탐침이 맞는지(D380). 맞은 자리의 어긋남(dy, 높이 비율)과
 * 원래 자리의 색을 남겨, 다음에 자리를 정하는 근거로 쓴다. 판정에는 쓰지 않는다
 */
async function logButton(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<void> {
  const { info } = frame;
  for (const probe of info.layout?.unverified ?? []) {
    const [x, y, w, h] = probe.at;
    const top = Math.max(0, y - BUTTON_REACH);
    const box = normRect([x, top, w, Math.min(1, y + h + BUTTON_REACH) - top], info.area);
    const img = await ctx.analyzer.crop(info.id, box, 4096);
    const all = { x: 0, y: 0, width: img.width, height: img.height };
    const at = (dy: number) => ({
      ...probe,
      at: [
        0,
        (y + dy - top) / (box.height / info.area.height),
        1,
        h / (box.height / info.area.height),
      ] as [number, number, number, number],
    });
    const steps = Math.round(BUTTON_REACH / BUTTON_STEP);
    const found = Array.from({ length: steps * 2 + 1 }, (_, i) => (i - steps) * BUTTON_STEP)
      .sort((a, b) => Math.abs(a) - Math.abs(b))
      .find((dy) => probeMatches(img, all, at(dy)));
    const s = regionStats(img, normRect(at(0).at, all));
    ctx.debug?.(
      `UmaCapture reroll button=${found === undefined ? 0 : 1} dy=${found?.toFixed(4) ?? 'n'} at=${s.mean.map(Math.round).join(',')}/${Math.round(s.std)} hidden=${covered(frame, normRect(probe.at, info.area)) ? 1 : 0}`,
    );
  }
}

/** 줄 번호를 붙인 카드. 번호가 맞아떨어지지 않으면 null */
function placeRows(
  cards: readonly FactorCardHit[],
  list: Rect,
  thumb: { top: number; size: number },
  known: number | null,
): { total: number; offset: number; rows: PlacedRow[] } | null {
  const pitch = list.width * PITCH;
  const view = list.height / pitch;
  const total = known ?? Math.round(view / thumb.size);
  const range = Math.max(0, total - (view - END_GAP));
  const offset = range > 0 && thumb.size < 1 ? (thumb.top / (1 - thumb.size)) * range : 0;
  const rows: PlacedRow[] = [];
  for (const card of cards) {
    const at = offset + (card.band.y - list.y) / pitch - TOP_GAP;
    const index = Math.round(at);
    if (Math.abs(at - index) > INDEX_ERROR || index < 0 || index >= total) return null;
    rows.push({ index, card });
  }
  return { total, offset, rows };
}

const settledName = (t: FactorTrack): string | null => {
  const v = majorityVote(t.names);
  return v.value !== null && v.votes >= SURE_VOTES && !v.conflict && t.exact.has(v.value)
    ? v.value
    : null;
};

function toRow(index: number, t: FactorTrack): FactorRerollRow {
  const e = toEvent('', t, 0);
  return {
    index,
    name: e.name ?? e.raw[0] ?? null,
    stars: e.stars,
    color: e.color,
    sure: settledName(t) !== null && !e.conflict && e.votes.stars >= SURE_VOTES,
    raw: e.raw,
    ...(e.thumb ? { thumb: e.thumb } : {}),
  };
}

/** 목록 그림에서 줄마다 이름 자리의 서명. 목록을 한 번만 자르고 줄이지 않는다(줄이는 쪽이 훨씬 오래 걸린다) */
async function rowSignatures(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  list: Rect,
  rows: readonly PlacedRow[],
): Promise<Uint8Array[]> {
  const img = await ctx.analyzer.crop(frame.info.id, list, 4096);
  const k = img.width / list.width;
  return rows.map(({ card }) =>
    regionSignature(
      cropRgba(img, {
        x: Math.round(img.width * 0.09),
        y: Math.round((card.band.y - list.y) * k + card.band.height * k * 0.12),
        width: Math.round(img.width * 0.67),
        height: Math.max(1, Math.round(card.band.height * k * 0.75)),
      }),
    ),
  );
}

/**
 * 이 프레임의 줄 번호를 앞서 본 줄과 견준다. 번호가 맞으면 그 프레임이 들어갈 묶음, 버릴 프레임이면 null.
 * 어긋나면 멈춘 프레임 쪽을 믿고, 둘 다 움직이는 중이면 여러 장이 맞은 쪽을 믿는다. 밀린 것으로 드러난 묶음의 줄은
 * 지운다(지금 안 보이는 줄은 못 본 줄로 돌아간다)
 */
function agree(
  p: Page,
  rows: readonly PlacedRow[],
  sigs: readonly Uint8Array[],
  still: boolean,
): Run | null {
  const score = new Map<Run, number>();
  for (const [i, { index }] of rows.entries()) {
    const old = p.rows.get(index);
    if (!old) continue;
    const same = signatureMaxDiff(old.sig, sigs[i]!) <= SAME_ROW;
    score.set(old.run, (score.get(old.run) ?? 0) + (same ? 1 : -1));
  }
  const wrong = [...score].flatMap(([run, n]) => (n < 0 ? [run] : []));
  if (!still && wrong.some((run) => run.still || run.frames > 1)) return null;
  for (const [index, t] of p.rows) if (wrong.includes(t.run)) p.rows.delete(index);
  // 한 장씩뿐이고 둘 다 움직이는 중: 어느 쪽이 밀렸는지 모르니 둘 다 버린다
  if (wrong.length && !still) return null;
  const joined = [...score.keys()].filter((run) => !wrong.includes(run));
  const run: Run = {
    still: still || joined.some((r) => r.still),
    frames: 1 + joined.reduce((n, r) => n + r.frames, 0),
  };
  for (const t of p.rows.values()) if (joined.includes(t.run)) t.run = run;
  return run;
}

export function factorRerollRecognizer(): ScreenRecognizer {
  let set = 1;
  let pages = new Map<number, Page>();
  let pageCount = 0;
  let green: string | null = null;
  let lastAt = -1;
  let clears = 0;
  /** 직전 프레임의 회차·쪽(맞았을 때만) */
  let previous = '';
  /** 쪽은 그대로인데 회차를 모르는 프레임이 이어진 수 */
  let unknown = { page: -1, frames: 0 };
  /** 지금 보고 있는 쪽. 다른 쪽을 보다 돌아오면 같은 목록인지 다시 확인한다 */
  let visiting = -1;
  /** 직전 프레임의 스크롤 자리와 줄(멈췄는지 본다) */
  let before: { offset: number; tops: number[]; sigs: Uint8Array[] } | null = null;
  let checked = false;
  let different = 0;
  /** 견줄 줄이 안 보인 프레임이 이어진 수 */
  let waiting = 0;
  let dict: NameDictionary | null = null;
  let dictSource: readonly string[] | undefined;
  let title: { sig: Uint8Array; text: string | null } | null = null;

  const leave = () => {
    previous = '';
    unknown = { page: -1, frames: 0 };
    visiting = -1;
    before = null;
    // 다시 들어오면 바뀐 것이 없어도 한 번 낸다: 받는 쪽이 같은 육성의 화면임을 안다
    for (const p of pages.values()) p.last = '';
  };
  const newSet = () => {
    if (pages.size) set++;
    pages = new Map();
    pageCount = 0;
    green = null;
    different = 0;
    leave();
  };

  /** 제목 글자. 그림이 그대로면 앞에서 읽은 것을 쓴다 */
  const readTitle = async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    rect: Rect,
  ): Promise<string | null> => {
    const r = await readRegion(frame, ctx, rect, { skipIf: title?.text ? title.sig : null });
    if (!r.skipped) title = { sig: r.sig, text: r.text };
    return title!.text;
  };

  /** 이 프레임을 어느 쪽으로 셀지. 버릴 프레임이면 null */
  const settle = (page: PageAt, round: number | null): Page | null => {
    if (round !== null && round === roundOfPage(page)) {
      unknown = { page: -1, frames: 0 };
      const key = `${round}:${page.index}/${page.count}`;
      const same = key === previous;
      previous = key;
      if (!same) return null;
    } else {
      previous = '';
      unknown =
        unknown.page === page.index
          ? { page: page.index, frames: unknown.frames + 1 }
          : { page: page.index, frames: 1 };
      round = null;
      if (unknown.frames < UNKNOWN_FRAMES) return null;
    }
    if (pageCount && pageCount !== page.count) {
      newSet();
      return null;
    }
    pageCount = page.count;
    let p = pages.get(page.index);
    if (!p) pages.set(page.index, (p = { at: page, round, rows: new Map(), totals: [], last: '' }));
    p.round ??= round;
    if (visiting !== page.index) {
      visiting = page.index;
      checked = ![...p.rows.values()].some((t) => settledName(t) !== null);
      // 견줄 만큼 확실히 읽은 줄이 없으면 앞서 읽은 것에 섞지 않고 처음부터 다시 읽는다
      if (checked) p.rows.clear();
      different = 0;
      waiting = 0;
      before = null;
    }
    return p;
  };

  /** 돌아온 쪽이 앞서 읽은 목록과 같은지: 같음·다름·아직 모름 */
  const compare = async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    p: Page,
    rows: readonly PlacedRow[],
  ): Promise<'same' | 'different' | 'unseen' | null> => {
    const seen = rows
      .flatMap(({ index, card }) => {
        const old = p.rows.get(index);
        const name = old && settledName(old);
        return old && name ? [{ index, card, old, name, track: newFactorTrack() }] : [];
      })
      .slice(0, RECHECK_ROWS);
    if (!seen.length) return 'unseen';
    await readNames(seen, frame.info.id, ctx, dict, NAME_READ);
    // 읽은 이름이 모두 똑같은 칸수만큼 떨어진 줄의 것이면 다른 목록이 아니라 줄 번호가 밀린 프레임이다
    const shifts = new Set(
      seen.flatMap(({ index, track }) => {
        const now = track.names[0] ?? null;
        if (now === null || !track.exact.has(now)) return [];
        const at = [...p.rows].find(([, t]) => settledName(t) === now)?.[0];
        return [at === undefined ? null : at - index];
      }),
    );
    if (shifts.size === 1 && ![0, null].includes([...shifts][0]!)) return null;
    let same = false;
    for (const { card, old, name, track } of seen) {
      const now = track.names[0] ?? null;
      if (now === null || !track.exact.has(now)) continue;
      if (now !== name) return 'different';
      const stars = majorityVote(old.stars);
      // 청·적·녹은 이름이 같아도 별이 다르면 다른 목록이다
      if (card.color !== 'white' && card.stars && stars.votes >= SURE_VOTES)
        if (card.stars !== stars.value) return 'different';
      same = true;
    }
    return same ? 'same' : null;
  };

  const eventOf = (p: Page, at: number): RerollEvent | null => {
    const rows = [...p.rows].sort((a, b) => a[0] - b[0]).map(([i, t]) => toRow(i, t));
    const total = majorityVote(p.totals).value;
    const names = rows.flatMap((r) => (r.name === null ? [] : [r.name]));
    const e: RerollEvent = {
      type: 'factor-reroll',
      at,
      key: `reroll:s${set}:p${p.at.index}`,
      set,
      round: p.round,
      page: p.at,
      rows,
      total,
      complete:
        total !== null &&
        rows.length === total &&
        rows.every((r, i) => r.index === i && r.name !== null && r.stars !== null) &&
        // 한 회차에 같은 인자는 한 번만 나온다. 두 번 나오면 줄 번호가 어긋난 것이다
        new Set(names).size === names.length,
      ...(waiting >= WAITING_FRAMES ? { waiting: true } : {}),
    };
    const last = JSON.stringify([
      e.round,
      e.total,
      e.complete,
      e.waiting,
      rows.map((r) => [r.index, r.name, r.stars, r.color, r.sure]),
    ]);
    if (last === p.last) return null;
    p.last = last;
    return e;
  };

  return {
    id: 'factor-reroll',
    kinds: ['factor-reroll'],
    async recognize(frame, ctx) {
      const { info } = frame;
      const list = info.list;
      const spot = {
        title: region(frame, 'title'),
        pages: region(frame, 'pages'),
        bar: region(frame, 'scrollbar'),
      };
      if (!list || !spot.title || !spot.pages || !spot.bar) return [];
      if (frame.kindChanged) {
        leave();
        if (ctx.debug) await attempt(ctx, 'reroll button', () => logButton(frame, ctx));
      }
      if (lastAt >= 0 && frame.at - lastAt > NEW_SET_MS) newSet();
      lastAt = frame.at;
      const cleared = ctx.options.rerollClears?.() ?? 0;
      if (cleared !== clears) newSet();
      clears = cleared;
      // 우리 버블·패널이 회차나 스크롤 막대를 덮으면 어느 줄인지 알 수 없다
      if ([spot.title, spot.pages, spot.bar].some((r) => covered(frame, r))) return [];
      if (ctx.options.factorNames !== dictSource) {
        dictSource = ctx.options.factorNames;
        dict = dictSource ? createNameDictionary(dictSource) : null;
      }

      const dots = readPageDots(await ctx.analyzer.crop(info.id, spot.pages, 4096));
      if (!dots) {
        previous = '';
        return [];
      }
      const round = rerollRoundOf(await readTitle(frame, ctx, spot.title));
      const p = settle(dots, round);
      ctx.debug?.(
        `UmaCapture reroll set=${set} page=${dots.index}/${dots.count} round=${round ?? 'n'} use=${p ? 1 : 0}`,
      );
      if (!p) return [];

      const thumb = readScrollThumb(await ctx.analyzer.crop(info.id, spot.bar, 4096));
      if (!thumb) return [];
      const known = majorityVote(p.totals);
      const cards = await ctx.analyzer.factorCards(info.id, list, 1);
      // 스크롤할 것이 없으면(막대가 없거나 꽉 참) 보이는 줄이 전부다. 이런 짧은 목록은 캡처로 확인하지 못했다
      const short = thumb.size > 0.98;
      const total = short
        ? cards.length
        : known.votes >= SURE_VOTES && !known.conflict
          ? known.value
          : null;
      const loose = !short && bouncing(cards, list, thumb);
      if (loose && total === null) return [];
      const placed = placeRows(cards, list, thumb, total);
      if (!placed?.rows.length) return [];
      const rows = placed.rows.filter((r) => !covered(frame, r.card.band));

      if (!checked) {
        const result = await compare(frame, ctx, p, rows);
        if (result === 'same') {
          checked = true;
          waiting = 0;
        } else {
          different = result === 'different' ? different + 1 : 0;
          if (different >= DIFFERENT_FRAMES) {
            newSet();
            return [];
          }
          waiting = result === 'unseen' ? waiting + 1 : 0;
          const e = waiting >= WAITING_FRAMES ? eventOf(p, frame.at) : null;
          return e ? [e] : [];
        }
      }

      const sigs = await rowSignatures(frame, ctx, list, rows);
      const tops = rows.map((r) => r.card.band.y);
      const near = list.width * PITCH * STILL;
      const still =
        !!before &&
        before.tops.length === tops.length &&
        Math.abs(placed.offset - before.offset) < STILL &&
        tops.every((y, i) => Math.abs(y - before!.tops[i]!) <= near) &&
        sigs.filter((s, i) => signatureMaxDiff(s, before!.sigs[i]!) <= SAME_ROW).length * 2 >
          sigs.length;
      before = { offset: placed.offset, tops, sigs };
      const run = agree(p, rows, sigs, still);
      ctx.debug?.(
        `UmaCapture reroll-place first=${rows[0]?.index ?? 'n'} n=${rows.length} still=${still ? 1 : 0} use=${run ? 1 : 0}`,
      );
      if (!run) return [];

      if (!loose)
        p.totals.push(
          short ? cards.length : Math.round(list.height / (list.width * PITCH) / thumb.size),
        );
      const seen: { card: FactorCardHit; track: RowTrack; reads: number }[] = [];
      for (const [i, { index, card }] of rows.entries()) {
        let t = p.rows.get(index);
        if (!t) {
          t = { ...newFactorTrack(), run, sig: sigs[i]!, thumbName: null };
          p.rows.set(index, t);
        } else if (still) t.sig = sigs[i]!;
        seen.push({ card, track: t, reads: t.names.length });
        t.stars.push(card.stars);
        if (card.color) t.colors.push(card.color);
      }
      const queue = ctx.ocr ? seen.filter((r) => needsOcr(r.track)) : [];
      await readNames(queue, info.id, ctx, dict, NAME_READ);
      // 줄 그림은 정해진 이름과 같게 읽힌 프레임의 것을 쓴다. 이름이 바뀌면 그림도 바꾼다
      for (const { card, track: t, reads } of seen) {
        const read = t.names.length > reads ? (t.names.at(-1) ?? null) : null;
        const better =
          read !== null && read !== t.thumbName && read === majorityVote(t.names).value;
        if (t.thumb && !better) continue;
        const thumbImage = await ctx.analyzer
          .crop(info.id, card.band, THUMB_WIDTH)
          .catch(() => undefined);
        if (!thumbImage) continue;
        t.thumb = thumbImage;
        t.thumbName = read;
      }

      // 녹 인자(고유기)는 한 육성에서 바뀌지 않는다
      for (const t of p.rows.values()) {
        const name = majorityVote(t.colors).value === 'green' ? settledName(t) : null;
        if (name === null) continue;
        if (green !== null && green !== name) {
          newSet();
          return [];
        }
        green = name;
      }
      const e = eventOf(p, frame.at);
      if (e)
        ctx.debug?.(
          `UmaCapture reroll-rows page=${p.at.index} rows=${e.rows.length}/${e.total ?? 'n'} sure=${e.rows.filter((r) => r.sure).length} complete=${e.complete ? 1 : 0}`,
        );
      return e ? [e] : [];
    },
  };
}
