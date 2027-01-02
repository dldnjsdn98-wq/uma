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
/** 누구인지 알아볼 청·적·녹을 하나라도 읽었다 */
const hasHead = (rows: readonly ResultFactor[]) => rows.some((f) => isHead(f) && f.name);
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
/** 한 줄 안의 차례: 청·적·녹 먼저 */
const rankOf = (f: ResultFactor) => {
  const i = HEADS.findIndex((c) => c === f.color);
  return i < 0 ? HEADS.length : i;
};

/**
 * 같은 스크롤에서 읽은 줄들을 화면의 차례로 늘어놓는다. 읽은 순서는 그와 다를 수 있다: 첫 줄의 두 칸은 높이가 1px만 달라도
 * 적인자가 먼저 읽히고, 가렸던 줄은 늦게, 올려 보면 거꾸로 읽힌다(D504). 높이가 없는 예전 기록은 읽은 순서 그대로 둔다
 */
function inOrder(list: readonly ResultFactor[]): ResultFactor[] {
  const segments = new Map<string, ResultFactor[]>();
  for (const f of list) {
    const seg = `${segmentOf(f.key)}|${f.line == null}`;
    segments.set(seg, [...(segments.get(seg) ?? []), f]);
  }
  return [...segments.values()].flatMap((read) => {
    if (read.some((f) => f.line == null)) return read;
    const lines: ResultFactor[][] = [];
    for (const f of [...read].sort((a, b) => a.line! - b.line!)) {
      const line = lines.at(-1);
      if (line && f.line! - line[0]!.line! < 0.5) line.push(f);
      else lines.push([f]);
    }
    return lines.flatMap((line) =>
      line.sort((a, b) => rankOf(a) - rankOf(b) || read.indexOf(a) - read.indexOf(b)),
    );
  });
}

/** 계승 상세의 적인자는 그 사람의 첫 줄, 녹인자는 둘째 줄이다. top보다 그만큼 넘게 아래면 다른 사람의 것이다 */
const tooLow = (top: ResultFactor, f: ResultFactor) =>
  top.line != null && f.line != null && f.line - top.line >= (f.color === 'red' ? 0.5 : 1.5);

function blocksOf(list: readonly ResultFactor[]): Block[] {
  const out: Block[] = [];
  let segment: string | null = null;
  for (const f of inOrder(list)) {
    const last = out.at(-1);
    const seg = segmentOf(f.key);
    const first = seg !== segment;
    segment = seg;
    // 청인자는 늘 새 사람의 첫 줄이다. 적·녹은 이미 있는 색이 또 나왔거나 제 자리보다 아래에 있을 때만. 인자획득 화면에는
    // 본인뿐이라 나누지 않는다
    const next =
      !f.own &&
      isHead(f) &&
      !!last &&
      (f.color === 'blue' ||
        last.rows.some((x) => x.color === f.color) ||
        tooLow(last.rows[0]!, f));
    if (!last || first || next) out.push({ rows: [f], first });
    else last.rows.push(f);
  }
  return out;
}

/** 둘 다 또렷이 읽은 청·적·녹 */
const sharedHeads = (a: readonly ResultFactor[], b: readonly ResultFactor[]) =>
  HEADS.filter((c) => headOf(a, c) && headOf(b, c));
const headsDiffer = (a: readonly ResultFactor[], b: readonly ResultFactor[]) =>
  HEADS.some((c) => {
    const x = headOf(a, c);
    const y = headOf(b, c);
    return x && y && !sameRow(x, y);
  });

/**
 * 둘 다 흰 인자를 읽었는데 적게 읽은 쪽의 절반도 겹치지 않는다: 청·적·녹이 같아도 재획득한 다른 회차이거나, 청·적만 같은
 * 부모다(D504)
 */
function whitesDiffer(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  const [few, many] = [clearWhites(a), clearWhites(b)].sort((x, y) => x.length - y.length);
  return sharedWith(few!, many!) * 2 < few!.length;
}

/** 이름이 같은 흰 인자의 별이 다르다 */
const starsDiffer = (a: readonly ResultFactor[], b: readonly ResultFactor[]) =>
  clearWhites(a).some((x) => clearWhites(b).some((y) => x.name === y.name && !sameRow(x, y)));

