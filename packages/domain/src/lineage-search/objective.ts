/**
 * 목표 기반 목적 함수(PLN 리빌드 변경). 합계 = 상성×wA + 스킬×wS + 적인자×wR − 새 육성 수×wN.
 * - 상성: 7항 기본 상성(GⅠ 보정 제외)
 * - 스킬(0~100): 목표 스킬(GOAL-03 필수·핵심)의 가치 가중 확보 지표. 계승원 1명당 확률 추정
 *   (별 1·2·3 → 25·40·55%, 조부모는 절반)을 1 − Π(1 − p)로 합친다. 한섭 미검증 추정치다
 * - 적인자(0~100): 최종 주자의 대회 적성 3종을 A로 올리는 데 필요한 별 대비 기대 별.
 *   실제 개체·확정 대여 인자는 그대로, 계획 인자는 3★ 목표의 2/3(2★)로 친다
 * - 새 육성 수: 부모·조부모 6칸 중 새로 육성해야 하는 보유 의상(실제 개체·대여 제외)
 * 빔 점수와 정밀 탐색 상한에 쓰는 칸별 가점은 실제 합계보다 작지 않게(확률 합 ≥ 합성 확률) 잡는다.
 */
import type { AffinityBreakdown } from '../affinity/index.ts';
import { GRADE_A, requiredStars, type AptitudeKey } from '../grades/index.ts';
import type { LineagePlan, TopEntry } from '../lineage/foundations.ts';
import { borrowedBy } from '../lineage/ownership.ts';
import { raceTypes, type LineageRace } from '../lineage/targets.ts';
import type { LineageCard } from '../lineage/tree.ts';
import type { ObjectiveScore, SearchObjective } from './beam.ts';

export interface ObjectiveWeights {
  affinity: number;
  skill: number;
  red: number;
  newTraining: number;
}
export type ObjectivePreset = 'affinity' | 'skill' | 'balanced';
export const OBJECTIVE_PRESETS: Readonly<Record<ObjectivePreset, ObjectiveWeights>> = {
  affinity: { affinity: 1, skill: 0.3, red: 0.2, newTraining: 1 },
  skill: { affinity: 0.4, skill: 1.5, red: 0.3, newTraining: 1 },
  balanced: { affinity: 0.7, skill: 0.8, red: 0.3, newTraining: 3 },
};
/** 목표 가중치 0(상성만) = 현행과 같은 탐색 */
export const AFFINITY_ONLY: ObjectiveWeights = { affinity: 1, skill: 0, red: 0, newTraining: 0 };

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

const chance = (stars: number) =>
  STAR_CHANCE[Math.max(1, Math.min(3, Math.round(stars))) as 1 | 2 | 3];
const level = (slot: number) => (slot <= 2 ? 1 : GRANDPARENT_FACTOR);

export interface ObjectiveInput {
  weights: ObjectiveWeights;
  runner: LineageCard;
  race: LineageRace;
  output: AptitudeKey;
  targets: readonly TargetSkill[];
  isOwned: (cardId: string) => boolean;
}

/** 후보 하나가 칸 slot에서 목표 스킬 s를 줄 확률 */
export function sourceChance(entry: TopEntry, slot: number, s: TargetSkill): number {
  if (entry.individual) {
    const stars = entry.individual.skills[s.id];
    return stars ? chance(stars) * level(slot) : 0;
  }
  return s.cards?.includes(entry.card.id) ? chance(PLANNED_STARS) * level(slot) : 0;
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
): SkillCoverage[] {
  return targets.map((s) => {
    let miss = 1;
    const slots: number[] = [];
    for (let i = 1; i <= 6; i++) {
      const e = top[i];
      if (!e) continue;
      const p = sourceChance(e, i, s);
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

export function buildObjective(input: ObjectiveInput): SearchObjective & {
  coverage(top: readonly (TopEntry | null)[]): SkillCoverage[];
} {
  const { weights: w, runner, race, output, targets, isOwned } = input;
  const totalValue = targets.reduce((n, s) => n + Math.max(0, s.value), 0);
  const types = raceTypes(race);
  const needs = types.map((t) => requiredStars(runner.aptitudes[t], GRADE_A));
  const redPart = (have: number, k: number) => {
    const need = needs[k];
    if (need === null || need === undefined) return 0;
    return need === 0 ? 1 : have / need;
  };
  const skillBonus = (entry: TopEntry, slot: number) =>
    totalValue
      ? (100 * targets.reduce((n, s) => n + s.value * sourceChance(entry, slot, s), 0)) / totalValue
      : 0;
  const redBonus = (entry: TopEntry, slot: number) =>
    (100 / 3) *
    types.reduce((n, t, k) => {
      const need = needs[k];
      return need ? n + redContribution(entry, slot, t, output) / need : n;
    }, 0);
  const isPlanned = (e: TopEntry) => !e.individual && isOwned(e.card.id);
  return {
    affinityWeight: w.affinity,
    slotBonus(entry, slot) {
      return (
        w.skill * skillBonus(entry, slot) +
        w.red * redBonus(entry, slot) -
        (isPlanned(entry) ? w.newTraining : 0)
      );
    },
    // 이미 A인 대회 종류는 칸과 무관하게 적인자 지표에 들어간다
    boundConstant: w.red * (100 / 3) * needs.filter((n) => n === 0).length,
    // 상한: 새 육성 감점 없음(대여 계통이면 빠진다), 계획 인자는 어떤 대회 종류든 3★로 본다(잠금·확정 대여 포함)
    slotBound(entry, slot) {
      const red = entry.individual
        ? redBonus(entry, slot)
        : (100 / 3) * Math.max(0, ...needs.map((n) => (n ? Math.min(1, 3 / n) : 0)));
      return w.skill * skillBonus(entry, slot) + w.red * red;
    },
    coverage: (top) => skillCoverage(top, targets),
    evaluate(plan: LineagePlan, top, affinity: AffinityBreakdown): ObjectiveScore {
      const cov = skillCoverage(top, targets);
      const skill = totalValue
        ? (100 * cov.reduce((n, c) => n + c.value * c.chance, 0)) / totalValue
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
        total:
          w.affinity * affinity.base + w.skill * skill + w.red * red - w.newTraining * newTrainings,
        parts: { affinity: affinity.base, skill, red, newTrainings },
      };
    },
  };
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
