/**
 * 인자 상세(계승 탭)의 줄을 사람마다 나누기(순수).
 *
 * 탭에는 본인, 부모, 조부모의 인자가 위에서부터 이어진다. 한 사람의 목록은 늘 파란 인자 줄로 시작하고, 본인의 목록만
 * 초록 '인자' 띠 바로 아래에 있다. 스크롤 추적이 이어진 동안(구간)은 자리로 나누고, 끊긴 구간끼리는 같은 자리의 줄이
 * 같을 때만 잇는다. 이을 수 없으면 누구 것인지 모르는 것으로 둔다.
 */
import { editDistance } from './edit-distance.ts';

export interface SeenCard {
  key: string;
  /** 구간 안의 세로 자리 */
  y: number;
  column: 0 | 1;
  name: string | null;
  stars: number | null;
}

/** 한 사람의 첫 줄(파란 인자가 있는 줄) */
export interface PersonStart {
  /** 구간 안에서 찾은 순서. 위쪽의 첫 줄을 나중에 찾아도 바뀌지 않는다 */
  id: number;
  y: number;
  /** 초록 '인자' 띠 바로 아래: 본인 */
  self: boolean;
  /** 초상으로 알아본 카드 */
  cardId: string | null;
}

/** 스크롤 추적이 이어진 구간 하나 */
export interface FactorSegment {
  id: number;
  /** 화면 위쪽 초상으로 알아본 본인의 카드 */
  owner: string | null;
  /** 초상과 비슷해 보이는 카드(D494). 이름을 보일 때만 쓴다: 의상이 틀릴 수 있어 사람을 잇거나 가르지 않는다 */
  guess?: string | null;
  /** 이 구간에서 본 위쪽 초상의 번호(다른 초상이면 다른 수). 못 봤으면 null: 그사이 다른 개체를 열었을 수 있다(D492) */
  portrait: number | null;
  /** 줄 간격 */
  pitch: number;
  starts: readonly PersonStart[];
  cards: readonly SeenCard[];
}

export interface FactorPerson {
  id: string;
  role: 'self' | 'ancestor' | 'unknown';
  cardId: string | null;
  /** 모르는 줄을 읽을 때 열려 있던 본인 */
  self?: string;
}

export interface FactorPlace {
  person: FactorPerson;
  /** 그 사람의 목록에서 몇 번째 줄인지(0부터) */
  row: number;
  column: 0 | 1;
}

type Cell = Pick<SeenCard, 'name' | 'stars'>;
/** 줄 번호와 열 → 칸 */
type Cells = Map<string, Cell>;
const at = (row: number, column: number) => `${row}:${column}`;

interface Part {
  segment: number;
  owner: string | null;
  guess: string | null;
  portrait: number | null;
  start: PersonStart | null;
  cells: Cells;
  cards: { key: string; row: number; column: 0 | 1 }[];
  /** 목록의 끝까지 보였으면 줄 수(다음 사람의 첫 줄이 있다) */
  length: number | null;
}

interface Known {
  person: FactorPerson;
  owner: string | null;
  guess: string | null;
  portrait: number | null;
  cells: Cells;
  length: number | null;
}

/** 글자 몇 개를 다르게 읽은 같은 이름 */
const SAME_NAME = 0.66;
/** 겹친 칸이 적어도 이만큼 뚜렷이 어긋나면 다른 목록이다. 한 칸은 잘못 읽은 것일 수 있다 */
const CLASHES = 2;

function partsOf(s: FactorSegment): Part[] {
  const starts = [...s.starts].sort((a, b) => a.y - b.y);
  const slack = s.pitch / 2;
  const make = (start: PersonStart | null, from: number, to: number): Part => {
    const mine = s.cards.filter((c) => c.y >= from - slack && c.y < to - slack);
    const base = start?.y ?? Math.min(...mine.map((c) => c.y));
    const cards = mine.map((c) => ({
      key: c.key,
      row: Math.round((c.y - base) / s.pitch),
      column: c.column,
    }));
    const cells: Cells = new Map();
    mine.forEach((c, i) => {
      const { row, column } = cards[i]!;
      if (c.name || c.stars) cells.set(at(row, column), { name: c.name, stars: c.stars });
    });
    const last = Math.max(-1, ...cards.map((c) => c.row));
    return {
      segment: s.id,
      owner: s.owner,
      guess: s.guess ?? null,
      portrait: s.portrait,
      start,
      cells,
      cards,
      length: Number.isFinite(to) ? last + 1 : null,
    };
  };
  const out = starts.map((st, i) => make(st, st.y, starts[i + 1]?.y ?? Infinity));
  const before = make(null, -Infinity, starts[0]?.y ?? Infinity);
  return before.cards.length ? [before, ...out] : out;
}

