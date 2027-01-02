/**
 * 읽은 인자 줄 → 사람마다 나눈 것(TRN-06 결과 등록). 계승 화면은 본인 아래에 부모와 조부모의 인자를 잇달아 보여 주고,
 * 화살표로 다른 우마무스메로 넘어갈 수도 있다. 본인 것만 추려 다른 사람의 인자가 섞이지 않게 한다
 */
import type { FactorRead, TrainingEntry } from './session-types.ts';

export type ResultFactor = FactorRead & { key: string };

export interface ResultFactors {
  /** 화면에서 맨 위(본인 자리)에 나온 사람마다의 인자. 본 순서대로 */
  people: ResultFactor[][];
  /** 누구의 것인지 몰라 뺀 줄 수(이름을 읽은 것만) */
  dropped: number;
}

/** 이 뒤에 읽은 인자만 육성 결과일 수 있다(육성 중에도 부모의 계승 화면을 볼 수 있다) */
const TRAINING_KINDS: ReadonlySet<TrainingEntry['kind']> = new Set([
  'hud',
  'event',
  'hint',
  'skill-seen',
  'deck-seen',
  'menu',
]);

/** 한 사람의 목록은 청·적·녹 하나씩으로 시작한다 */
const HEADS = ['blue', 'red', 'green'] as const;
type Block = { rows: ResultFactor[]; first: boolean };

interface Group {
  rows: ResultFactor[];
  own: boolean;
  /** 인자획득 화면에서 읽어 본인인 것이 분명하다. 다른 화면의 읽은 순서로 뒤집지 않는다 */
  sure: boolean;
  /** 맨 윗줄부터의 줄 번호를 아는 줄(인자획득 화면) */
  places: Map<number, ResultFactor>;
  /** 이 사람 아래에 나온 사람들 */
  below: Set<Group>;
}

const isHead = (f: ResultFactor) => !!f.color && f.color !== 'white';
const headOf = (rows: readonly ResultFactor[], color: string) =>
  rows.find((f) => f.color === color && f.name && !f.conflict);
const sameRow = (a: ResultFactor, b: ResultFactor) =>
  a.name === b.name && (a.stars === b.stars || a.stars == null || b.stars == null);
/** 또렷이 읽은 흰 인자 */
const clearWhites = (rows: readonly ResultFactor[]) =>
  rows.filter((f) => f.name && !f.conflict && !isHead(f));
const sharedWith = (rows: readonly ResultFactor[], other: readonly ResultFactor[]) =>
  rows.filter((f) => other.some((x) => sameRow(x, f))).length;

/** key의 끝 번호를 뗀 것 = 끊기지 않고 따라간 스크롤 한 번 */
const segmentOf = (key: string) => key.slice(0, key.lastIndexOf(':'));
/** 같은 스크롤에서 읽은 두 칸이 같은 줄에 나란히 있다. 높이를 모르면 아니라고 본다 */
const beside = (a: ResultFactor, b: ResultFactor) =>
  a.line != null && b.line != null && Math.abs(a.line - b.line) < 0.5;

function blocksOf(list: readonly ResultFactor[]): Block[] {
  const out: Block[] = [];
  let segment: string | null = null;
  for (const f of list) {
    const last = out.at(-1);
    const seg = segmentOf(f.key);
    const first = seg !== segment;
    segment = seg;
    if (!last || first) out.push({ rows: [f], first });
    // 인자획득 화면에는 본인뿐이라 나누지 않는다
    else if (f.own || !isHead(f)) last.rows.push(f);
    else if (f.color === 'blue') {
      // 청인자는 늘 새 사람의 첫 줄이다. 첫 줄의 두 칸은 높이가 1px만 달라도 적인자가 먼저 읽히므로, 같은 줄의 적인자가 앞에
      // 있으면 거기부터 이 사람이다(D504)
      const i = last.rows.findLastIndex((x) => x.color === 'red' && beside(x, f));
      if (i === 0) last.rows.push(f);
      else out.push({ rows: [...(i > 0 ? last.rows.splice(i) : []), f], first: false });
    }
    // 적·녹은 이미 있는 색이 또 나왔을 때만 새 사람이다
    else if (last.rows.some((x) => x.color === f.color)) out.push({ rows: [f], first: false });
    else last.rows.push(f);
  }
  return out;
}

