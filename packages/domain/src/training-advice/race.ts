/**
 * 레이스(TRN-13 4단계): 이번 턴에 육성마의 적성에 맞는 레이스가 열리는지와 그 이유.
 * 출전 조건은 팬 수만 본다(`fans.ts`). 몇 번 이어 나갔는지는 기록에서 확실한 것만
 * 안다(`racesInRow`). 모르면 조건으로 쓰지 않는다(`limits.ts`)
 */
import type { Race } from '@uma/schema/data';
import { distanceType } from '../race/index.ts';
import { DEBUT_TURN } from '../training/index.ts';
import { directorBond } from './director.ts';
import {
  DIRECTOR_TURN,
  DIRT_FAN_MILESTONES,
  FAIL_ENERGY,
  FAN_MILESTONES,
  FANS_FROM_TURN,
  HIGH_DIRT,
  INHERIT_TURNS,
  LAST_YEAR_TURN,
  LOW_TURF,
  MAX_STREAK,
  RACE_APTITUDE,
  streakSafe,
  within,
} from './limits.ts';
import { fansFor, knownFans } from './fans.ts';
import { freeTurn } from './rules.ts';
import { styleOf } from './scenario.ts';
import type { AdviceInput, FanMilestone, RaceChoice, EntryChoice } from './types.ts';

const GRADES: readonly Race['grade'][] = ['G1', 'G2', 'G3', 'OP', 'Pre-OP'];

/** 이 시나리오에서 레이스를 고를 수 있는 턴인지. 시나리오를 모르면 모두 된다고 본다 */
export const raceAllowed = (scenarioId: string | null, turn: number): boolean =>
  turn > DEBUT_TURN && turn <= LAST_YEAR_TURN && !within(styleOf(scenarioId)?.noRace ?? [], turn);
const canRace = (i: AdviceInput, turn: number) => raceAllowed(i.scenarioId, turn);

/** 이번 턴의 출주표. 없거나 레이스를 고를 수 없는 턴이면 null */
export function raceEntry(i: AdviceInput): EntryChoice | null {
  const t = freeTurn(i);
  const at = (turn: number) => i.state.entries.find((e) => e.turn === turn);
  const entry = t && at(t.turn);
  if (!entry || !canRace(i, t.turn)) return null;
  const race = i.races?.find((r) => r.id === entry.raceId);
  return {
    kind: 'race',
    why: 'entry',
    raceId: entry.raceId,
    name: race?.nameKo ?? null,
    cost: styleOf(i.scenarioId)?.raceCost ?? null,
    lowEnergy: t.energy != null && t.energy <= FAIL_ENERGY ? t.energy : null,
    ...(race && fansFor(race, knownFans(i)) === 'short' ? { fansShort: race.fansNeeded! } : {}),
    // 바로 앞이 레이스가 아니었음을 알면 이어 나가는 것이 아니다
    streak: streakSafe(t.turn) || i.racesInRow === 0 ? null : at(t.turn - 1) ? 'table' : 'unknown',
    ...inRow(i),
  };
}

/** 바로 앞까지 이어 나간 수. 불이익이 없는 턴이거나 모르거나 0이면 없음 */
const inRow = (i: AdviceInput) =>
  i.racesInRow && i.turn && !streakSafe(i.turn.turn) ? { inRow: i.racesInRow } : {};

/** 이미 충분히 이어 나가, 목표도 출주표도 아닌 레이스는 대안으로만 둘 턴. 모르면 아니다 */
export const ranEnough = (i: AdviceInput): boolean =>
  (inRow(i).inRow ?? 0) >= (styleOf(i.scenarioId)?.maxStreak ?? MAX_STREAK);

/** 그 턴에 열리는, 마장과 거리의 적성이 모두 맞는 레이스(등급 순) */
function fitting(i: AdviceInput, turn: number): Race[] {
  const apt = i.aptitudes;
  if (!apt || !canRace(i, turn)) return [];
  return (i.races ?? [])
    .filter((r) => r.schedule.some((s) => (s.year - 1) * 24 + (s.month - 1) * 2 + s.half === turn))
    .filter((r) => Math.min(apt[r.terrain], apt[distanceType(r.distance)]) >= RACE_APTITUDE)
    .sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade));
}

