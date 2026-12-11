/**
 * 화면용 계산(순수 함수): 데이터 + 목표 프로필 + 저장 상태 + 보유 → 추천 덱·확보 리포트·인자 비교.
 */
import type { CardView, SupportView } from '@uma/data';
import { STATUS_DISCOUNTS } from '@uma/domain/budget';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import {
  acquisition,
  designFactorDeck,
  extraCandidates,
  factorBenefit,
  factorEligible,
  priorityTargets,
  type AcquireRoute,
  type ExtraCandidate,
  type FactorBenefit,
  type FactorDeckResult,
  type OwnershipLookup,
} from '@uma/domain/deck';
import type { GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import type { DeckData } from './data.ts';

/** 수완가 스킬 Pt 할인(%): domain/budget의 상태 할인 중 가장 큰 값 */
export const SHREWD_DISCOUNT = Math.max(...STATUS_DISCOUNTS);
import type { DeckState } from './store.ts';

export interface DesignContext {
  data: DeckData;
  profile: GoalProfile;
  state: DeckState;
  ownership: OwnershipLookup;
  /** 미출시 카드 포함(설정) */
  includeUpcoming: boolean;
  today?: string;
  /** 스킬 도감의 필수·북마크 */
  skillRequired: ReadonlySet<string>;
  skillBookmarks: ReadonlySet<string>;
}

export interface Design extends FactorDeckResult {
  /** 덱 대상을 정한 공략(우선순위가 있을 때만). null = 목표 점수 기준 */
  guide: GuideTargets | null;
  trainee: CardView | null;
  /** 가계도 계획의 목표 스킬(있으면) */
  targetSkills: readonly string[];
  extra: readonly ExtraCandidate[];
  /** 필수(도감 + 덮어쓰기 + 계획) */
  mustSkills: ReadonlySet<string>;
  bookmarkSkills: ReadonlySet<string>;
}

/** 지금 인자작 대상(가계도 계획이 우선) */
export function traineeId(state: DeckState): string | null {
  return state.plan?.cardId ?? state.trainee;
}

const union = (a: Iterable<string>, b: Iterable<string>) => new Set([...a, ...b]);

/** 본육성(최종 주자 + 본육성 덱)에서 얻는 스킬 경로 */
export function mainRoutes(ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>) {
  const { catalog } = ctx.data;
  const supports = ctx.state.mainDeck.flatMap((id) =>
    id ? [catalog.support(id)!].filter(Boolean) : [],
  );
  const runner = ctx.profile.goal.runnerCardId ? catalog.card(ctx.profile.goal.runnerCardId) : null;
  return acquisition(supports, runner);
}

export function computeDesign(ctx: DesignContext): Design {
  const { data, state, profile } = ctx;
  const id = traineeId(state);
  const trainee = id ? (data.catalog.card(id) ?? null) : null;
  const visible = new Set(
    data.catalog
      .visibleSupports({ includeUpcoming: ctx.includeUpcoming, today: ctx.today })
      .map((s) => s.id),
  );
  const required = union(ctx.skillRequired, state.required);
  const bookmarked = union(ctx.skillBookmarks, state.bookmarked);
  const targetSkills = state.plan && state.plan.cardId === id ? state.plan.targetSkills : [];
  const main = mainRoutes(ctx);
  // profile을 넘기면 공략의 분류(초반 가속·회복)를 실제 스킬로 펼친다
  const found = guideTargetsFor(data.guides, profile.goal, { profile });
  // 우선순위 중 흰 인자로 남길 수 있는 스킬이 하나도 없으면 목표 점수 기준을 쓴다
  const guide =
    found &&
    priorityTargets(found.prioritizedSkillIds, data.index, factorEligible(data.index)).length
      ? found
      : null;
  const result = designFactorDeck(
    {
      supports: data.catalog.supports,
      performance: data.performance,
      ownership: ctx.ownership,
      basis: state.basis,
      includeLowerRarity: state.includeLowerRarity,
      allowed: (sid) => visible.has(sid),
      index: data.index,
      trainee: trainee ? { characterId: trainee.characterId, innate: trainee.skills.innate } : null,
      mainSkills: new Set(main.keys()),
      required,
      bookmarked,
      excluded: new Set(state.excluded),
      targetSkills,
      weighting: state.weighting,
      discount: state.shrewd ? SHREWD_DISCOUNT : 0,
      guidePriority: guide?.prioritizedSkillIds,
      search: {
        weights: state.weights,
        fixed: state.locked.flatMap((cardId, i) => (cardId ? [{ cardId, rental: i === 5 }] : [])),
      },
    },
    profile,
  );
  return {
    ...result,
    guide,
    trainee,
    targetSkills,
    mustSkills: new Set([...required, ...targetSkills]),
    bookmarkSkills: bookmarked,
    extra: extraCandidates(result, result.candidates, result.skills, {
      traineeCharacterId: trainee?.characterId ?? null,
    }),
  };
}

/** 덱 카드 id(빈칸 제외) */
export const deckCardIds = (d: Pick<Design, 'slots'>) =>
  d.slots.flatMap((s) => (s ? [s.cardId] : []));

export interface CompareRow {
  skillId: string;
  valuation: SkillValuation;
  /** 덱 기준 등급: 필수 / 핵심(흰 인자 대상 안 상위) / 있으면 좋음 / 불필요 */
  grade: SkillGrade;
  benefit: FactorBenefit;
  factor: readonly AcquireRoute[];
  main: readonly AcquireRoute[];
  required: boolean;
  bookmarked: boolean;
}

const BENEFIT_ORDER: Record<FactorBenefit, number> = {
  priority: 0,
  'main-dup': 1,
  fixed: 2,
  'no-route': 3,
};
const GRADE_ORDER: Record<SkillGrade, number> = { required: 0, core: 1, nice: 2, none: 3 };

/**
 * 인자 비교(DECK-10): 목표에 맞는 흰 인자 후보 스킬마다 인자작 경로·본육성 경로·이득.
 * scope: 추천 후보(덱 대상 = 가치가 있거나 필수) / 전체(적합한 흰 인자 대상)
 */
export function compareRows(
  ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>,
  design: Pick<Design, 'slots' | 'trainee' | 'mustSkills' | 'bookmarkSkills' | 'targets'>,
  scope: 'priority' | 'all',
): CompareRow[] {
  const { catalog, index } = ctx.data;
  const eligible = factorEligible(index);
  const factor = acquisition(
    deckCardIds(design).flatMap((id) => [catalog.support(id)!].filter(Boolean)),
    design.trainee,
  );
  const main = mainRoutes(ctx);
  const targets = new Map(design.targets.map((t) => [t.id, t]));
  const gradeOf = (id: string): SkillGrade => {
    const t = targets.get(id);
    return !t ? 'none' : t.must ? 'required' : t.core ? 'core' : t.value > 0 ? 'nice' : 'none';
  };
  return ctx.profile.skills
    .filter((v) => v.suitable && eligible(v.skillId))
    .filter((v) => scope === 'all' || targets.has(v.skillId))
    .map((v) => ({
      skillId: v.skillId,
      valuation: v,
      grade: gradeOf(v.skillId),
      benefit: factorBenefit(v.skillId, factor, main, index),
      factor: factor.get(v.skillId) ?? [],
      main: main.get(v.skillId) ?? [],
      required: design.mustSkills.has(v.skillId),
      bookmarked: design.bookmarkSkills.has(v.skillId),
    }))
    .sort(
      (a, b) =>
        BENEFIT_ORDER[a.benefit] - BENEFIT_ORDER[b.benefit] ||
        GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] ||
        b.valuation.score - a.valuation.score ||
        a.skillId.localeCompare(b.skillId),
    );
}

/** 서포트 선택기 옵션 이름 */
export const supportLabel = (s: SupportView) => s.display.label;
