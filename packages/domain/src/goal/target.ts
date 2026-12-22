/** 목표 대상(대회·레이스·직접 입력) → 레이스 값(GOAL-01) */
import type { Competition, Course } from '@uma/schema/data';
import type { GoalProfile, GoalTarget } from '@uma/schema/goal';
import { customRace, raceContext, type RaceContext } from '../race/index.ts';

export interface ResolvedRace {
  context: RaceContext;
  profile: GoalProfile['race'];
  competition: Competition | null;
  /** 코스 데이터를 찾을 열쇠 */
  courseKey: string | null;
}

type TargetOf<K extends GoalTarget['kind']> = Extract<GoalTarget, { kind: K }>;

function resolveCompetition(c: Competition): ResolvedRace {
  return {
    context: raceContext(c),
    competition: c,
    courseKey: c.courseKey,
    profile: {
      name: c.name,
      competitionId: c.id,
      status: c.status,
      startKr: c.dates.krDate ?? c.dates.krEstimated ?? null,
      endKr: c.endKr,
      ground: c.ground,
      distance: c.distance,
      trackId: c.trackId,
      turn: c.turn || null,
      season: c.season || null,
      weather: c.weather || null,
      condition: c.condition || null,
      banned: c.banned,
      banPolicy: c.banPolicy,
    },
  };
}

function resolveRace(
  target: TargetOf<'race'>,
  course: Course,
  raceName: string | null,
): ResolvedRace {
  const fields = {
    ground: course.terrain,
    distance: course.length,
    trackId: course.trackId,
    turn: course.turn,
    season: target.season,
    weather: target.weather,
    condition: target.condition,
    banned: [],
  };
  return {
    context: customRace(fields),
    competition: null,
    courseKey: course.courseKey,
    profile: {
      name: raceName ?? `${course.trackName} ${course.length}m`,
      competitionId: null,
      status: null,
      startKr: null,
      endKr: null,
      ...fields,
      turn: fields.turn || null,
      season: fields.season || null,
      weather: fields.weather || null,
      condition: fields.condition || null,
      banPolicy: null,
    },
  };
}

function resolveCustom(
  t: TargetOf<'custom'>,
  course: Course | null,
  trackName: string | null,
): ResolvedRace {
  const trackId = t.trackId ? String(t.trackId) : null;
  return {
    context: customRace({ ...t, trackId }),
    competition: null,
    courseKey: course?.courseKey ?? null,
    profile: {
      name: `${trackName ?? course?.trackName ?? ''} ${t.distance}m`.trim(),
      competitionId: null,
      status: null,
      startKr: null,
      endKr: null,
      ground: t.ground,
      distance: t.distance,
      trackId,
      turn: t.turn || null,
      season: t.season || null,
      weather: t.weather || null,
      condition: t.condition || null,
      banned: t.banned,
      banPolicy: null,
    },
  };
}

/** 목표 대상 → 레이스 값. 대회를 못 찾거나 레이스의 코스가 없으면 null */
export function resolveTarget(
  target: GoalTarget,
  competitions: readonly Competition[],
  course: Course | null,
  trackName: string | null = null,
  raceName: string | null = null,
): ResolvedRace | null {
  if (target.kind === 'competition') {
    const c = competitions.find((x) => x.id === target.competitionId);
    return c ? resolveCompetition(c) : null;
  }
  if (target.kind === 'race') return course ? resolveRace(target, course, raceName) : null;
  return resolveCustom(target, course, trackName);
}

/** 목표가 쓰는 코스 키(대회·레이스). 직접 입력은 호출 쪽이 경기장·거리로 찾는다 */
export function targetCourseKey(
  target: GoalTarget,
  competitions: readonly Competition[],
): string | null {
  if (target.kind === 'competition')
    return competitions.find((c) => c.id === target.competitionId)?.courseKey ?? null;
  if (target.kind === 'race') return target.courseKey;
  return null;
}
