/**
 * 레이스(TRN-13 4단계): 목표의 팬 수가 모자랄 때, 육성마의 적성에 맞는 레이스가 이번 턴에 열리는지.
 * 출전 조건, 체력 소모, 연속 출전의 불이익은 근거를 찾지 못해 보지 않는다(`limits.ts`)
 */
import type { Race } from '@uma/schema/data';
import { distanceType } from '../race/index.ts';
import { DEBUT_TURN } from '../training/index.ts';
import { LAST_YEAR_TURN, RACE_APTITUDE } from './limits.ts';
import { freeTurn } from './rules.ts';
import type { AdviceInput, TurnChoice } from './types.ts';

const GRADES: readonly Race['grade'][] = ['G1', 'G2', 'G3', 'OP', 'Pre-OP'];

/** 그 턴에 열리는, 마장과 거리의 적성이 모두 맞는 레이스(등급 순) */
function fitting(i: AdviceInput, turn: number): Race[] {
  const apt = i.aptitudes;
  if (!apt || turn <= DEBUT_TURN || turn > LAST_YEAR_TURN) return [];
  return (i.races ?? [])
    .filter((r) => r.schedule.some((s) => (s.year - 1) * 24 + (s.month - 1) * 2 + s.half === turn))
    .filter((r) => Math.min(apt[r.terrain], apt[distanceType(r.distance)]) >= RACE_APTITUDE)
    .sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade));
}

export function raceForGoal(i: AdviceInput): Extract<TurnChoice, { kind: 'race' }> | null {
  const t = freeTurn(i);
  if (t?.goal?.status !== 'short') return null;
  const races = fitting(i, t.turn);
  const [first] = races;
  if (!first) return null;
  // 남은 턴을 모르면 이번뿐이라고 하지 않는다
  const later = Array.from(
    { length: Math.max(0, (t.turnsLeft ?? 0) - 1) },
    (_, k) => t.turn + 1 + k,
  );
  return {
    kind: 'race',
    last: t.turnsLeft != null && !later.some((turn) => fitting(i, turn).length > 0),
    fansLeft: t.goal.fansLeft,
    terrain: first.terrain,
    distance: distanceType(first.distance),
    names: races.map((r) => r.nameKo),
  };
}
