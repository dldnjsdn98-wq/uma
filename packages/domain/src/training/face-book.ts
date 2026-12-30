/**
 * 훈련 메뉴의 얼굴 익히기(TRN-18, T29 조각 D). 얼굴의 서명은 인물마다 하나이고 카드 그림과는 견줄 수 없어, 덱을 아는 육성에서 본 얼굴에 '이
 * 인물들 가운데 하나'를 적어 둔다. 순수 계산이고, 두 서명이 같은 얼굴인지는 부르는 쪽이 준다(`@uma/core`의 `sameFace`).
 *
 * 견준 결과를 믿는 정도가 다르다:
 * - true(같음)는 믿는다
 * - null(모름)이면 그 얼굴을 쓰지 않는다: 익힌 얼굴도, 처음 보는 얼굴도 아니다
 * - false(다름)는 얼굴의 자리가 크게 어긋났을 때 같은 인물에서도 나온다. 그래서 다른 인물이라고 보는 것은 **한 메뉴에서 함께 본** 두 얼굴뿐이다:
 *   한 인물은 한 번에 한 자리에만 있다
 */
import type { MenuFaceRead, SupportType } from './menu-faces.ts';
import type { StatName } from './text.ts';

/** 두 서명이 같은 얼굴이면 true, 다르면 false, 모르면 null. 서명은 모양을 묻지 않는 글자다 */
export type SameFace = (a: string, b: string) => boolean | null;

/** 익힌 얼굴 하나. 인물(캐릭터 id) 가운데 누구인지 모르면 여럿이다. `RunFace`처럼 기기 안에만 저장한다 */
export interface KnownFace {
  face: string;
  people: readonly string[];
}

/** 얼굴을 쓰는 데 드는 것 */
export interface FaceBook {
  known: readonly KnownFace[];
  same: SameFace;
  /** 서포트 id → 인물. 모르면 null */
  personOf: (supportId: string) => string | null;
}

/**
 * 이번 육성에서 본 얼굴 하나와 본 자리들. 서명은 처음 것 하나만 둔다(하나에 2KB쯤이다). 기기 안에만
 * 저장한다: 서명이 들어 있어 육성 기록, 로그, 백업, AI에 보내는 내용에는 넣지 않는다
 */
export interface RunFace {
  face: string;
  seen: readonly { turn: number; visit: string; stat: StatName; type: SupportType }[];
}

/** 이만큼 다른 턴에서 본 얼굴만 쓴다 */
const SEEN_TURNS = 2;
/** 모아 둘 얼굴의 수. 덱은 여섯이고, 나머지는 자리가 어긋나 따로 모인 것이다. 넘으면 한 번만 본 오래된 것부터 버린다 */
const MAX_FACES = 16;

/** 견주기는 한 번에 0.1ms쯤이라, 거듭 묻는 같은 쌍은 기억한다 */
const MEMO_MAX = 5000;
const memos = new WeakMap<SameFace, Map<string, Map<string, boolean | null>>>();
function compare(same: SameFace, a: string, b: string): boolean | null {
  let memo = memos.get(same);
  if (!memo) memos.set(same, (memo = new Map()));
  let row = memo.get(a);
  if (!row) {
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(a, (row = new Map()));
  }
  let is = row.get(b);
  if (is === undefined) row.set(b, (is = same(a, b)));
  return is;
}

/** 목록에서 같은 얼굴. 모두 다르면 'new', 다르다고 할 수 없는 것이 있으면 null */
function findFace<T extends { face: string }>(
  list: readonly T[],
  face: string,
  same: SameFace,
): T | 'new' | null {
  const is = list.map((x) => compare(same, x.face, face));
  const at = is.indexOf(true);
  return at >= 0 ? list[at]! : is.includes(null) ? null : 'new';
}

/**
 * 자기 자신과도 견줄 수 없는 것(옛 판이거나 깨진 서명)은 뺀다. 남겨 두면 어느 얼굴과 견줘도 모름이라, 새 얼굴을 영영 익히지 못한다
 */
const usable = <T extends { face: string }>(list: readonly T[], same: SameFace) =>
  list.filter((x) => compare(same, x.face, x.face));

/**
 * 훈련 메뉴에서 읽은 얼굴을 모은다. 새로 읽은 얼굴만 모은 얼굴들과 한 번씩 견준다. 서명은 같은 사건이 다시 올 때 늦게 붙기도 한다
 * @returns 바뀐 것이 없으면 받은 것 그대로
 */
