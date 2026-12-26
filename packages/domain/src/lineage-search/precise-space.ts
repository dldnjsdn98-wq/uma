/**
 * 정밀 탐색의 후보 공간: 칸별 후보와 순서, 배치의 점수 상한, 조건을 아직 만족할 수 있는지.
 * 상한은 일부 조건을 무시해 실제보다 크게 잡는다(더 좋은 해를 잘못 버리지 않도록).
 */
import { matchConstraints } from '../lineage/constraints.ts';
import type { TopEntry } from '../lineage/plan.ts';
import { parentsOf } from '../lineage/tree.ts';
import type { Prepared } from './prepare.ts';
import { PARENT_OF, popcount } from './slots.ts';
import type { SearchInput } from './types.ts';

/** 배치 중인 7칸: undefined = 아직, null = 실제 개체 아래라 비움 */
export type PartialNodes = readonly (TopEntry | null | undefined)[];

export interface PreciseSpace {
  /** 그 칸에 두었을 때 채우는 필수 계승기 */
  slotMask: (e: TopEntry, slot: number) => number;
  /** 칸 후보(기여가 큰 순). covered = 앞 칸들이 채운 필수 계승기 */
  candidates: (nodes: PartialNodes, slot: number, covered: number) => readonly TopEntry[];
  /** 두 부모가 정해지면 쓸 수 있는 점수 상한(그 전에는 Infinity) */
  bound: (nodes: PartialNodes) => number;
  /** slot부터 남은 칸을 어떻게 채워도 조건을 못 지키면 false */
  satisfiable: (nodes: PartialNodes, slot: number, covered: number) => boolean;
}

/**
 * 후보가 수백이면 준비에도 시간이 걸린다. 단계 함수로 만들어 부모 후보 하나마다 null을 내고,
 * 그사이 halted가 되면 null을 돌려준다
 */