const headsDiffer = (a: readonly ResultFactor[], b: readonly ResultFactor[]) =>
  HEADS.some((c) => {
    const x = headOf(a, c);
    const y = headOf(b, c);
    return x && y && !sameRow(x, y);
  });

/** 둘 다 흰 인자를 읽었는데 적게 읽은 쪽의 절반도 겹치지 않는다: 청·적·녹이 같아도 재획득한 다른 회차다(D504) */
function whitesDiffer(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  const [few, many] = [clearWhites(a), clearWhites(b)].sort((x, y) => x.length - y.length);
  return sharedWith(few!, many!) * 2 < few!.length;
}

/** 같은 사람을 다시 본 것인가. 청·적·녹이 하나라도 다르면 아니고, 겹치는 줄이 절반이 안 되면 모른다(아니라고 본다) */
function samePerson(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  if (headsDiffer(a, b)) return false;
  if (HEADS.every((c) => headOf(a, c) && headOf(b, c))) return !whitesDiffer(a, b);
  const named = b.filter((f) => f.name);
  const shared = sharedWith(named, a);
  return shared > 0 && shared * 2 >= named.length;
}

/** 인자획득 화면의 줄 번호(맨 윗줄 = 0). 청·적·녹이 차례로 맨 위 세 줄이라 하나라도 읽었으면 안다 */
function placesOf(rows: readonly ResultFactor[]): Map<number, ResultFactor> {
  const out = new Map<number, ResultFactor>();
  const tops = HEADS.flatMap((c, i) => {
    const line = rows.find((f) => f.color === c)?.line;
    return line == null ? [] : [line - i];
  });
  if (!tops.length) return out;
  const top = tops[0]!;
  for (const f of rows) {
    const at = (f.line ?? NaN) - top;
    // 반 줄 가까이 어긋나면 어느 줄인지 모른다
    if (f.name && !f.conflict && Math.abs(at - Math.round(at)) < 0.3) out.set(Math.round(at), f);
  }
  return out;
}

/**
 * 인자획득 화면에서 이어 읽은 줄들이 그 회차의 것일 수 있는가. 다르다는 근거가 없으면 그 회차로 본다: 스크롤이 끊겨 겹치는 줄이
 * 없는 흰 인자도 본인의 것이다. 재획득하면 흰 인자가 늘거나 줄어 줄이 밀리므로, 줄 번호를 알면 같은 줄이 하나라도 다를 때 다른
 * 회차로 본다
 */
function sameRun(run: Group, rows: readonly ResultFactor[]): boolean {
  if (headsDiffer(run.rows, rows)) return false;
  const pairs = [...placesOf(rows)].flatMap(([i, f]) => {
    const was = run.places.get(i);
    return was && !isHead(was) && !isHead(f) ? [[was, f] as const] : [];
  });
  if (pairs.length) return pairs.every(([x, y]) => sameRow(x, y));
  if (rows.some(isHead)) return !whitesDiffer(run.rows, rows);
  // 이름이 같은 줄의 별이 더 많이 다르면 다른 회차다
  const again = clearWhites(rows).filter((f) =>
    clearWhites(run.rows).some((x) => x.name === f.name),
  );
  return sharedWith(again, run.rows) * 2 >= again.length;
}

/** 같은 이름은 한 줄로. 또렷이 읽은 쪽을 남긴다 */
function merge(into: ResultFactor[], rows: readonly ResultFactor[]): void {
  for (const f of rows) {
    const i = f.name ? into.findIndex((x) => x.name === f.name) : -1;
    if (i < 0) into.push(f);
    else if ((into[i]!.conflict && !f.conflict) || into[i]!.stars == null) into[i] = f;
  }
}

/** `person`이 `top`의 부모·조부모로 아래에 나왔는지(D423) */
function isBelow(person: Group, top: Group): boolean {
  // 집합은 도는 동안 더한 것도 이어서 돌고, 이미 본 사람은 다시 넣지 않는다
  const seen = new Set(top.below);
  for (const g of seen) for (const x of g.below) seen.add(x);
  return seen.has(person);
}