export function withRunFaces(
  list: readonly RunFace[],
  turn: number,
  read: MenuFaceRead,
  same: SameFace,
): readonly RunFace[] {
  const { selected: stat } = read;
  const now = (read.partners ?? []).flatMap(({ face, type }) =>
    face && type && type !== 'none' && compare(same, face, face) ? [{ face, type }] : [],
  );
  if (turn <= 0 || !now.length) return list;
  const visit = read.key.split(':')[0]!;
  const here = (s: RunFace['seen'][number]) => s.visit === visit && s.stat === stat;
  // 같은 메뉴에서 같은 훈련을 다시 읽었으면 나중 것이다
  let next = usable(list, same).map((x) => ({ ...x, seen: x.seen.filter((s) => !here(s)) }));
  for (const { face, type } of now) {
    const found = findFace(next, face, same);
    if (!found) continue;
    const at = { turn, visit, stat, type };
    if (found === 'new') next.push({ face, seen: [at] });
    // 한 훈련에 같은 얼굴이 둘일 수는 없다
    else if (!found.seen.some(here)) found.seen.push(at);
  }
  next = next.filter((x) => x.seen.length);
  while (next.length > MAX_FACES) {
    const old = next.findIndex((x) => x.seen.length === 1);
    next.splice(Math.max(0, old), 1);
  }
  const spot = (x: RunFace) => x.seen.find(here)?.type;
  const unchanged =
    next.length === list.length &&
    next.every((x, k) => x.face === list[k]!.face && spot(x) === spot(list[k]!));
  return unchanged ? list : next;
}

interface SeenFace extends RunFace {
  type: SupportType;
}
const turnsOf = ({ seen }: RunFace) => new Set(seen.map((s) => s.turn)).size;
/** 한 메뉴에서 함께 봤음: 틀림없이 다른 인물이다 */
const together = (a: RunFace, b: RunFace) =>
  a.seen.some((s) => b.seen.some((t) => t.visit === s.visit));

/** 거듭 본 얼굴들(많이 본 것부터). 유형이 갈려 읽혔으면 더 많이 읽힌 것이다 */
function seenFaces(faces: readonly RunFace[]): SeenFace[] {
  return faces
    .flatMap((x) => {
      const count = new Map<SupportType, number>();
      for (const { type } of x.seen) count.set(type, (count.get(type) ?? 0) + 1);
      const [best] = [...count].sort((a, b) => b[1] - a[1]);
      return best && turnsOf(x) >= SEEN_TURNS ? [{ ...x, type: best[0] }] : [];
    })
    .sort((a, b) => turnsOf(b) - turnsOf(a));
}

/** 서로 다른 인물인 것이 확실한 얼굴만 남긴다. 앞의 것이 먼저다. 유형이 다르면 다른 인물이다 */
const distinct = (faces: readonly SeenFace[], from: readonly SeenFace[] = []): SeenFace[] =>
  faces.reduce<SeenFace[]>(
    (kept, x) =>
      [...from, ...kept].every((y) => x.type !== y.type || together(x, y)) ? [...kept, x] : kept,
    [],
  );

/** 왼쪽마다 고를 수 있는 오른쪽이 주어질 때, 겹치지 않게 짝지을 수 있는 가장 많은 수 */
export function pairs<T>(options: readonly (readonly T[])[]): number {
  const taken = new Map<T, number>();
  const seat = (k: number, tried: Set<T>): boolean =>
    options[k]!.some((x) => {
      if (tried.has(x)) return false;
      tried.add(x);
      const by = taken.get(x);
      if (by !== undefined && !seat(by, tried)) return false;
      taken.set(x, k);
      return true;
    });
  return options.filter((_, k) => seat(k, new Set())).length;
}

/**
 * 이번 육성에서 본 얼굴 가운데 익힌 것(faces)과 처음 보는 것(unknown), 익힌 것으로 덱에 있는 것이 확실한 인물(sure). 익힌 것끼리 맞지
 * 않으면(얼굴마다 다른 인물을 고를 수 없음) 어느 것이 틀렸는지 몰라 아무것도 쓰지 않는다
 */
