/**
 * 목표 기반 목적 함수(PLN 리빌드 변경, T09 B안). 합계 = 스킬×wS + 적인자×wR − 새 육성 수×wN (+ 상성×wA, 현행 모드만).
 * - 스킬(0~100+): 목표 스킬(GOAL-03)의 가치 × 확보 확률 기대값을 '도달 가능 상한'(목표마다 후보 풀의 최대 단일 출처 확률)으로
 *   나눈 값. 후보 풀에 출처가 없는 목표는 분모에서 빼고 '덱으로 챙길 스킬'로 돌린다
 * - 확보 확률: 계승원 1명당 별 1·2·3 → 25·40·55%(보통 상성 기준 실효값), 조부모는 절반에,
 *   상성 배율 (1 + 칸 상성/100) / (1 + 기준 상성/100)을 곱한다(공략 통설 '기본 확률 × (1 + 상성/100)', 한섭 미검증)
 *   칸 상성: 부모 = 주자-부모 + Σ(주자, 부모, 그 조부모), 조부모 = (주자, 부모, 조부모). 여러 칸은 1 − Π(1 − p)로 합친다
 * - 적인자(0~100): 최종 주자의 대회 적성 3종을 A로 올리는 데 필요한 별 대비 기대 별.
 *   실제 개체·확정 대여 인자는 그대로, 계획 인자는 3★ 목표의 2/3(2★)로 친다
 * - 새 육성 수: 부모·조부모 6칸 중 새로 육성해야 하는 보유 의상(실제 개체·대여 제외)
 * 상성 자체는 정렬 점수에 넣지 않고(현행 '상성만' 모드 제외) 동점일 때만 순서를 가린다.
 * 빔 점수와 정밀 탐색 상한에 쓰는 칸별 가점은 실제 합계보다 작지 않게(확률 합 ≥ 합성 확률, 상성 배율 최대) 잡는다.
 */
import type { AffinityBreakdown, AffinityIndex } from '../affinity/index.ts';
import { GRADE_A, requiredStars, type AptitudeKey } from '../grades/index.ts';
import type { IndividualSource, LineagePlan, TopEntry } from '../lineage/plan.ts';
import { individualKey } from '../lineage/constraints.ts';
import { borrowedBy } from '../lineage/ownership.ts';
import { raceTypes, type LineageRace } from '../lineage/targets.ts';
import type { LineageCard } from '../lineage/tree.ts';
import type { ObjectiveScore, SearchObjective } from './types.ts';

export interface ObjectiveWeights {
  affinity: number;
  skill: number;
  red: number;
  newTraining: number;
}
export type ObjectivePreset = 'affinity' | 'skill' | 'balanced';
/** 목표 가중치 0(상성만) = 현행과 같은 탐색 */
export const AFFINITY_ONLY: ObjectiveWeights = { affinity: 1, skill: 0, red: 0, newTraining: 0 };
/**
 * 프리셋. 상성만 = 현행 탐색. 스킬 우선·균형은 상성 가중치 없이 스킬 기대값 중심(상성은 확률 배율로만 들어간다)
 */
export const OBJECTIVE_PRESETS: Readonly<Record<ObjectivePreset, ObjectiveWeights>> = {
  affinity: AFFINITY_ONLY,
  skill: { affinity: 0, skill: 1, red: 0.2, newTraining: 1 },
  balanced: { affinity: 0, skill: 1, red: 0.5, newTraining: 5 },
};
/** 상성 가중치가 0일 때 빔·정렬 동점을 상성으로 가르는 아주 작은 가중치 */
export const AFFINITY_TIEBREAK = 1e-3;

export interface TargetSkill {
  id: string;
  name: string;
  /** 가치(목표 프로필 score, 0 이상) */
  value: number;
  /** 계승 고유기면 그 고유기를 가진 의상 */
  cards?: readonly string[];
}

