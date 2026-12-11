/**
 * 기본 상성(PLN-05). 상성 데이터(affinity.json)의 관계 그룹으로 2인·3인 상성을 계산한다.
 * - 2인 = 두 캐릭터가 함께 속한 그룹 point 합, 3인 = 세 명이 모두 속한 그룹 point 합
 * - 같은 캐릭터끼리는 0, 데이터가 없는 캐릭터가 끼면 null
 * - 7항 기본 상성 = 주자-부모1 + 주자-부모2 + 부모1-부모2 + (주자,부모1,조부모1-1) + … (GⅠ 보정 제외)
 */
import type { AffinityFile } from '@uma/schema/data';

export interface AffinityIndex {
  /** 상성 데이터가 있는 캐릭터인지 */
  known(characterId: string): boolean;
  /** 2인 상성(null = 데이터 없음) */
  pair(a: string, b: string): number | null;
  /** 3인 상성(null = 데이터 없음) */
  triple(a: string, b: string, c: string): number | null;
  /** 2명 또는 3명 */
  score(ids: readonly string[]): number | null;
}

/** 상성 인덱스를 만든다. 쌍은 미리 계산하고 3인은 처음 물을 때 계산해 기억한다 */
export function buildAffinityIndex(file: Pick<AffinityFile, 'items'>): AffinityIndex {
  const ids = new Map<string, number>();
  const groupsOf: number[][] = [];
  const members: Set<number>[] = [];
  const points: number[] = [];
  const idOf = (c: string) => {
    let n = ids.get(c);
    if (n === undefined) {
      n = ids.size;
      ids.set(c, n);
      groupsOf.push([]);
      members.push(new Set());
    }
    return n;
  };
  file.items.forEach((g, gi) => {
    points.push(g.point);
    for (const m of g.members) {
      const n = idOf(m);
      groupsOf[n]!.push(gi);
      members[n]!.add(gi);
    }
  });
  const N = ids.size;
  const pairs = new Int32Array(N * N);
  file.items.forEach((g) => {
    const list = [...new Set(g.members.map((m) => ids.get(m)!))];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        pairs[list[i]! * N + list[j]!]! += g.point;
        pairs[list[j]! * N + list[i]!]! += g.point;
      }
  });
  const triples = new Map<number, number>();
  const pairN = (a: number, b: number) => (a === b ? 0 : pairs[a * N + b]!);
  const tripleN = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return 0;
    const [x, y, z] = [a, b, c].sort((p, q) => p - q) as [number, number, number];
    const key = (x * N + y) * N + z;
    let v = triples.get(key);
    if (v === undefined) {
      v = 0;
      const gy = members[y]!;
      const gz = members[z]!;
      for (const g of groupsOf[x]!) if (gy.has(g) && gz.has(g)) v += points[g]!;
      triples.set(key, v);
    }
    return v;
  };
  const index: AffinityIndex = {
    known: (c) => ids.has(c),
    pair(a, b) {
      const x = ids.get(a);
      const y = ids.get(b);
      return x === undefined || y === undefined ? null : pairN(x, y);
    },
    triple(a, b, c) {
      const x = ids.get(a);
      const y = ids.get(b);
      const z = ids.get(c);
      return x === undefined || y === undefined || z === undefined ? null : tripleN(x, y, z);
    },
    score(list) {
      if (list.length === 2) return index.pair(list[0]!, list[1]!);
      if (list.length === 3) return index.triple(list[0]!, list[1]!, list[2]!);
      throw new Error('affinity: 2명 또는 3명');
    },
  };
  return index;
}

/** 7항(루트 기준 상대 위치 0~6) */
export const AFFINITY_TERMS: readonly (readonly number[])[] = [
  [0, 1],
  [0, 2],
  [1, 2],
  [0, 1, 3],
  [0, 1, 4],
  [0, 2, 5],
  [0, 2, 6],
];

/** 루트 r 기준 7칸 트리 인덱스 [r, 부모 2, 조부모 4] */
export function termIndices(root: number): number[] {
  const a = root * 2 + 1;
  const b = a + 1;
  return [root, a, b, a * 2 + 1, a * 2 + 2, b * 2 + 1, b * 2 + 2];
}

export interface AffinityTerm {
  /** 트리 인덱스 */
  slots: readonly number[];
  /** 빈칸이나 데이터 없는 캐릭터가 있으면 null(합산 0) */
  points: number | null;
}
export interface AffinityBreakdown {
  /** 확정 항의 합 */
  base: number;
  /** 7항이 모두 확정 */
  complete: boolean;
  knownTerms: number;
  terms: AffinityTerm[];
}

/**
 * 루트 기준 7항 기본 상성. charAt(트리 인덱스) → 캐릭터 id(빈칸 null).
 * root를 바꾸면 중간 육성(예: #1 육성)의 상성이다.
 */
export function treeAffinity(
  charAt: (index: number) => string | null | undefined,
  index: AffinityIndex,
  root = 0,
): AffinityBreakdown {
  const idx = termIndices(root);
  const terms = AFFINITY_TERMS.map((t) => {
    const slots = t.map((k) => idx[k]!);
    const chars = slots.map(charAt);
    const points = chars.every((c): c is string => !!c) ? index.score(chars) : null;
    return { slots, points };
  });
  const known = terms.filter((t) => t.points !== null);
  return {
    base: known.reduce((n, t) => n + t.points!, 0),
    complete: known.length === terms.length,
    knownTerms: known.length,
    terms,
  };
}

/** 7칸 캐릭터 배열(주자, 부모 2, 조부모 4)의 기본 상성 */
export const baseAffinity = (chars: readonly (string | null)[], index: AffinityIndex) =>
  treeAffinity((i) => chars[i] ?? null, index);
