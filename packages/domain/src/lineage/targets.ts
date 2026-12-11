/**
 * 대회 조건·세대별 목표 적성·적인자 배분(PLN-01·04).
 * - 최종 주자: 대회 마장·거리·각질 시작 A
 * - 부모·조부모: 클래식 루트 시작 기준(주력 마장 A·반대 D, 마일·중·장 B) + 남길 적인자 종류 시작 A
 * - 증조·현조(기반마): 기본 잔디 A + 자기 적인자 종류 시작 A
 * 생성되는 인자는 모두 3★로 가정한다(확률 계산 없음).
 */
import type { GoalPace } from '@uma/schema/goal';
import { distanceType } from '../race/index.ts';
import { GRADE_A, requiredStars, type AptitudeKey, type RedFactor } from '../grades/index.ts';
import type { LineageCard } from './tree.ts';

export interface LineageRace {
  surface: 'turf' | 'dirt';
  distance: number;
  pace: GoalPace;
}

const STYLE_KEY: Readonly<Record<GoalPace, AptitudeKey>> = {
  escape: 'runner',
  '1': 'runner',
  '2': 'leader',
  '3': 'betweener',
  '4': 'chaser',
};

/** 대회용 적인자 3종 [마장, 거리, 각질] */
export function raceTypes(race: LineageRace): [AptitudeKey, AptitudeKey, AptitudeKey] {
  return [race.surface, distanceType(race.distance), STYLE_KEY[race.pace] ?? 'leader'];
}

export type Targets = Partial<Record<AptitudeKey, number>>;
export type Needs = Partial<Record<AptitudeKey, number | null>>;

/** 클래식 루트 시작 기준: 더트 D, 마일·중거리·장거리 B */
export const CLASSIC_TARGET: Readonly<Targets> = { dirt: 4, mile: 6, middle: 6, long: 6 };

/** 부모·조부모의 클래식 루트 목표(주력 마장 A, 반대 D) */
export function trainingTargets(card: LineageCard): Targets {
  const { turf, dirt } = card.aptitudes;
  if (dirt === turf) return { ...CLASSIC_TARGET, turf: GRADE_A, dirt: GRADE_A };
  const primary = dirt > turf ? 'dirt' : 'turf';
  return {
    ...CLASSIC_TARGET,
    turf: primary === 'turf' ? GRADE_A : 4,
    dirt: primary === 'dirt' ? GRADE_A : 4,
  };
}

/** 남길 적인자 종류는 시작 A(적인자는 육성 종료 적성 A 이상에서 추첨되므로 시작 A로 근사) */
export const farmingTargets = (target: Targets, output: AptitudeKey): Targets => ({
  ...target,
  [output]: Math.max(target[output] ?? 0, GRADE_A),
});

/** 종류별 필요 별(도달 불가면 null) */
export function starsNeeded(card: LineageCard, targets: Targets): Needs {
  const out: Needs = {};
  for (const [k, v] of Object.entries(targets) as [AptitudeKey, number][])
    out[k] = requiredStars(card.aptitudes[k], v);
  return out;
}

/** 부모·조부모 목표: 클래식 + 자기 적인자 A */
export const classicNeeds = (card: LineageCard, output: AptitudeKey) =>
  starsNeeded(card, farmingTargets(trainingTargets(card), output));

/** 와일드카드 적인자(종류 미정, 3★) */
export interface PlannedFactor {
  type: AptitudeKey | null;
  stars: number;
}

/**
 * 필요 별을 count칸의 3★ 인자로 채운다. fixed(이미 정해진 인자)만큼은 빼고 계산한다.
 * 남는 칸은 filler(null이면 '아무 유용 종류' 와일드카드)로 채운다. 칸이 모자라거나 도달 불가면 null.
 */
export function allocateFactors(
  need: Needs,
  count: number,
  fixed: readonly (RedFactor | PlannedFactor)[] = [],
  filler: AptitudeKey | null = 'middle',
): PlannedFactor[] | null {
  if (Object.values(need).some((v) => v === null)) return null;
  const result: PlannedFactor[] = [];
  for (const [type, stars] of Object.entries(need) as [AptitudeKey, number][]) {
    let left = stars - fixed.reduce((n, f) => n + (f.type === type ? f.stars : 0), 0);
    while (left > 0) {
      if (result.length >= count) return null;
      result.push({ type, stars: 3 });
      left -= 3;
    }
  }
  while (result.length < count) result.push({ type: filler, stars: 3 });
  return result;
}

/** 6명(부모 2·조부모 4)의 3★로 클래식 기준과 output 종류 A를 맞출 수 있는지 */
export const canFarm = (card: LineageCard, output: AptitudeKey) =>
  allocateFactors(classicNeeds(card, output), 6, [], output) !== null;

/** 깊이 3 이상 조언용 준비 안내(탐색 필터가 아님) */
export function preparationAdvice(card: LineageCard, factors: readonly (RedFactor | null)[]) {
  const out: Partial<
    Record<
      AptitudeKey,
      { target: number; needed: number | null; applied: number; shortage: number | null }
    >
  > = {};
  for (const [type, target] of Object.entries(CLASSIC_TARGET) as [AptitudeKey, number][]) {
    const needed = requiredStars(card.aptitudes[type], target);
    const applied = factors.reduce((n, f) => n + (f?.type === type ? f.stars : 0), 0);
    out[type] = {
      target,
      needed,
      applied,
      shortage: needed === null ? null : Math.max(0, needed - applied),
    };
  }
  return out;
}

/** 중복 없는 순열(같은 값은 한 번만) */
export function permutations<T>(
  items: readonly T[],
  key: (t: T) => string = (t) => JSON.stringify(t),
): T[][] {
  const out: T[][] = [];
  const rec = (rest: readonly T[], path: T[]) => {
    if (!rest.length) {
      out.push(path);
      return;
    }
    const used = new Set<string>();
    for (let i = 0; i < rest.length; i++) {
      const k = key(rest[i]!);
      if (used.has(k)) continue;
      used.add(k);
      rec(
        rest.filter((_, j) => j !== i),
        [...path, rest[i]!],
      );
    }
  };
  rec(items, []);
  return out;
}
