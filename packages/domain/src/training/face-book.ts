/**
 * 훈련 메뉴의 얼굴 익히기(TRN-18, T29 조각 D). 얼굴의 숫자 서명은 인물마다 하나이고 카드 그림과는 견줄 수 없어, 덱을 아는 육성에서 본 얼굴에
 * '이 인물들 가운데 하나'를 적어 둔다. 순수 계산이고, 두 서명이 같은 얼굴인지는 부르는 쪽이 준다(`sameFace`).
 * 같은지 모르는 얼굴은 어느 쪽으로도 쓰지 않는다: 익힌 얼굴도, 처음 보는 얼굴도 아니다
 */
import type { FaceSign, MenuFaces, SupportType } from './menu-faces.ts';
import { STAT_KEYS } from './text.ts';

/** 익힌 얼굴 하나. 인물(캐릭터 id) 가운데 누구인지 모르면 여럿이다 */
export interface KnownFace {
  face: FaceSign;
  people: readonly string[];
}

/** 얼굴을 쓰는 데 드는 것 */
export interface FaceBook {
  known: readonly KnownFace[];
  /** 같은 얼굴이면 true, 다르면 false, 모르면 null */
  same: (a: FaceSign, b: FaceSign) => boolean | null;
  /** 서포트 id → 인물. 모르면 null */
  personOf: (supportId: string) => string | null;
}

/** 이만큼 다른 턴에서 같은 유형으로 본 얼굴만 쓴다 */
const SEEN_TURNS = 2;

/** 목록에서 같은 얼굴. 모두 다르면 'new', 다르다고 할 수 없는 것이 있으면 null */
function findFace<T extends { face: FaceSign }>(
  list: readonly T[],
  face: FaceSign,
  same: FaceBook['same'],
): T | 'new' | null {
  const is = list.map((x) => same(x.face, face));
  const at = is.indexOf(true);
  return at >= 0 ? list[at]! : is.includes(null) ? null : 'new';
}

/** 이번 육성에서 거듭 본 얼굴 하나 */
export interface SeenFace {
  face: FaceSign;
  type: SupportType;
}

/** 거듭 본 서로 다른 얼굴들. 유형이 갈려 읽혔으면 더 많은 턴에서 읽힌 것이다 */
export function seenFaces(menus: readonly MenuFaces[], same: FaceBook['same']): SeenFace[] {
  const groups: { face: FaceSign; turns: Map<SupportType, Set<number>> }[] = [];
  for (const { turn, faces, signs } of menus)
    for (const stat of STAT_KEYS)
      (faces[stat] ?? []).forEach((type, k) => {
        const face = signs?.[stat]?.[k];
        if (!face || !type || type === 'none') return;
        let group = findFace(groups, face, same);
        if (!group) return;
        if (group === 'new') groups.push((group = { face, turns: new Map() }));
        group.turns.set(type, (group.turns.get(type) ?? new Set()).add(turn));
      });
  return groups.flatMap(({ face, turns }) => {
    const [best] = [...turns].sort((a, b) => b[1].size - a[1].size);
    return best && best[1].size >= SEEN_TURNS ? [{ face, type: best[0] }] : [];
  });
}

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
 * 이번 육성에서 본 얼굴 가운데 익힌 것(faces)과 익히지 않은 것(unknown), 익힌 것으로 덱에 있는 것이 확실한 인물(sure). 익힌 것끼리 맞지 않으면(얼굴마다 다른 인물을
 * 고를 수 없음) 어느 것이 틀렸는지 몰라 아무것도 쓰지 않는다
 */
export function knownPeople(book: FaceBook, menus: readonly MenuFaces[]) {
  const seen = seenFaces(menus, book.same).flatMap(({ face, type }) => {
    const found = findFace(book.known, face, book.same);
    return found ? [{ type, people: found === 'new' ? null : found.people }] : [];
  });
  const faces = seen.flatMap(({ type, people }) => (people ? [{ type, people }] : []));
  const unknown = seen.filter((f) => !f.people).map((f) => f.type);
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

/** 이 인물의 얼굴은 이미 익힌 것 가운데 하나다: 익히지 않은 얼굴은 이 인물일 수 없다. 둘 가운데 누구인지 몰라도 된다 */
export function hasFace({ known }: FaceBook, person: string): boolean {
  if (!known.some((x) => x.people.includes(person))) return false;
  const left = (without?: string) =>
    pairs(known.map((x) => x.people.filter((p) => p !== without))) === known.length;
  return left() && !left(person);
}

/**
 * 덱을 아는 육성에서 본 얼굴을 익힌다. **시작 화면에서 읽은 덱일 때만** 부른다: 짐작한 덱으로 익힌 것은 되돌리기 어렵다. 같은 육성에서 여러 번
 * 불러도 된다. 덱에 모르는 칸이 있으면 아무것도 익히지 않는다
 * @returns 바뀐 것이 없으면 받은 것 그대로
 */
export function learnFaces(
  book: FaceBook,
  menus: readonly MenuFaces[],
  supports: readonly (string | null)[],
  typeOf: (supportId: string) => SupportType | null,
): readonly KnownFace[] {
  const cards = supports.map((id) => ({
    type: id ? typeOf(id) : null,
    person: id ? book.personOf(id) : null,
  }));
  if (!cards.length || cards.some((c) => !c.type || !c.person)) return book.known;
  let known = book.known;
  const seen = seenFaces(menus, book.same);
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
