/** 본육성에서 얻을 수 있어 인자작 덱의 대상에서 빼는 스킬. 덱 화면과 공개 selector가 같은 함수를 쓴다 */
import { acquisition, type AcquireRoute } from '@uma/domain/deck';
import { kinOf } from '@uma/domain/factors';
import { countBonusSkills } from '@uma/domain/support-perf';
import type { SkillDetail, SupportSkillBonus } from '@uma/schema/data';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import type { DeckData } from './data.ts';
import type { DeckState } from './store.ts';

export interface MainContext {
  data: Pick<DeckData, 'catalog' | 'index'>;
  profile: { goal: Pick<Goal, 'runnerCardId'> };
  state: DeckState;
}

/** 본육성(최종 주자 + 본육성 덱)에서 얻는 스킬 경로 */
export function mainRoutes(ctx: MainContext) {
  const { catalog } = ctx.data;
  const supports = ctx.state.mainDeck.flatMap((id) =>
    id ? [catalog.support(id)!].filter(Boolean) : [],
  );
  const runner = ctx.profile.goal.runnerCardId ? catalog.card(ctx.profile.goal.runnerCardId) : null;
  return acquisition(supports, runner);
}

/** 본육성에서 얻는 스킬을 인자작 대상에서 빼는 중인지. 고정 가중치(현행)는 ×0.15로 낮추기만 한다 */
export const skipsMain = (s: Pick<DeckState, 'skipMain' | 'weighting' | 'mainDeck'>): boolean =>
  s.skipMain && s.weighting === 'goal' && s.mainDeck.some(Boolean);

/** 본육성에서 얻을 수 있다고 보는 경로. 고유·진화는 흰 인자와 상관없고, 본체 이벤트는 고르는 데 달려 있어 뺀다 */
const MAIN_KINDS: ReadonlySet<AcquireRoute['kind']> = new Set([
  'hint',
  'event',
  'innate',
  'awakening',
]);

/**
 * 본육성 덱과 최종 주자 본체로 얻을 수 있는 스킬과 그 계열 → 주는 길. 계열은 겹침 판정·[빼기]와 같다(kinOf).
 * 본육성 덱이 비었으면 비어 있다
 */
export function mainKin(ctx: MainContext): Map<string, AcquireRoute[]> {
  const out = new Map<string, AcquireRoute[]>();
  if (!ctx.state.mainDeck.some(Boolean)) return out;
  for (const [id, all] of mainRoutes(ctx)) {
    const routes = all.filter((r) => MAIN_KINDS.has(r.kind));
    if (!routes.length) continue;
    for (const kin of kinOf(id, ctx.data.index)) {
      const had = out.get(kin) ?? [];
      // 한 카드가 ○와 ◎를 같은 방법으로 주면 한 번만 적는다
      const more = routes.filter(
        (r) => !had.some((h) => h.kind === r.kind && h.source === r.source),
      );
      out.set(kin, [...had, ...more]);
    }
  }
  return out;
}

/**
 * 인자작 덱의 대상에서 뺄 스킬(같은 계열 포함). 빼지 않는 설정이면 null.
 * 도감·공략의 필수여도 뺀다. 덱에서 직접 필수로 넣었거나 가계도에서 고른 것만 남긴다
 */
export function skippedByMain(ctx: MainContext): Set<string> | null {
  const { state } = ctx;
  if (!skipsMain(state)) return null;
  const kept = new Set([...state.required, ...(state.plan?.targetSkills ?? [])]);
  return new Set([...mainKin(ctx).keys()].filter((id) => !kept.has(id)));
}

/**
 * 본육성 덱과 최종 주자(기본·각성)로 나올 수 있는 목표의 필수·핵심 스킬 가운데, 카드의 고유 효과가 세는 종류의 수.
 * 세는지 모르는 스킬은 넣지 않으므로 '적어도'다(`countBonusSkills`)
 */
export function mainBonusCount(
  ctx: MainContext & { profile: Pick<GoalProfile, 'skills' | 'index'> },
  skill: SupportSkillBonus['skill'],
  details: ReadonlyMap<string, SkillDetail>,
): number {
  const { skills, index } = ctx.profile;
  const wanted = [...mainRoutes(ctx)].flatMap(([id, routes]) => {
    const grade = skills[index[id] ?? -1]?.grade;
    return (grade === 'required' || grade === 'core') && routes.some((r) => MAIN_KINDS.has(r.kind))
      ? [id]
      : [];
  });
  return countBonusSkills(wanted, skill, ctx.data.index, (id) => details.get(id)).count;
}