export function knownPeople(book: FaceBook, run: readonly RunFace[]) {
  const seen = seenFaces(run).map((x) => ({
    x,
    found: findFace(usable(book.known, book.same), x.face, book.same),
  }));
  // 자리가 어긋나 둘로 모인 얼굴도 익힌 얼굴이 같으면 한 인물이다
  const met = new Map<KnownFace, SeenFace>();
  for (const { x, found } of seen)
    if (found && found !== 'new' && !met.has(found)) met.set(found, x);
  const faces = [...met].map(([{ people }, { type }]) => ({ type, people }));
  const news = seen.filter((s) => s.found === 'new').map((s) => s.x);
  const unknown = distinct(news, [...met.values()]).map((x) => x.type);
  const fits = (without?: string) =>
    pairs(faces.map((f) => f.people.filter((p) => p !== without))) === faces.length;
  if (!fits()) return { faces: [], unknown: [], sure: [] };
  /** 덱에 꼭 있는 인물: 빼면 얼굴마다 다른 인물을 고를 수 없다. 누구의 얼굴인지는 몰라도 된다 */
  const sure = [...new Set(faces.flatMap((f) => f.people))].flatMap((person) => {
    const types = new Set(faces.flatMap((f) => (f.people.includes(person) ? [f.type] : [])));
    return types.size === 1 && !fits(person) ? [{ person, type: [...types][0]! }] : [];
  });
  return { faces, unknown, sure };
}

/** 이 인물의 얼굴은 이미 익힌 것 가운데 하나다: 처음 보는 얼굴은 이 인물일 수 없다. 둘 가운데 누구인지 몰라도 된다 */
export function hasFace(book: FaceBook, person: string): boolean {
  // 이 인물과 이어진 얼굴만 본다: 먼 곳에서 잘못 익힌 것이 모두를 못 쓰게 하지 않는다
  const all = usable(book.known, book.same);
  const near = new Set(all.filter((x) => x.people.includes(person)));
  for (let size = -1; size !== near.size;) {
    size = near.size;
    const people = new Set([...near].flatMap((x) => x.people));
    for (const x of all) if (x.people.some((p) => people.has(p))) near.add(x);
  }
  const fits = (without?: string) =>
    pairs([...near].map((x) => x.people.filter((p) => p !== without))) === near.size;
  return near.size > 0 && fits() && !fits(person);
}

/**
 * 덱을 아는 육성에서 본 얼굴을 익힌다. **시작 화면에서 읽은 덱일 때만** 부른다: 짐작한 덱으로 익힌 것은 되돌리기 어렵다. 같은 육성에서 여러 번
 * 불러도 된다. 덱에 모르는 칸이 있으면 아무것도 익히지 않는다
 * @returns 바뀐 것이 없으면 받은 것 그대로
 */
export function learnFaces(
  book: FaceBook,
  run: readonly RunFace[],
  supports: readonly (string | null)[],
  typeOf: (supportId: string) => SupportType | null,
): readonly KnownFace[] {
  const cards = supports.map((id) => ({
    type: id ? typeOf(id) : null,
    person: id ? book.personOf(id) : null,
  }));
  if (!cards.length || cards.some((c) => !c.type || !c.person)) return book.known;
  const good = usable(book.known, book.same);
  let known = good.length < book.known.length ? good : book.known;
  const seen = distinct(seenFaces(run));
  for (const type of new Set(seen.map((f) => f.type))) {
    const people = cards.flatMap((c) => (c.type === type ? c.person! : []));
    const all = seen
      .filter((f) => f.type === type)
      .flatMap(({ face }) => {
        const found = findFace(known, face, book.same);
        if (!found) return [];
        const old = found === 'new' ? undefined : found;
        return [{ face, old, people: people.filter((p) => old?.people.includes(p) ?? true) }];
      });
    // 그 유형의 카드보다 얼굴이 많으면 어느 것을 잘못 읽었는지 모른다
    if (all.length > people.length) continue;
    // 앞에서 익힌 것과 겹치는 인물이 없으면 어느 한쪽이 틀렸다: 버리고 다음에 다시 익힌다
    const clash = all.filter((f) => !f.people.length);
    if (clash.length) known = known.filter((x) => !clash.some((f) => f.old === x));
    const faces = all.filter((f) => f.people.length);
    if (pairs(faces.map((f) => f.people)) < faces.length) continue;
    for (const [k, { face, old, people: maybe }] of faces.entries()) {
      // 나머지 얼굴이 모두 자리를 찾을 수 있는 인물만 남긴다
      const left = maybe.filter(
        (p) => pairs(faces.map((f, j) => (j === k ? [p] : f.people))) === faces.length,
      );
      if (!old) known = [...known, { face, people: left }];
      else if (left.length < old.people.length)
        known = known.map((x) => (x === old ? { ...x, people: left } : x));
    }
  }
  return known;
}