/** 청·적·녹을 함께 읽은 두 사람이 같은가. 어느 쪽이든 몇 줄만 읽었을 수 있어 적게 읽은 쪽으로 견준다 */
function sameSelf(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  const heads = sharedHeads(a, b);
  if (!heads.length || headsDiffer(a, b) || starsDiffer(a, b) || whitesDiffer(a, b)) return false;
  if (heads.length === HEADS.length) return true;
  const [few, many] = [a, b]
    .map((rows) => rows.filter((f) => f.name))
    .sort((x, y) => x.length - y.length);
  const shared = sharedWith(few!, many!);
  // 청인자 하나쯤은 부모와도 같을 수 있다
  return shared >= 2 && shared * 2 >= few!.length;
}

/**
 * 같은 사람을 다시 본 것인가. 청·적·녹이나 흰 인자의 별이 하나라도 다르면 아니고, 겹치는 줄이 절반이 안 되면 모른다(아니라고
 * 본다)
 */
function samePerson(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  if (sameSelf(a, b)) return true;
  if (headsDiffer(a, b) || starsDiffer(a, b) || whitesDiffer(a, b)) return false;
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
 * 줄 번호를 아는 흰 인자끼리 견준 것. 재획득하면 흰 인자가 늘거나 줄어 줄이 밀리므로, 같은 줄이 하나라도 다르거나 같은 인자가
 * 다른 줄에 있으면 다른 회차다. 견줄 줄이 없으면 null
 */
function samePlaces(
  a: ReadonlyMap<number, ResultFactor>,
  b: ReadonlyMap<number, ResultFactor>,
): boolean | null {
  const whites = [...a].filter(([, f]) => !isHead(f));
  let same: boolean | null = null;
  for (const [i, f] of b) {
    if (isHead(f)) continue;
    for (const [j, x] of whites) {
      if (i === j ? !sameRow(x, f) : x.name === f.name) return false;
      if (i === j) same = true;
    }
  }
  return same;
}

/** 두 회차가 어긋나는 데가 없다 */
const runsAgree = (a: Group, b: Group) =>
  !headsDiffer(a.rows, b.rows) &&
  !starsDiffer(a.rows, b.rows) &&
  samePlaces(a.places, b.places) !== false;

/**
 * 인자획득 화면에서 이어 읽은 줄들이 그 회차의 것일 수 있는가. 청·적·녹 없이 이어진 줄은 다르다는 근거가 없으면 그 회차로
 * 본다: 스크롤이 끊겨 겹치는 줄이 없는 흰 인자도 본인의 것이다
 */
function sameRun(run: Group, rows: readonly ResultFactor[]): boolean {
  if (headsDiffer(run.rows, rows) || starsDiffer(run.rows, rows)) return false;
  if (!rows.some(isHead)) return true;
  return samePlaces(run.places, placesOf(rows)) ?? !whitesDiffer(run.rows, rows);
}

/** 같은 이름은 한 줄로. 또렷이 읽은 쪽을 남긴다 */
function merge(into: ResultFactor[], rows: readonly ResultFactor[]): void {
  for (const f of rows) {
    const i = f.name ? into.findIndex((x) => x.name === f.name) : -1;
    if (i < 0) into.push(f);
    else if ((into[i]!.conflict && !f.conflict) || into[i]!.stars == null) into[i] = f;
  }
}

/** 줄 번호도 또렷이 읽은 쪽을 남긴다: 별을 못 읽은 줄이 확정된 별을 지우지 않는다 */
function addPlaces(into: Group, places: ReadonlyMap<number, ResultFactor>): void {
  for (const [i, f] of places) if (into.places.get(i)?.stars == null) into.places.set(i, f);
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

/** 따로 두었던 `g`가 `self`와 같은 사람이었다. 먼저 본 쪽의 자리와 순서를 따른다 */
function absorb(groups: Group[], self: Group, g: Group): void {
  // g의 위에 나온 사람들
  putBelow(
    self,
    groups.filter((x) => x !== self && isBelow(g, x)),
  );
  for (const x of g.below) if (x !== self) self.below.add(x);
  for (const x of groups) if (x.below.delete(g) && x !== self) x.below.add(self);
  const [i, j] = [groups.indexOf(self), groups.indexOf(g)];
  const rows: ResultFactor[] = [];
  for (const x of i < j ? [self, g] : [g, self]) merge(rows, x.rows);
  self.rows = rows;
  addPlaces(self, g.places);
  groups[Math.min(i, j)] = self;
  groups.splice(Math.max(i, j), 1);
}

/** 이름을 읽은 줄 가운데 그 사람과 겹치는 수 */
const overlap = (rows: readonly ResultFactor[], g: Group) =>
  sharedWith(
    rows.filter((f) => f.name),
    g.rows,
  );

/** 본인보다 그 부모·조부모로 이미 본 사람과 더 많이 겹친다 */
const closerBelow = (self: Group, groups: readonly Group[], rows: readonly ResultFactor[]) =>
  self.sure &&
  groups.some(
    (g) =>
      !g.sure &&
      isBelow(g, self) &&
      !headsDiffer(g.rows, rows) &&
      !starsDiffer(g.rows, rows) &&
      overlap(rows, g) > overlap(rows, self),
  );

/**
 * 계승 상세에서 따로 본 본인. 이미 이 사람의 부모·조부모로 나왔거나 그들과 더 많이 겹치는 사람은 아니다. 여럿이면
 * 가장 많이 겹치는 사람이고, 같은 수면 (청·적이 같은 부모와 아직 가를 수 없으면) 더 읽을 때까지 없는 것으로 둔다
 */
function selfOf(run: Group, groups: readonly Group[]): Group | null {
  const [best, second] = groups
    .filter(
      (g) =>
        !g.sure &&
        !isBelow(g, run) &&
        sameSelf(run.rows, g.rows) &&
        !closerBelow(run, groups, g.rows),
    )
    .map((g) => ({ g, shared: overlap(run.rows, g) }))
    .sort((a, b) => b.shared - a.shared);
  return best && best.shared !== second?.shared ? best.g : null;
}

/**
 * 계승 상세에서 읽은 줄들이 이미 본 사람의 것인가. 인자획득으로 안 본인에게는 청·적·녹 하나라도 같은 것을 함께 읽었을 때만
 * 붙인다: 흰 인자 몇 개는 부모와도 같다. 청·적·녹 없이 이어진 줄은 청·적·녹을 아는 회차에만 붙인다
 */
function seenAs(g: Group, rows: readonly ResultFactor[]): boolean {
  if (!g.sure) return samePerson(g.rows, rows);
  if (rows.some(isHead) ? !sharedHeads(g.rows, rows).length : !hasHead(g.rows)) return false;
  return samePerson(g.rows, rows);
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
      const fits: Group[] = [...new Set([...(run ? [run] : []), ...earlier])].filter((g) =>
        sameRun(g, b.rows),
      );
      const now: Group = fits[0] ?? open(true, true);
      run = now;
      merge(now.rows, b.rows);
      addPlaces(now, placesOf(b.rows));
      // 겹치는 줄이 없어 나눠 둔 회차들이 이번에 함께 읽은 줄로 이어졌다
      for (const g of fits.slice(1))
        if (sharedWith(clearWhites(b.rows), clearWhites(g.rows)) && runsAgree(now, g))
          absorb(groups, now, g);
      const self = selfOf(now, groups);
      if (self) absorb(groups, now, self);
      continue;
    }
    // 한 스크롤에 같은 사람이 두 번 나오지 않는다. 가장 많이 겹치는 사람이고, 같은 수면 인자획득으로 안 본인(나중 회차)이 먼저다
    const seen = groups.filter(
      (x) => !above.includes(x) && seenAs(x, b.rows) && !closerBelow(x, groups, b.rows),
    );
    const most = Math.max(...seen.map((x) => overlap(b.rows, x)));
    const best = seen.filter((x) => overlap(b.rows, x) === most);
    const g =
      best.findLast((x) => x.sure) ??
      best[0] ??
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
  const blind = groups.filter((g) => g.sure && !hasHead(g.rows));
  dropped += blind.reduce((n, g) => n + g.rows.filter((f) => f.name).length, 0);
  const people = groups
    .filter((g) => g.own && !blind.includes(g))
    .map((g) => g.rows.filter((f) => f.name))
    .filter((rows) => rows.length > 0);
  return { people, dropped: people.length ? dropped : 0 };
}