/** 본인이 분명한 사람보다 위에 나온 사람들은 그 사람의 부모와 조부모다 */
function putBelow(self: Group, others: readonly Group[]): void {
  for (const g of others)
    if (!g.sure) {
      self.below.add(g);
      g.own = false;
    }
}

export function resultFactors(
  factors: readonly ResultFactor[],
  log: readonly TrainingEntry[],
): ResultFactors {
  const seq = new Map(log.map((e) => [e.key, e.seq]));
  const from = log.reduce((n, e) => (TRAINING_KINDS.has(e.kind) ? Math.max(n, e.seq) : n), 0);
  const read = factors
    .filter((f) => (seq.get(f.key) ?? 0) > from)
    .sort((a, b) => seq.get(a.key)! - seq.get(b.key)!);
  const groups: Group[] = [];
  let dropped = 0;
  /** 같은 스크롤에서 위에 나온 사람들. 마지막이 바로 위다 */
  let above: Group[] = [];
  /** 인자획득 화면에서 지금 읽는 회차 */
  let run: Group | null = null;
  const open = (own: boolean, sure: boolean) => {
    const g: Group = { rows: [], own, sure, places: new Map(), below: new Set() };
    groups.push(g);
    return g;
  };
  for (const b of blocksOf(read)) {
    if (b.first) above = [];
    if (b.rows[0]!.own) {
      // 청·적·녹 없이 이어진 줄은 지금 회차의 것이다. 다시 나왔으면 앞 회차로 돌아간 것일 수도 있다
      const earlier = b.rows.some(isHead) ? groups.filter((g) => g.sure).reverse() : [];
      run =
        [...(run ? [run] : []), ...earlier].find((g) => sameRun(g, b.rows)) ??
        // 계승 상세에서 먼저 본 본인
        groups.find((g) => !g.sure && samePerson(g.rows, b.rows)) ??
        open(true, true);
      if (!run.sure) {
        run.sure = run.own = true;
        putBelow(
          run,
          groups.filter((g) => isBelow(run!, g)),
        );
      }
      merge(run.rows, b.rows);
      for (const [i, f] of placesOf(b.rows)) run.places.set(i, f);
      continue;
    }
    const seen = groups.filter((x) => samePerson(x.rows, b.rows));
    const g =
      // 청·적·녹이 같은 회차가 여럿이면 흰 인자가 가장 많이 겹치는 쪽, 같으면 나중 것
      seen
        .filter((x) => x.sure)
        .reverse()
        .sort((x, y) => sharedWith(b.rows, y.rows) - sharedWith(b.rows, x.rows))[0] ??
      seen[0] ??
      (b.rows.some(isHead) ? open(b.first, false) : null);
    if (!g) {
      dropped += b.rows.filter((f) => f.name).length;
      continue;
    }
    merge(g.rows, b.rows);
    const upper = above.at(-1);
    // 본인이 분명하면 거꾸로 올려 읽은 것이다: 앞에 나온 사람들이 부모와 조부모다
    if (g.sure) putBelow(g, above);
    else if (upper && g !== upper && !isBelow(upper, g)) {
      // 다른 사람 아래에 나왔으면 그 사람의 부모다. 읽은 순서라 거꾸로 올려 본 것일 수 있어, 이미 위에 있던 사람은 그대로 둔다
      upper.below.add(g);
      g.own = false;
    }
    above.push(g);
  }
  // 청·적·녹을 하나도 못 본 회차는 누구의 것인지 사용자가 알아볼 수 없다
  const blind = groups.filter((g) => g.sure && !g.rows.some(isHead));
  dropped += blind.reduce((n, g) => n + g.rows.filter((f) => f.name).length, 0);
  const people = groups
    .filter((g) => g.own && !blind.includes(g))
    .map((g) => g.rows.filter((f) => f.name))
    .filter((rows) => rows.length > 0);
  return { people, dropped: people.length ? dropped : 0 };
}
