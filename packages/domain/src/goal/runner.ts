/**
 * 목표에 맞는 육성 우마무스메 추천(GOAL-01): 카드 적성(마장·거리·각질)과 목표 공략의 주자 여부로 정렬한다.
 * 보유 여부는 호출 쪽이 걸러 넘긴다(이 모듈은 보유 데이터를 읽지 않는다).
 */
import type { CardAptitudes } from '@uma/schema/data';
import type { GoalPace } from '@uma/schema/goal';
import { GRADE_A, requiredStars, type AptitudeKey } from '../grades/index.ts';
import { distanceType } from '../race/index.ts';

/** 목표가 요구하는 적성 칸 */
export interface RunnerFitTarget {
  /** 1=잔디, 2=더트 */
  ground: number;
  distance: number;
  pace: GoalPace;
  /** 목표 공략(같은 대회·각질)에 주자로 나오는 카드 id */
  guideRunnerIds?: readonly string[];
}

export interface RunnerSuggestion {
  cardId: string;
  /** 목표 적성 칸별 현재 등급(1~8) */
  grades: { ground: number; distance: number; style: number };
  /** 목표 적성 칸 이름(화면 문구용) */
  keys: { ground: AptitudeKey; distance: AptitudeKey; style: AptitudeKey };
  /** A까지 모자란 단계 합 */
  shortfall: number;
  /** A까지 올리는 데 필요한 적인자 별 합(칸별 합). 4단계 넘게 모자라 못 올리는 칸이 있으면 null */
  starsNeeded: number | null;
  /** 목표 공략의 주자 */
  guideRunner: boolean;
}

const STYLE_KEY: Record<GoalPace, AptitudeKey> = {
  escape: 'runner',
  '1': 'runner',
  '2': 'leader',
  '3': 'betweener',
  '4': 'chaser',
};

/** 목표의 적성 칸(마장·거리·각질) */
export function targetAptitudeKeys(t: Pick<RunnerFitTarget, 'ground' | 'distance' | 'pace'>) {
  return {
    ground: (t.ground === 2 ? 'dirt' : 'turf') as AptitudeKey,
    distance: distanceType(t.distance) as AptitudeKey,
    style: STYLE_KEY[t.pace],
  };
}

/** 카드 하나의 적합도 */
export function runnerFit(
  card: { id: string; aptitudes: CardAptitudes },
  target: RunnerFitTarget,
): RunnerSuggestion {
  const keys = targetAptitudeKeys(target);
  const grades = {
    ground: card.aptitudes[keys.ground],
    distance: card.aptitudes[keys.distance],
    style: card.aptitudes[keys.style],
  };
  const values = [grades.ground, grades.distance, grades.style];
  const shortfall = values.reduce((n, g) => n + Math.max(0, GRADE_A - g), 0);
  const stars = values.map((g) => requiredStars(g, GRADE_A));
  return {
    cardId: card.id,
    grades,
    keys,
    shortfall,
    starsNeeded: stars.some((s) => s == null) ? null : stars.reduce<number>((n, s) => n + s!, 0),
    guideRunner: target.guideRunnerIds?.includes(card.id) ?? false,
  };
}

/**
 * 추천 순서: 인자로 A까지 올릴 수 있음 → 모자란 단계 합이 적음 → 공략 주자 → 적성 합(S 우대) → id.
 * 공략 주자라도 적성을 못 맞추면 뒤로 간다(공략은 그 주자를 전제로 쓴 것이라 같은 조건이면 앞).
 */
export function suggestRunners(
  cards: readonly { id: string; aptitudes: CardAptitudes }[],
  target: RunnerFitTarget,
  limit = 5,
): RunnerSuggestion[] {
  const sum = (s: RunnerSuggestion) => s.grades.ground + s.grades.distance + s.grades.style;
  return cards
    .map((c) => runnerFit(c, target))
    .sort(
      (a, b) =>
        Number(b.starsNeeded != null) - Number(a.starsNeeded != null) ||
        a.shortfall - b.shortfall ||
        Number(b.guideRunner) - Number(a.guideRunner) ||
        sum(b) - sum(a) ||
        a.cardId.localeCompare(b.cardId),
    )
    .slice(0, limit);
}