/** 별 수 → 계승원 1명의 확보 확률 추정 */
export const STAR_CHANCE: Readonly<Record<1 | 2 | 3, number>> = { 1: 0.25, 2: 0.4, 3: 0.55 };
/** 계획 개체의 녹인자 기대 별 */
export const PLANNED_STARS = 2;
/** 조부모 칸 배율 */
export const GRANDPARENT_FACTOR = 0.5;
/** 계획 적인자 기대 별 비율(3★ 목표 → 2★) */
export const PLANNED_RED_RATIO = 2 / 3;
/**
 * 기준 상성: STAR_CHANCE가 깔고 있는 '보통 상성'(한섭 미검증). 골든 24건 1순위 가계도의 부모 계통 상성 중앙값 78·조부모 26,
 * 무작위 조합 41·10 사이에서 정했다. 이 값보다 상성이 높으면 확률이 오르고 낮으면 내린다
 */
export const AFFINITY_REF = { parent: 50, grandparent: 15 } as const;

const chance = (stars: number) =>
  STAR_CHANCE[Math.max(1, Math.min(3, Math.round(stars))) as 1 | 2 | 3];
const level = (slot: number) => (slot <= 2 ? 1 : GRANDPARENT_FACTOR);
/** 칸 상성 → 확률 배율(기준 상성이면 1) */
export const affinityFactor = (affinity: number, slot: number) =>
  (1 + affinity / 100) / (1 + (slot <= 2 ? AFFINITY_REF.parent : AFFINITY_REF.grandparent) / 100);

export interface ObjectiveInput {
  weights: ObjectiveWeights;
  runner: LineageCard;
  race: LineageRace;
  output: AptitudeKey;
  targets: readonly TargetSkill[];
  isOwned: (cardId: string) => boolean;
  /** 상성 인덱스. 없으면 확률에 상성을 반영하지 않는다 */
  affinity?: AffinityIndex;
  /** 후보 풀(카드·실제 개체). 있으면 도달 가능 상한으로 스킬을 정규화하고 출처 없는 목표를 뺀다 */
  pool?: readonly TopEntry[];
}

/** 후보 하나가 가진 목표 스킬 s의 별(없으면 0) */
const sourceStars = (entry: TopEntry, s: TargetSkill): number =>
  entry.individual
    ? (entry.individual.skills[s.id] ?? 0)
    : s.cards?.includes(entry.card.id)
      ? PLANNED_STARS
      : 0;

/** 후보 하나가 칸 slot에서 목표 스킬 s를 줄 확률(배율 = 상성 배율, 기본 1) */
export function sourceChance(entry: TopEntry, slot: number, s: TargetSkill, factor = 1): number {
  const stars = sourceStars(entry, s);
  return stars ? Math.min(1, chance(stars) * level(slot) * factor) : 0;
}

/** 칸 상성(부모 = 주자-부모 + Σ(주자, 부모, 조부모), 조부모 = (주자, 부모, 조부모)). 빈칸·데이터 없음은 0 */
export function slotAffinity(
  top: readonly (TopEntry | null | undefined)[],
  slot: number,
  index: AffinityIndex,
): number {
  const r = top[0]?.card.characterId;
  const e = top[slot];
  if (!r || !e) return 0;
  const c = e.card.characterId;
  if (slot <= 2) {
    let n = index.pair(r, c) ?? 0;
    for (const g of [slot * 2 + 1, slot * 2 + 2]) {
      const gc = top[g]?.card.characterId;
      if (gc) n += index.triple(r, c, gc) ?? 0;
    }
    return n;
  }
  const p = top[slot <= 4 ? 1 : 2]?.card.characterId;
  return p ? (index.triple(r, p, c) ?? 0) : 0;
}

export interface SkillCoverage {
  id: string;
  name: string;
  value: number;
  /** 확보 지표 0~1 */
  chance: number;
  /** 제공하는 칸 */
  slots: number[];
}