/** 겹친 칸 견주기. same: 같은 목록이면 true, 다른 목록이면 false, 겹친 칸이 모자라면 null. exact = 글자까지 같은 이름의 수 */
function compare(a: Known, p: Part, shift: number): { same: boolean | null; exact: number } {
  let [cells, names, wrongStars, exact, clashes] = [0, 0, 0, 0, 0];
  for (const [k, c] of p.cells) {
    const [row, column] = k.split(':').map(Number) as [number, number];
    const o = a.cells.get(at(row + shift, column));
    if (!o || !o.name || !c.name) continue;
    cells++;
    if (o.name === c.name) exact++;
    const wrong = editDistance(o.name, c.name) / Math.max(o.name.length, c.name.length);
    const sameName = 1 - wrong >= SAME_NAME;
    const otherStars = !!o.stars && !!c.stars && o.stars !== c.stars;
    if (sameName) names++;
    if (otherStars) wrongStars++;
    if (!sameName || otherStars) clashes++;
  }
  if (names >= Math.max(2, cells / 2) && wrongStars <= cells / 5) return { same: true, exact };
  return { same: cells >= 4 || clashes >= CLASHES ? false : null, exact };
}

const conflicts = (a: string | null, b: string | null) => !!a && !!b && a !== b;

type Portrait = Pick<Known, 'owner' | 'portrait'>;
/** 위쪽 초상이 같은 사람인지. 어느 한쪽이라도 초상을 못 봤으면 모르므로 아니다 */
const samePortrait = (a: Portrait, b: Portrait): boolean =>
  !conflicts(a.owner, b.owner) &&
  a.portrait !== null &&
  b.portrait !== null &&
  (a.portrait === b.portrait || (!!a.owner && a.owner === b.owner));

/** 이 부분이 아는 사람의 목록에 이어지면 몇 줄 아래인지. 아니면 null */
function shiftOnto(k: Known, p: Part): number | null {
  if (conflicts(k.owner, p.owner)) return null;
  if (p.start) {
    if (p.start.self !== (k.person.role === 'self') || k.person.role === 'unknown') return null;
    if (conflicts(k.person.cardId, p.start.cardId)) return null;
    const { same } = compare(k, p, 0);
    // 본인은 한 화면에 하나라, 초상이 같으면 아직 겹친 칸이 모자라도 같은 사람으로 본다
    return (same ?? (p.start.self && samePortrait(k, p))) ? 0 : null;
  }
  const rows = [...k.cells.keys()].map((x) => Number(x.split(':')[0]));
  const height = Math.max(0, ...p.cards.map((c) => c.row)) + 1;
  /**
   * 자리를 모르고 잇는 것이라 닮은 이름(레이스의 진수·속, ·체, ·지)만으로는 잇지 않는다. 글자까지 같은 이름이 둘 이상이고
   * 가장 많은 자리 하나로 본다(이름은 사전으로 고쳐 온 것이라 같은 줄이면 대개 똑같다)
   */
  let best: { shift: number; exact: number; tie: boolean } | null = null;
  for (let shift = 0; shift <= Math.max(-1, ...rows); shift++) {
    // 목록이 끝난 자리는 어긋날 수 없다
    if (k.length !== null && shift + height > k.length) continue;
    if (k.length !== null && p.length !== null && shift + p.length !== k.length) continue;
    const { same, exact } = compare(k, p, shift);
    if (!same || exact < 2 || (best && exact < best.exact)) continue;
    const tie: boolean = best !== null && exact === best.exact;
    best = { shift, exact, tie };
  }
  return best && !best.tie ? best.shift : null;
}

function absorb(k: Known, p: Part, shift: number): void {
  for (const [key, c] of p.cells) {
    const [row, column] = key.split(':').map(Number) as [number, number];
    const to = at(row + shift, column);
    const old = k.cells.get(to);
    k.cells.set(to, { name: old?.name ?? c.name, stars: old?.stars ?? c.stars });
  }
  if (p.length !== null) k.length ??= p.length + shift;
  k.owner ??= p.owner;
  k.guess ??= p.guess;
  k.portrait ??= p.portrait;
  // 본인의 카드는 위쪽 초상으로 안다. 처음에 가려졌다가 뒤에 알 수 있다
  const cardId = p.start?.cardId ?? (k.person.role === 'self' ? k.owner : null);
  if (cardId && !k.person.cardId) k.person = { ...k.person, cardId };
}

interface Placed {
  part: Part;
  to: Known;
  shift: number;
}

