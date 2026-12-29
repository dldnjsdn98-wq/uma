/** 목표의 필수·핵심 스킬 가운데 없는 것(RUN-03) */
import type { GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import { gradeSkill } from '../goal/grade.ts';
import type { SkillIndex } from '../skills/index.ts';
import type { OwnedLookup } from './owned.ts';
import type { Coverage, MissingSkill, RunnerContext, RunnerGuide, TriggerNeed } from './types.ts';

type Wanted = { v: SkillValuation; grade: 'required' | 'core'; trigger: boolean };

const has = (v: SkillValuation, code: SkillValuation['reasons'][number]['code']) =>
  v.reasons.some((r) => r.code === code);

type Context = Pick<RunnerContext, 'profile' | 'index' | 'card' | 'guide' | 'guideRequired'>;

/**
 * 이 주자의 필수인지. 공략에서 온 필수 가운데 목표의 주자만 배우는 스킬은 다른 주자의 필수가 아니다(D388):
 * 목표 주자의 고유·진화가 요구하고, 서포트의 힌트·이벤트로도 넣은 주자의 기본·각성·이벤트로도 얻지 못하는 것.
 * 공략에 없는 필수는 사용자가 정한 것이라 그대로 둔다. 넣은 주자의 고유·진화가 요구하면 필수로 남긴다
 */
function requiredFor(
  { profile, index, card, guideRequired }: Context,
  needed: ReadonlySet<string>,
) {
  const fromGuide = new Set(guideRequired);
  const learns = new Set(
    card ? [...card.skills.innate, ...card.skills.awakening, ...card.skills.event] : [],
  );
  const onlyGoalRunner = (v: SkillValuation) => {
    const skill = index.byId(v.skillId);
    return (
      card != null &&
      card.id !== profile.goal.runnerCardId &&
      fromGuide.has(v.skillId) &&
      has(v, 'runner-trigger') &&
      !needed.has(v.skillId) &&
      !learns.has(v.skillId) &&
      !skill?.hintSupports.length &&
      !skill?.eventSupports.length
    );
  };
  return (v: SkillValuation) => has(v, 'required-user') && !onlyGoalRunner(v);
}

/**
 * 이 주자에게 맞춘 등급. 목표의 주자와 다르면 목표 주자의 고유·진화는 빼고,
 * 그 주자 때문에 올라간 스킬은 원래 등급으로 되돌린다.
 */
function gradeFor(
  v: SkillValuation,
  profile: GoalProfile,
  sameRunner: boolean,
  required: boolean,
): SkillGrade {
  if (sameRunner) return v.grade;
  if (has(v, 'runner')) return 'none';
  if (!has(v, 'runner-trigger')) return v.grade;
  return gradeSkill(v, {
    required,
    excluded: has(v, 'excluded'),
    hasGuide: (profile.guide?.skillCount ?? 0) > 0,
    recommended: has(v, 'guide'),
    runnerNeeds: false,
  });
}

/**
 * 다른 공략 목록으로 다시 매긴 등급(T27 ③). 목표의 공략에서 온 순위를 이 목록의 순위로 바꿔 같은 규칙으로 구한다.
 * 목록이 비면 공략이 없는 것으로 보고 계산 가치로 고른다. 이때 대회 추천 스킬은 알 수 없다:
 * 공략을 쓰는 목표의 프로필에는 추천 근거가 남지 않는다
 */
function gradesByGuide(
  { profile, index, card }: Context,
  guide: RunnerGuide,
  needed: ReadonlySet<string>,
  isRequired: (v: SkillValuation) => boolean,
): (v: SkillValuation) => SkillGrade {
  const ranks = new Map(guide.skillIds.map((id, i) => [id, i + 1]));
  // 넣은 주자의 고유·진화는 이미 가진 것이라 목표 주자의 것처럼 얻을 수 있다고 본다
  const own = new Set([...(card?.skills.unique ?? []), ...(card?.skills.evolution ?? [])]);
  const obtainable = (v: SkillValuation) => v.obtainable || own.has(v.skillId);
  const rankable = (v: SkillValuation) => {
    const listed = ranks.has(v.skillId);
    return (
      !has(v, 'excluded') &&
      v.judgement.verdict !== 'banned' &&
      (v.suitable || listed) &&
      (obtainable(v) || isRequired(v) || listed)
    );
  };
  const ordered = profile.skills
    .filter((v) => rankable(v) && !has(v, 'runner') && index.byId(v.skillId)?.localized)
    .sort(
      (a, b) =>
        Number(isRequired(b)) - Number(isRequired(a)) ||
        Number(needed.has(b.skillId)) - Number(needed.has(a.skillId)) ||
        b.score - a.score,
    );
  const coreRanks = new Map(ordered.map((v, i) => [v.skillId, i + 1]));
  return (v) => {
    if (has(v, 'runner')) return 'none';
    const coreRank = coreRanks.get(v.skillId) ?? null;
    return gradeSkill(
      {
        ...v,
        obtainable: obtainable(v),
        guideRank: ranks.get(v.skillId) ?? null,
        rank: rankable(v) ? (v.rank ?? 0) : null,
      },
      {
        required: isRequired(v),
        excluded: has(v, 'excluded'),
        hasGuide: ranks.size > 0,
        recommended: false,
        runnerNeeds: false,
        coreRank,
      },
    );
  };
}

function wantedSkills(ctx: Context, needs: readonly TriggerNeed[]): Wanted[] {
  const { profile, index, card, guide } = ctx;
  const sameRunner = card != null && card.id === profile.goal.runnerCardId;
  const needed = new Set(needs.map((n) => n.skillId));
  const isRequired = requiredFor(ctx, needed);
  const gradeOf = guide
    ? gradesByGuide(ctx, guide, needed, isRequired)
    : (v: SkillValuation) => gradeFor(v, profile, sameRunner, isRequired(v));
  const wanted = profile.skills.flatMap((v) => {
    const trigger = needed.has(v.skillId);
    const base = gradeOf(v);
    const grade = trigger && base !== 'required' ? 'core' : base;
    if (grade !== 'required' && grade !== 'core') return [];
    // 한국에 나오지 않은 스킬은 챙길 수 없다(직접 필수로 정한 것은 남긴다)
    if (grade !== 'required' && !index.byId(v.skillId)?.localized) return [];
    return [{ v, grade, trigger }];
  });
  if (!guide) return wanted;
  // 목표의 순서는 목표 주자의 공략 순서다. 이 목록의 순서로 바꾸고, 목록에 없는 것은 그 뒤에 가치순으로 둔다
  const at = new Map(guide.skillIds.map((id, i) => [id, i]));
  const place = (w: Wanted) => at.get(w.v.skillId) ?? Infinity;
  return wanted.sort((a, b) =>
    place(a) === place(b) ? b.v.score - a.v.score : place(a) - place(b),
  );
}

const order = (s: Pick<MissingSkill, 'trigger' | 'grade'>) =>
  s.trigger ? 0 : s.grade === 'required' ? 1 : 2;

/**
 * 목록과 분모에서 따로 세지 않는 스킬(D402): 같은 이상으로 중요한 상위 스킬이나 진화를 함께 원하는 것.
 * 그것을 챙기면 함께 갖춰지므로 하나로 센다. 고유·진화가 요구하는 스킬은 그 자체가 있어야 해서 따로 센다
 */
function foldedInto(wanted: readonly Wanted[], index: SkillIndex): (w: Wanted) => boolean {
  const orders = new Map(wanted.map((w) => [w.v.skillId, order(w)]));
  const evolutions = new Map<string, string[]>();
  for (const { v } of wanted) {
    const base = index.byId(v.skillId)?.evolvesFrom?.skillId;
    if (base) evolutions.set(base, [...(evolutions.get(base) ?? []), v.skillId]);
  }
  return (w) => {
    const { skillId } = w.v;
    return (
      !w.trigger &&
      [...index.upper(skillId), ...(evolutions.get(skillId) ?? [])].some(
        (id) => (orders.get(id) ?? Infinity) <= order(w),
      )
    );
  };
}

export function missingSkills(
  ctx: Context,
  needs: readonly TriggerNeed[],
  owned: OwnedLookup,
): { missing: MissingSkill[]; coverage: { required: Coverage; core: Coverage } } {
  const { index } = ctx;
  const wanted = wantedSkills(ctx, needs);
  const folded = foldedInto(wanted, index);
  const missing: MissingSkill[] = [];
  /** 가진 것. 한 스킬의 진화 갈래는 하나로 센다 */
  const have = { required: new Set<string>(), core: new Set<string>() };
  const needOwned = new Map(needs.map((n) => [n.skillId, n.owned]));
  const evolvedFrom = (id: string) => index.byId(id)?.evolvesFrom?.skillId;
  for (const w of wanted) {
    const { grade, trigger } = w;
    const { skillId } = w.v;
    const found = trigger
      ? { state: needOwned.get(skillId) ? ('have' as const) : ('absent' as const), lowerId: null }
      : owned.state(skillId);
    if (found.state !== 'have')
      missing.push({ skillId, grade, trigger, ...found, state: found.state });
    else if (!folded(w)) have[grade].add(evolvedFrom(skillId) ?? skillId);
  }
  const byId = new Map(missing.map((s) => [s.skillId, s]));
  const branches = new Set<string>();
  const shown = missing.filter((s) => {
    if (s.trigger) return true;
    // 진화 스킬은 원래 스킬부터 있어야 한다. 원래 스킬도 없으면 그것만, 갈래가 여럿이면 앞의 것만 적는다
    const base = evolvedFrom(s.skillId);
    if (base) {
      if (byId.has(base) || branches.has(base)) return false;
      branches.add(base);
    }
    // 상위와 하위가 모두 없으면 상위만 적는다. 하위가 더 중요한 등급이면 둘 다 둔다
    return !index.upper(s.skillId).some((up) => {
      const higher = byId.get(up);
      return higher != null && order(higher) <= order(s);
    });
  });
  // 분모는 가진 것과 목록에 적은 것의 합이라, 목록에서 하나로 합친 스킬은 한 번만 센다
  const count = (grade: 'required' | 'core'): Coverage => ({
    have: have[grade].size,
    total: have[grade].size + shown.filter((s) => s.grade === grade).length,
  });
  // sort는 순서를 지키므로 같은 등급 안에서는 목표 순위 그대로다
  return {
    missing: shown.sort((a, b) => order(a) - order(b)),
    coverage: { required: count('required'), core: count('core') },
  };
}
