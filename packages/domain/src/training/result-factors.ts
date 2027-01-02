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
type Block = { rows: ResultFactor[]; first: boolean; headed: boolean };

interface Group {
  rows: ResultFactor[];
  own: boolean;
  /** 이 사람 아래에 나온 사람들 */
  below: Set<Group>;
}

const isHead = (f: ResultFactor) => !!f.color && f.color !== 'white';
const headOf = (rows: readonly ResultFactor[], color: string) =>
  rows.find((f) => f.color === color && f.name && !f.conflict);
const sameRow = (a: ResultFactor, b: ResultFactor) =>
  a.name === b.name && (a.stars === b.stars || a.stars == null || b.stars == null);

/** key의 끝 번호를 뗀 것 = 끊기지 않고 따라간 스크롤 한 번 */
const segmentOf = (key: string) => key.slice(0, key.lastIndexOf(':'));

function blocksOf(list: readonly ResultFactor[]): Block[] {
  const out: Block[] = [];
  let segment: string | null = null;
  for (const f of list) {
    const last = out.at(-1);
    const seg = segmentOf(f.key);
    const first = seg !== segment;
    segment = seg;
    // 청인자는 늘 새 사람의 첫 줄이다. 적·녹은 이미 있는 색이 또 나왔을 때만. 첫 줄의 두 칸은 높이가 1px만 달라도 적인자가
    // 먼저 읽히므로, 바로 앞에 적인자 하나뿐이면 같은 사람이다(D504). 인자획득 화면에는 본인뿐이라 나누지 않는다
    const beside = last?.rows.length === 1 && last.rows[0]!.color === 'red';
    const next =
      !f.own &&
      isHead(f) &&
      !!last?.rows.length &&
      (f.color === 'blue' ? !beside : last.rows.some((x) => x.color === f.color));
    if (!last || first || next) out.push({ rows: [f], first, headed: isHead(f) });
    else {
      last.rows.push(f);
      last.headed ||= isHead(f);
    }
  }
  return out;
}

/** 같은 사람을 다시 본 것인가. 청·적·녹이 하나라도 다르면 아니고, 겹치는 줄이 절반이 안 되면 모른다(아니라고 본다) */
function samePerson(a: readonly ResultFactor[], b: readonly ResultFactor[]): boolean {
  for (const c of HEADS) {
    const x = headOf(a, c);
    const y = headOf(b, c);
    if (x && y && !sameRow(x, y)) return false;
  }
  if (HEADS.every((c) => headOf(a, c) && headOf(b, c))) return true;
  const named = b.filter((f) => f.name);
  const shared = named.filter((f) => a.some((x) => sameRow(x, f))).length;
  return shared > 0 && shared * 2 >= named.length;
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
  /** 같은 스크롤에서 바로 위에 나온 사람 */
  let above: Group | null = null;
  for (const b of blocksOf(read)) {
    if (b.first) above = null;
    let g = groups.find((x) => samePerson(x.rows, b.rows));
    if (g) merge(g.rows, b.rows);
    else if (b.headed) {
      g = { rows: [], own: b.first, below: new Set() };
      merge(g.rows, b.rows);
      groups.push(g);
    } else dropped += b.rows.filter((f) => f.name).length;
    // 다른 사람 아래에 나왔으면 그 사람의 부모다. 읽은 순서라 거꾸로 올려 본 것일 수 있어, 이미 위에 있던 사람은 그대로 둔다
    if (g && above && g !== above && !isBelow(above, g)) {
      above.below.add(g);
      g.own = false;
    }
    above = g ?? above;
  }
  const people = groups
    .filter((g) => g.own)
    .map((g) => g.rows.filter((f) => f.name))
    .filter((rows) => rows.length > 0);
  return { people, dropped: people.length ? dropped : 0 };
}