export function* createPreciseSpace(
  input: SearchInput,
  p: Prepared,
  halted: () => boolean = () => false,
): Generator<null, PreciseSpace | null> {
  const { affinity, exactSlots } = input;
  const objective = input.objective ?? null;
  const affinityWeight = objective?.affinityWeight ?? 1;
  const { pool, groups, fullMask, rental, constraints, owned, runner } = p;
  const parentMask = groups.reduce((m, g, i) => m | (g.parentFixed ? 1 << i : 0), 0);
  const slotMask = (e: TopEntry, i: number) => p.mask(e) & (i <= 2 ? fullMask : ~parentMask);

  /** 칸 가점의 문맥: 주자, 그 칸의 후보, 조부모 칸이면 그 부모(빔과 같게 3인 상성을 볼 수 있도록) */
  const contextOf = (e: TopEntry, parent: TopEntry | undefined, i: number) => {
    const t: (TopEntry | null)[] = [runner];
    if (parent && i >= 3) t[PARENT_OF[i]!] = parent;
    t[i] = e;
    return t;
  };
  const bonus = (e: TopEntry, i: number, parent?: TopEntry) =>
    objective ? objective.slotBonus(e, i, contextOf(e, parent, i)) : 0;
  /** 상한용 가점(실제 평가보다 작지 않게) */
  const optimistic = (e: TopEntry, i: number, parent?: TopEntry) =>
    objective ? (objective.slotBound ?? objective.slotBonus)(e, i, contextOf(e, parent, i)) : 0;
  const pair = (a: TopEntry, b: TopEntry) =>
    affinity.pair(a.card.characterId, b.card.characterId) ?? 0;
  const triple = (parent: TopEntry, e: TopEntry) =>
    affinity.triple(runner.card.characterId, parent.card.characterId, e.card.characterId) ?? 0;

  const locks = { ...p.fixedDesign, ...rental?.locks };
  const domains: TopEntry[][] = [];
  for (let i = 1; i <= 6; i++)
    domains[i] = pool.filter(
      (e) =>
        (!locks[i]?.key || locks[i]!.key === e.key || locks[i]!.cardId === e.key) &&
        (!exactSlots?.[i] || exactSlots[i] === e.key) &&
        (i > 2 || (rental?.confirmed && locks[i]?.cardId === e.key) || p.parentCapacity(e)),
    );
  // 후보가 같은 조부모 칸은 한 벌만 셈한다(잠긴 칸이 없으면 네 칸이 모두 같다)
  const sameAs = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    if (i <= 3) return i;
    const list = domains[i]!;
    const twin = [3, 4, 5].find(
      (j) =>
        j < i && domains[j]!.length === list.length && domains[j]!.every((e, k) => e === list[k]),
    );
    return twin ?? i;
  });
  const domainMasks = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    i ? domains[i]!.reduce((m, e) => m | slotMask(e, i), 0) : 0,
  );

  // 조부모 기여 캐시: 부모의 캐릭터 + 칸 → (후보, 3인 상성·가점) 내림차순. 의상이 달라도 상성은 같다
  const gpKey = (parent: TopEntry, slot: number) => parent.card.characterId + ':' + sameAs[slot]!;
  const gpCache = new Map<string, { e: TopEntry; points: number; gain: number }[]>();
  const gpList = (parent: TopEntry, slot: number) => {
    const key = gpKey(parent, slot);
    let list = gpCache.get(key);
    if (!list) {
      list = domains[slot]!.filter((e) => e.card.characterId !== parent.card.characterId)
        .map((e) => {
          const points = triple(parent, e);
          return { e, points, gain: affinityWeight * points + bonus(e, slot, parent) };
        })
        // 후보 풀이 키 순서라 동점이면 키 순서가 그대로 남는다
        .sort((a, b) => b.gain - a.gain);
      gpCache.set(key, list);
    }
    return list;
  };
  const gpBest = (parent: TopEntry, slot: number) =>
    parent.individual ? 0 : Math.max(0, gpList(parent, slot)[0]?.gain ?? 0);
  // 상한: 그 칸 후보 중 (3인 상성 + 상한 가점) 최댓값
  const gpBoundCache = new Map<string, number>();
  const gpBound = (parent: TopEntry, slot: number) => {
    const key = gpKey(parent, slot);
    let v = gpBoundCache.get(key);
    if (v === undefined) {
      v = Math.max(
        0,
        ...gpList(parent, slot).map(
          (x) => affinityWeight * x.points + optimistic(x.e, slot, parent),
        ),
      );
      gpBoundCache.set(key, v);
    }
    return v;
  };
  const parentPotential = (e: TopEntry, i: number) => {
    const [a, b] = parentsOf(i);
    return affinityWeight * pair(runner, e) + bonus(e, i) + gpBest(e, a) + gpBest(e, b);
  };
  for (const i of [1, 2]) {
    const pot = new Map<string, number>();
    for (const e of domains[i]!) {
      pot.set(e.key, parentPotential(e, i));
      yield null;
      if (halted()) return null;
    }
    domains[i]!.sort((a, b) => pot.get(b.key)! - pot.get(a.key)! || a.key.localeCompare(b.key));
  }

  // 남은 조부모는 각자 최고 기여를 낸다고 본다
  const bound = (nodes: PartialNodes) => {
    const a = nodes[1];
    const b = nodes[2];
    if (!a || !b) return Infinity;
    let n =
      (objective?.boundConstant ?? 0) +
      affinityWeight * (pair(runner, a) + pair(runner, b) + pair(a, b)) +
      optimistic(a, 1) +
      optimistic(b, 2);
    for (const i of [3, 4, 5, 6]) {
      const parent = i < 5 ? a : b;
      if (parent.individual) continue;
      const e = nodes[i];
      n += e ? affinityWeight * triple(parent, e) + optimistic(e, i, parent) : gpBound(parent, i);
    }
    return n;
  };

  // 묶음끼리 의상이 겹치지 않으면 한 칸이 필수 계승기를 하나만 채운다
  const disjoint = groups.every((g, i) =>
    groups.slice(i + 1).every((h) => !g.cards.some((id) => h.cards.includes(id))),
  );
  /** slot부터 남은 칸 수 - 아직 못 채운 필수 계승기 수. 0이면 칸마다 하나씩 채워야 한다 */
  const slack = (slot: number, covered: number) =>
    disjoint ? 7 - slot - popcount(fullMask & ~covered) : Infinity;

  const satisfiable = (nodes: PartialNodes, slot: number, covered: number) => {
    if (slack(slot, covered) < 0) return false;
    let reachable = 0;
    for (let i = 1; i <= 6; i++) {
      const e = nodes[i];
      reachable |= e === undefined ? domainMasks[i]! : e ? slotMask(e, i) : 0;
    }
    if ((reachable & fullMask) !== fullMask) return false;
    if (
      p.hasConstraints &&
      !matchConstraints(
        nodes.map((n) => n?.key),
        constraints,
      )
    )
      return false;
    const canOwn = (i: number) => {
      const e = nodes[i];
      return e === undefined ? domains[i]!.some(owned) : !!e && owned(e);
    };
    // 자기 계통: 보유 부모 + 보유 조부모 1명 이상(실제 개체 부모면 충족)
    return [1, 2].some(
      (i) =>
        rental?.position !== i && canOwn(i) && (nodes[i]?.individual || parentsOf(i).some(canOwn)),
    );
  };

  const candidates = (nodes: PartialNodes, slot: number, covered: number) => {
    const list =
      slot <= 2 ? domains[slot]! : gpList(nodes[PARENT_OF[slot]!]!, slot).map((x) => x.e);
    if (slack(slot, covered) > 0) return list;
    return list.filter((e) => slotMask(e, slot) & fullMask & ~covered);
  };

  return { slotMask, candidates, bound, satisfiable };
}