/** 이번 턴에 나갈 수 있는, 적성에 맞는 레이스(등급 순). 팬 수가 모자란 것이 확실하면 뺀다 */
export const openRaces = (i: AdviceInput): Race[] => {
  const t = freeTurn(i);
  return t ? enterable(i, t.turn) : [];
};
/** 그 턴의 맞는 레이스에서, 지금 팬 수로는 모자란 것이 확실한 것을 뺀 것 */
function enterable(i: AdviceInput, turn: number): Race[] {
  const known = knownFans(i);
  return fitting(i, turn).filter((r) => fansFor(r, known) !== 'short');
}

/** 이번 턴의 맞는 레이스. 없으면 null */
export function raceNow(
  i: AdviceInput,
  why: RaceChoice['why'],
  /** 가장 낮은 등급 */
  lowest: Race['grade'] = 'Pre-OP',
): RaceChoice | null {
  const t = freeTurn(i);
  const races = openRaces(i).filter((r) => GRADES.indexOf(r.grade) <= GRADES.indexOf(lowest));
  const [first] = races;
  if (!first) return null;
  const known = knownFans(i);
  const needs = races.map((r) => (fansFor(r, known) === 'unknown' ? r.fansNeeded! : null));
  return {
    kind: 'race',
    why,
    last: false,
    fansLeft: null,
    milestone: null,
    cost: styleOf(i.scenarioId)?.raceCost ?? null,
    streakRisk: !streakSafe(t!.turn) && i.racesInRow !== 0,
    ...inRow(i),
    terrain: first.terrain,
    distance: distanceType(first.distance),
    names: races.map((r) => r.nameKo),
    ...(needs.some((n) => n != null) ? { needs } : {}),
  };
}

/** 목표의 팬 수가 모자랄 때 */
export function raceForGoal(i: AdviceInput): RaceChoice | null {
  const t = freeTurn(i);
  const race = t?.goal?.status === 'short' ? raceNow(i, 'goal') : null;
  if (!t || !race) return null;
  // 남은 턴을 모르면 이번뿐이라고 하지 않는다
  const later = Array.from(
    { length: Math.max(0, (t.turnsLeft ?? 0) - 1) },
    (_, k) => t.turn + 1 + k,
  );
  // 이번에 나가지 않으면 팬 수가 그대로라, 지금 모자란 뒤의 레이스는 기회로 세지 않는다
  const last = t.turnsLeft != null && !later.some((turn) => enterable(i, turn).length > 0);
  return {
    ...race,
    last,
    ...(last && later.some((turn) => INHERIT_TURNS.includes(turn)) ? { mayGrow: true } : {}),
    fansLeft: t.goal!.fansLeft,
  };
}

/** 다음 팬 수 기준. 아는 팬 수보다 큰 기준만 본다(D421). 그 턴의 레이스까지 세는지는 확인하지 못해, 그 턴에는 다음 것을 말한다 */
function nextMilestone(i: AdviceInput, turn: number): FanMilestone | null {
  const apt = i.aptitudes;
  if (!apt || turn < FANS_FROM_TURN) return null;
  const fans = knownFans(i)?.fans ?? 0;
  const dirt = apt.dirt >= HIGH_DIRT && apt.turf <= LOW_TURF;
  const all = dirt ? DIRT_FAN_MILESTONES : FAN_MILESTONES;
  const next = all.find((m) => m.turn > turn && m.fans > fans) ?? null;
  const director =
    next?.turn === DIRECTOR_TURN && !styleOf(i.scenarioId)?.noDirector
      ? directorBond(i.state.menus)
      : null;
  return next && director ? { ...next, director } : next;
}

/** 팬 수 기준이 남았을 때. 아는 팬 수보다 큰 기준만이고, 팬 수를 모르면 이미 채웠을 수 있다 */
export function raceForFans(i: AdviceInput): RaceChoice | null {
  const milestone = i.turn && nextMilestone(i, i.turn.turn);
  const race = milestone ? raceNow(i, 'fans') : null;
  return race && { ...race, milestone };
}