export function skillCoverage(
  top: readonly (TopEntry | null)[],
  targets: readonly TargetSkill[],
  affinity?: AffinityIndex,
): SkillCoverage[] {
  const factors = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    affinity && i ? affinityFactor(slotAffinity(top, i, affinity), i) : 1,
  );
  return targets.map((s) => {
    let miss = 1;
    const slots: number[] = [];
    for (let i = 1; i <= 6; i++) {
      const e = top[i];
      if (!e) continue;
      const p = sourceChance(e, i, s, factors[i]);
      if (p > 0) {
        miss *= 1 - p;
        slots.push(i);
      }
    }
    return { id: s.id, name: s.name, value: s.value, chance: 1 - miss, slots };
  });
}

/** 칸 slot의 후보가 runner의 대회 적성 종류 t에 주는 기대 별 */
function redContribution(
  entry: TopEntry,
  slot: number,
  t: AptitudeKey,
  output: AptitudeKey,
  factor?: { type: AptitudeKey; stars: number } | null,
) {
  if (entry.individual) {
    const list =
      slot <= 2 ? entry.individual.factors : entry.individual.own ? [entry.individual.own] : [];
    return list.reduce((n, f) => n + (f.type === t ? f.stars : 0), 0);
  }
  const f = factor ?? { type: output, stars: 3 };
  return f.type === t ? f.stars * PLANNED_RED_RATIO : 0;
}

export interface SkillScale {
  /** 후보 풀에 출처가 있는 목표(분모) */
  deliverable: readonly TargetSkill[];
  /** 출처가 없는 목표: 덱으로 챙길 스킬 */
  undeliverable: readonly TargetSkill[];
  /** Σ 가치 × 최대 단일 출처 확률 */
  ceiling: number;
}

/**
 * 도달 가능 상한: 목표마다 후보 풀에서 한 명이 부모 칸에서 낼 수 있는 최대 확률(상성 배율 최대 포함).
 * pool이 없으면 모든 목표를 넣고 상한 = Σ 가치(원래 값과 같은 척도)
 */
export function skillScale(
  targets: readonly TargetSkill[],
  runner: LineageCard,
  pool?: readonly TopEntry[],
  affinity?: AffinityIndex,
): SkillScale {
  if (!pool)
    return {
      deliverable: targets,
      undeliverable: [],
      ceiling: targets.reduce((n, t) => n + Math.max(0, t.value), 0),
    };
  const maxFactor = parentFactorMax(runner, pool, affinity);
  const best = targets.map((t) =>
    Math.max(0, ...pool.map((e) => sourceChance(e, 1, t, maxFactor(e)))),
  );
  const deliverable = targets.filter((_, k) => best[k]! > 0);
  return {
    deliverable,
    undeliverable: targets.filter((_, k) => best[k] === 0),
    ceiling: targets.reduce((n, t, k) => n + Math.max(0, t.value) * best[k]!, 0),
  };
}

/** 부모 칸에서 후보 e가 가질 수 있는 최대 상성 배율(주자-e + 가장 좋은 조부모 둘) */
function parentFactorMax(runner: LineageCard, pool: readonly TopEntry[], affinity?: AffinityIndex) {
  if (!affinity) return () => 1;
  const r = runner.characterId;
  const chars = [...new Set(pool.map((e) => e.card.characterId))];
  const cache = new Map<string, number>();
  return (e: TopEntry) => {
    const c = e.card.characterId;
    let v = cache.get(c);
    if (v === undefined) {
      const triples = chars
        .filter((x) => x !== c && x !== r)
        .map((x) => affinity.triple(r, c, x) ?? 0)
        .sort((a, b) => b - a);
      v = affinityFactor((affinity.pair(r, c) ?? 0) + (triples[0] ?? 0) + (triples[1] ?? 0), 1);
      cache.set(c, v);
    }
    return v;
  };
}

