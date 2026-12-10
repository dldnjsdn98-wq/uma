/**
 * 목표 프로필 → 인자 평가 컨텍스트. 스킬 판정은 프로필에 계산된 값을 먼저 쓰고(목표 화면과 같은 결과),
 * 프로필에 없는 스킬만 같은 레이스로 다시 판정한다.
 */
import type { GoalProfile } from '@uma/schema/goal';
import { judgeSkill, type SkillJudgement } from '../conditions/index.ts';
import { conditionStyle, raceContext, type Pace } from '../race/index.ts';
import type { FactorContext } from './evaluate.ts';

/** 목표 없음: 모든 조건 미확인 */
export const NO_GOAL_CONTEXT: FactorContext = { race: null, style: null, judge: () => null };

export function factorContextFromProfile(profile: GoalProfile | null): FactorContext {
  if (!profile) return NO_GOAL_CONTEXT;
  const r = profile.race;
  const pace: Pace =
    profile.goal.pace === 'escape' ? 'escape' : (Number(profile.goal.pace) as Pace);
  const race = raceContext({
    ground: r.ground,
    distance: r.distance,
    trackId: r.trackId,
    turn: r.turn,
    season: r.season,
    weather: r.weather,
    condition: r.condition,
    banned: r.banned,
    banPolicy: r.banPolicy,
  });
  return {
    race: {
      ground: r.ground || null,
      distance: r.distance || null,
      trackId: r.trackId,
      trackName: profile.course.trackName,
      turn: r.turn,
      season: r.season,
      weather: r.weather,
      condition: r.condition,
      // 레이스·직접 입력 목표는 사용자가 정한 조건이라 확정으로 본다
      status: r.competitionId ? r.status : 'confirmed',
    },
    style: conditionStyle(pace),
    judge: (skill) => {
      const v = profile.skills[profile.index[skill.id] ?? -1];
      if (v) return v.judgement as SkillJudgement;
      return judgeSkill(skill, race, pace);
    },
  };
}
