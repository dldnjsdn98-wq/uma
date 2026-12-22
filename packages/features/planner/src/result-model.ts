/** 결과 안의 칸 키를 화면 값으로 바꾸기 */
import { individualIdOf, type TopEntry } from '@uma/domain/lineage';
import {
  buildObjective,
  newTrainingSlots,
  objectivePool,
  type Alternative,
} from '@uma/domain/lineage-search';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { weightsOf } from './model.ts';

/** 결과 칸 키 → 카드·실제 개체 */
export function slotEntry(ctx: PlannerCtx, key: string) {
  const id = individualIdOf(key);
  const individual = id ? ctx.individual(id) : undefined;
  const cardId = individual?.cardId ?? key;
  return { cardId, card: ctx.card(cardId), individual, owned: !!id || ctx.isOwned(cardId) };
}

/** 결과 안의 칸 키 → 후보(목표 점수 재계산·새 육성 목록용) */
export function topOf(ctx: PlannerCtx, a: Alternative): (TopEntry | null)[] {
  return a.slots.map((k) => {
    if (!k) return null;
    const { card, individual } = slotEntry(ctx, k);
    return card ? { card, key: k, ...(individual ? { individual } : {}) } : null;
  });
}

/** 지금 설정의 목적 함수(목표 스킬 확보율을 다시 셈할 때 쓴다) */
export function objectiveOf(ctx: PlannerCtx) {
  const runner = ctx.inputs.runner ?? ctx.cards[0]!;
  return buildObjective({
    weights: weightsOf(ctx.state.settings),
    runner,
    race: ctx.inputs.race,
    output: ctx.inputs.output,
    targets: ctx.inputs.targets,
    isOwned: ctx.isOwned,
    affinity: ctx.affinity,
    pool: objectivePool(
      ctx.cards,
      ctx.state.settings.useIndividuals ? ctx.individuals : [],
      runner,
      ctx.card,
    ),
  });
}
export type Objective = ReturnType<typeof objectiveOf>;

/** 안마다 근거 한 줄(#07): 기대 가치가 큰 목표 스킬 2개와 새로 육성할 수 */
export function reasonOf(ctx: PlannerCtx, objective: Objective, alt: Alternative): string {
  const top = topOf(ctx, alt);
  const skills = alt.objective
    ? objective
        .coverage(top)
        .filter((c) => c.chance > 0)
        .sort((x, y) => y.value * y.chance - x.value * x.chance)
        .slice(0, 2)
        .map((c) => c.name)
    : [];
  return m.result.reason(skills, newTrainingSlots(alt.plan, top).length, alt.score.base);
}