export function buildObjective(input: ObjectiveInput): SearchObjective & {
  coverage(top: readonly (TopEntry | null)[]): SkillCoverage[];
  scale: SkillScale;
} {
  const { weights: w, runner, race, output, targets, isOwned, affinity, pool } = input;
  const totalValue = targets.reduce((n, s) => n + Math.max(0, s.value), 0);
  const scale = skillScale(targets, runner, pool, affinity);
  const deliverable = scale.deliverable;
  const types = raceTypes(race);
  const needs = types.map((t) => requiredStars(runner.aptitudes[t], GRADE_A));
  const redPart = (have: number, k: number) => {
    const need = needs[k];
    if (need === null || need === undefined) return 0;
    return need === 0 ? 1 : have / need;
  };
  // 후보 풀을 모르면 상성이 얼마나 높을지 알 수 없다. 배율을 막지 않고 확률 상한(1)까지 본다
  const maxFactor = pool ? parentFactorMax(runner, pool, affinity) : () => Infinity;
  // 후보마다 줄 수 있는 목표만 모아 둔다(정밀 탐색은 같은 후보를 부모마다 다시 셈한다)
  const sourceCache = new WeakMap<TopEntry, { value: number; chance: number }[]>();
  const sourcesOf = (entry: TopEntry) => {
    let list = sourceCache.get(entry);
    if (!list) {
      list = deliverable.flatMap((s) => {
        const stars = sourceStars(entry, s);
        return stars ? { value: s.value, chance: chance(stars) } : [];
      });
      sourceCache.set(entry, list);
    }
    return list;
  };
  /** 칸 slot에서 후보 entry의 스킬 몫(0~100 척도, 상한 대비) */
  const skillAt = (entry: TopEntry, slot: number, factor: number) =>
    scale.ceiling
      ? (100 *
          sourcesOf(entry).reduce(
            (n, s) => n + s.value * Math.min(1, s.chance * level(slot) * factor),
            0,
          )) /
        scale.ceiling
      : 0;
  /**
   * 빔용 어림 배율: 조부모 칸은 부모가 정해져 있어 정확하고, 부모 칸은 조부모 몫을 기준 상성(2명)으로 어림한다
   */
  const heuristicFactor = (
    entry: TopEntry,
    slot: number,
    top?: readonly (TopEntry | null | undefined)[],
  ) => {
    if (!affinity || !top) return 1;
    if (slot >= 3) return affinityFactor(slotAffinity(top, slot, affinity), slot);
    const r = top[0]?.card.characterId;
    const pair = r ? (affinity.pair(r, entry.card.characterId) ?? 0) : 0;
    return affinityFactor(pair + 2 * AFFINITY_REF.grandparent, slot);
  };
  /** 상한용 배율: 부모는 최대, 조부모는 부모가 정해져 있으면 정확, 아니면 최대 */
  const boundFactor = (
    entry: TopEntry,
    slot: number,
    top?: readonly (TopEntry | null | undefined)[],
  ) => {
    if (!affinity) return 1;
    if (slot <= 2) return maxFactor(entry);
    if (top?.[slot <= 4 ? 1 : 2]) {
      const t = [...top];
      t[slot] = entry;
      return affinityFactor(slotAffinity(t, slot, affinity), slot);
    }
    return (
      maxFactor(entry) * ((1 + AFFINITY_REF.parent / 100) / (1 + AFFINITY_REF.grandparent / 100))
    );
  };
  const redBonus = (entry: TopEntry, slot: number) =>
    (100 / 3) *
    types.reduce((n, t, k) => {
      const need = needs[k];
      return need ? n + redContribution(entry, slot, t, output) / need : n;
    }, 0);
  const isPlanned = (e: TopEntry) => !e.individual && isOwned(e.card.id);
  return {
    scale,
    affinityWeight: w.affinity || AFFINITY_TIEBREAK,
    slotBonus(entry, slot, top) {
      return (
        w.skill * skillAt(entry, slot, heuristicFactor(entry, slot, top)) +
        w.red * redBonus(entry, slot) -
        (isPlanned(entry) ? w.newTraining : 0)
      );
    },
    // 이미 A인 대회 종류는 칸과 무관하게 적인자 지표에 들어간다
    boundConstant: w.red * (100 / 3) * needs.filter((n) => n === 0).length,
    // 상한: 새 육성 감점 없음(대여 계통이면 빠진다), 계획 인자는 어떤 대회 종류든 3★로 본다(잠금·확정 대여 포함), 상성 배율 최대
    slotBound(entry, slot, top) {
      const red = entry.individual
        ? redBonus(entry, slot)
        : (100 / 3) * Math.max(0, ...needs.map((n) => (n ? Math.min(1, 3 / n) : 0)));
      return w.skill * skillAt(entry, slot, boundFactor(entry, slot, top)) + w.red * red;
    },
    coverage: (top) => skillCoverage(top, targets, affinity),
    evaluate(plan: LineagePlan, top, aff: AffinityBreakdown): ObjectiveScore {
      const cov = skillCoverage(top, targets, affinity);
      const gained = cov.reduce((n, c) => n + c.value * c.chance, 0);
      const skillRaw = totalValue ? (100 * gained) / totalValue : 0;
      const deliverableIds = new Set(deliverable.map((t) => t.id));
      const skill = scale.ceiling
        ? (100 * cov.reduce((n, c) => n + (deliverableIds.has(c.id) ? c.value * c.chance : 0), 0)) /
          scale.ceiling
        : 0;
      const factorAt = (i: number) => plan.nodes.find((n) => n.index === i)?.factor ?? null;
      const registered = new Set(plan.registered);
      const red =
        (100 / 3) *
        types.reduce((n, t, k) => {
          let have = 0;
          for (let i = 1; i <= 6; i++) {
            const e = top[i];
            if (!e) continue;
            if (registered.has(i) && !e.individual) {
              const f = factorAt(i);
              have += f && f.type === t ? f.stars : 0;
            } else have += redContribution(e, i, t, output, factorAt(i));
          }
          return n + Math.min(1, redPart(have, k));
        }, 0);
      const newTrainings = newTrainingSlots(plan, top).length;
      return {
        total: w.affinity * aff.base + w.skill * skill + w.red * red - w.newTraining * newTrainings,
        parts: { affinity: aff.base, skill, skillRaw, red, newTrainings },
      };
    },
  };
}