/**
 * 이름이 모두 가려 별만 보인 줄의 자리(D494). 바로 아래 사람의 목록이 다른 구간에 이어졌고, 거기서 그 위에 있던 사람의 끝줄들과
 * 별이 어긋나지 않으면 그 줄을 다시 본 것이다. 이미 아는 칸에만 놓으므로 그 사람에게 새로 더해지는 것은 없다
 */
function tailOf(placed: readonly Placed[], parts: readonly Part[], p: Part): Placed | null {
  if (p.length === null || [...p.cells.values()].some((c) => c.name)) return null;
  const follows = (a: Part, b: Part | undefined) => b?.segment === a.segment;
  const placeOf = (x: Part) => placed.find((y) => y.part === x);
  const next = parts[parts.indexOf(p) + 1];
  const below = next && follows(p, next) ? placeOf(next)?.to : undefined;
  const above = new Map<Known, number>();
  parts.forEach((x, i) => {
    const after = parts[i + 1];
    const to = x !== p && follows(x, after) && placeOf(after!)?.to === below && placeOf(x)?.to;
    if (below && to && to.length !== null) above.set(to, to.length - p.length!);
  });
  const [only, ...more] = above;
  if (!only || more.length) return null;
  const [to, shift] = only;
  const known = p.cards.every(({ row, column }) => {
    const old = to.cells.get(at(row + shift, column));
    const stars = p.cells.get(at(row, column))?.stars;
    return !!old?.name && !!stars && old.stars === stars;
  });
  return known ? { part: p, to, shift } : null;
}

/** 그 구간을 볼 때 열려 있던 본인: 앞에서 가장 가까운 본인, 없으면 뒤에서. 초상이 다르면 다른 개체이고, 못 봤으면 모른다 */
function selfNear(placed: readonly { part: Part; to: Known }[], p: Part): string | undefined {
  const selves = placed
    .filter((x) => x.part.start?.self && samePortrait(x.to, p))
    .map((x) => ({ id: x.to.person.id, segment: x.part.segment }))
    .sort((a, b) => a.segment - b.segment);
  const near = selves.findLast((x) => x.segment <= p.segment) ?? selves[0];
  return near?.id;
}

/** 카드 key → 누구의 몇 번째 줄인지. 사람 id는 처음 본 구간과 첫 줄로 정해, 더 보고 다시 불러도 같다 */
export function resolvePeople(segments: readonly FactorSegment[]): Map<string, FactorPlace> {
  const known: Known[] = [];
  const placed: Placed[] = [];
  const parts = segments.flatMap(partsOf);
  const attach = (p: Part): boolean => {
    const hits = known.flatMap((k) => {
      const shift = shiftOnto(k, p);
      return shift === null ? [] : [{ k, shift }];
    });
    // 둘 이상에 이어지면 가를 수 없다. 첫 줄부터 아는 목록은 먼저 본 사람으로 본다
    if (!hits.length || (!p.start && hits.length > 1)) return false;
    const { k, shift } = hits[0]!;
    absorb(k, p, shift);
    placed.push({ part: p, to: k, shift });
    return true;
  };
  const add = (p: Part, id: string, role: FactorPerson['role']) => {
    const cardId = role === 'self' ? (p.start?.cardId ?? p.owner) : (p.start?.cardId ?? null);
    const k: Known = {
      person: { id, role, cardId },
      owner: p.owner,
      guess: p.guess,
      portrait: p.portrait,
      cells: new Map(),
      length: null,
    };
    absorb(k, p, 0);
    known.push(k);
    placed.push({ part: p, to: k, shift: 0 });
  };
  for (const p of parts)
    if (p.start && !attach(p))
      add(p, `${p.segment}.${p.start.id}`, p.start.self ? 'self' : 'ancestor');
  // 이은 만큼 목록이 길어지므로, 더 이을 것이 없을 때까지
  let rest = parts.filter((p) => !p.start);
  for (let before = -1; before !== rest.length;) {
    before = rest.length;
    rest = rest.filter((p) => !attach(p));
  }
  for (const p of rest) {
    if (attach(p)) continue;
    const tail = tailOf(placed, parts, p);
    if (tail) {
      placed.push(tail);
      continue;
    }
    add(p, `${p.segment}.u`, 'unknown');
    const k = known.at(-1)!;
    const self = selfNear(placed, p);
    k.person = { ...k.person, cardId: p.owner, ...(self && { self }) };
  }
  for (const k of known)
    if (k.person.role !== 'ancestor' && !k.person.cardId && k.guess)
      k.person = { ...k.person, cardId: k.guess };

  const out = new Map<string, FactorPlace>();
  for (const { part, to, shift } of placed)
    for (const c of part.cards)
      out.set(c.key, { person: to.person, row: c.row + shift, column: c.column });
  return out;
}