/** 도달 가능 상한용 후보 풀: 주자와 다른 캐릭터의 카드(계획·대여 후보) + 실제 개체 */
export function objectivePool(
  cards: readonly LineageCard[],
  individuals: readonly IndividualSource[],
  runner: LineageCard,
  byId: (id: string) => LineageCard | undefined = (id) => cards.find((c) => c.id === id),
): TopEntry[] {
  const out: TopEntry[] = cards
    .filter((c) => c.characterId !== runner.characterId)
    .map((c) => ({ card: c, key: c.id }));
  for (const ind of individuals) {
    const card = byId(ind.cardId);
    if (card && card.characterId !== runner.characterId)
      out.push({ card, key: individualKey(ind.id), individual: ind });
  }
  return out;
}

/** 부모·조부모 6칸 중 새로 육성할 칸(실제 개체·대여 계통·확정 이력 제외) */
export function newTrainingSlots(
  plan: Pick<LineagePlan, 'rentalStages' | 'registered'>,
  top: readonly (TopEntry | null)[],
) {
  const out: number[] = [];
  for (let i = 1; i <= 6; i++) {
    const e = top[i];
    if (!e || e.individual || plan.registered.includes(i) || borrowedBy(plan.rentalStages, i))
      continue;
    out.push(i);
  }
  return out;
}
