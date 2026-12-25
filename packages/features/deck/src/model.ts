/**
 * 화면용 계산(순수 함수): 데이터 + 목표 프로필 + 저장 상태 + 보유 → 추천 덱·확보 리포트·인자 비교.
 */
import { todayKst, type CardView } from '@uma/data';
import { STATUS_DISCOUNTS } from '@uma/domain/budget';
import { kinOf } from '@uma/domain/factors';
import { isListed } from '@uma/domain/kr-release';
import { krDates } from '@uma/feature-shell/selectors';
import { guideItems, guideTargetsFor, presetMainDeck, type GuideTargets } from '@uma/domain/guides';
import type { GuideDeckPreset } from '@uma/schema/data';
import {
  acquisition,
  deckPicks,
  designFactorDeck,
  eventCardsFor,
  extraCandidates,
  factorBenefit,
  factorEligible,
  guideDeckTargets,
  type AcquireRoute,
  type DeckSearchResult,
  type DesignInput,
  type EventPick,
  type ExtraCandidate,
  type FactorBenefit,
  type FactorDeckResult,
  routeDelta,
  type OwnershipLookup,
  type RouteDelta,
  type RequiredState,
} from '@uma/domain/deck';
import type { GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import type { DeckData, SupportEvents } from './data.ts';
import { RENTAL_SLOT, type DeckEventChoice, type DeckState } from './store.ts';

/** 수완가 스킬 Pt 할인(%): domain/budget의 상태 할인 중 가장 큰 값 */
const SHREWD_DISCOUNT = Math.max(...STATUS_DISCOUNTS);

/** 화면에서 바로 찾을 때 살펴볼 마디 수. 보통 목표는 천 안팎이고, 넘으면 Worker가 끝까지 찾는다(search.ts) */
const SCREEN_BUDGET = 5000;

/** 덱 화면 계산의 입력. 보유·날짜·일정 보정처럼 답을 바꾸는 것이 바뀌면 새 객체를 만든다(useMemo의 의존으로 쓴다) */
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
  /** 카드 id → 이벤트(`eventCards`). 없는 카드는 이벤트 스킬을 모두 얻는다고 본다 */
  events?: SupportEvents['byCard'];
}

export interface Design extends FactorDeckResult {
  /** 덱 대상을 정한 공략(우선순위가 있을 때만). null = 목표 점수 기준 */
  guide: GuideTargets | null;
  trainee: CardView | null;
  /** 가계도 계획의 목표 스킬(있으면) */
  targetSkills: readonly string[];
  extra: readonly ExtraCandidate[];
  /** 덱 카드에서 고를 이벤트 선택지(`deckChoices`) */
  choices: readonly DeckEventChoice[];
  /** 필수(도감 + 덮어쓰기 + 계획). 인자작에서 뺀 스킬은 없다 */
  mustSkills: ReadonlySet<string>;
  bookmarkSkills: ReadonlySet<string>;
  /** 이 목표의 인자작에서 빠진 스킬(목표에서 제외한 스킬, 인자작에서 뺀 스킬과 그 계열) */
  excludedSkills: ReadonlySet<string>;
}

/** 지금 인자작 대상(가계도 계획이 우선) */
export function traineeId(state: DeckState): string | null {
  return state.plan?.cardId ?? state.trainee;
}

const union = (a: Iterable<string>, b: Iterable<string>) => new Set([...a, ...b]);

/** 본육성(최종 주자 + 본육성 덱)에서 얻는 스킬 경로 */
function mainRoutes(ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>) {
  const { catalog } = ctx.data;
  const supports = ctx.state.mainDeck.flatMap((id) =>
    id ? [catalog.support(id)!].filter(Boolean) : [],
  );
  const runner = ctx.profile.goal.runnerCardId ? catalog.card(ctx.profile.goal.runnerCardId) : null;
  return acquisition(supports, runner);
}

/** 저장한 이벤트 선택지 중 사용자가 정한 것: 카드 → 이벤트 → 선택지 */
const decidedChoices = ({ eventChoices }: DeckState) => {
  const out = new Map<string, Map<string, number>>();
  for (const c of eventChoices)
    if (!c.auto) out.set(c.cardId, (out.get(c.cardId) ?? new Map()).set(c.eventId, c.choiceIndex));
  return out;
};

/** 설계 입력과, 화면이 함께 쓰는 값 */
function designInput(ctx: DesignContext) {
  const { data, state, profile } = ctx;
  const id = traineeId(state);
  const trainee = id ? (data.catalog.card(id) ?? null) : null;
  const visible = new Set(
    data.catalog.supports
      .filter((s) =>
        // 출시·출시(추정) + 보유로 등록한 SSR(보유 selector와 같은 규칙, DOM-08)
        isListed(krDates(s.dates), {
          includeUpcoming: ctx.includeUpcoming,
          today: ctx.today ?? todayKst(),
          owned: s.rarity === 3 && ctx.ownership.supportLB(s.id) !== undefined,
        }),
      )
      .map((s) => s.id),
  );
  const direct = new Set(state.required);
  const required = union(ctx.skillRequired, direct);
  const bookmarked = union(ctx.skillBookmarks, state.bookmarked);
  // 직접 뺀 것이라 필수·북마크·계획보다 앞선다. 인자작 덱에서만 빠진다(FAC-12).
  // ○를 빼도 ◎가 대상으로 남지 않게 겹침 판정과 같은 기준의 계열을 함께 뺀다. 예전 전역 제외는 그 id만 뺀다
  // 목표에서 제외한 스킬도 빼되, 인자작 덱에서 직접 필수로 넣었으면 둔다(D265)
  const excluded = new Set([
    ...profile.adjustments.excluded.filter((x) => !direct.has(x)),
    ...state.excluded,
    ...(state.factorExcluded[profile.goal.id] ?? []).flatMap((x) => kinOf(x, data.index)),
  ]);
  const targetSkills = state.plan && state.plan.cardId === id ? state.plan.targetSkills : [];
  const main = mainRoutes(ctx);
  // profile을 넘기면 공략의 분류(초반 가속·회복)를 실제 스킬로 펼친다
  const found = guideTargetsFor(data.guides, profile.goal, { profile });
  // 우선순위 중 덱 대상으로 남는 스킬이 하나도 없으면 목표 점수 기준을 쓴다
  const guide =
    found &&
    guideDeckTargets(found.prioritizedSkillIds, profile, data.index, factorEligible(data.index), {
      excluded,
      direct,
    }).length
      ? found
      : null;
  const input: DesignInput = {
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
    excluded,
    direct,
    targetSkills,
    weighting: state.weighting,
    discount: state.shrewd ? SHREWD_DISCOUNT : 0,
    guidePriority: guide?.prioritizedSkillIds,
    search: {
      weights: state.weights,
      fixed: state.locked.flatMap((cardId, i) =>
        cardId ? [i === RENTAL_SLOT ? { cardId, rental: true } : { cardId, slot: i }] : [],
      ),
      budget: SCREEN_BUDGET,
    },
    events: ctx.events,
    decided: decidedChoices(state),
  };
  return { input, guide, trainee, targetSkills, required, bookmarked, excluded };
}

/** 추천 덱을 찾기 전에 이벤트 선택지를 읽어야 하는 카드 */
export const eventCards = (ctx: DesignContext) =>
  eventCardsFor(designInput(ctx).input, ctx.profile);

/** 덱에 든 카드 중 고를 선택지를 아직 읽지 않은 카드 */
export const pickCards = ({ data, events }: DesignContext, { slots }: Pick<Design, 'slots'>) =>
  slots.flatMap((row) => {
    if (!row || events?.has(row.cardId)) return [];
    const byEvent = [...row.gains.filter((g) => g.route === 'event').map((g) => g.skillId)];
    const card = data.catalog.support(row.cardId)!;
    byEvent.push(...row.overlap.filter((id) => !card.hintSkills.includes(id)));
    return byEvent.length ? [row.cardId] : [];
  });

/** `found`는 Worker가 끝까지 찾은 덱(`search.ts`) */
export function computeDesign(ctx: DesignContext, found?: DeckSearchResult): Design {
  const { input, guide, trainee, targetSkills, required, bookmarked, excluded } = designInput(ctx);
  const result = designFactorDeck(input, ctx.profile, found);
  return {
    ...result,
    guide,
    trainee,
    targetSkills,
    mustSkills: new Set([...required, ...targetSkills].filter((x) => !excluded.has(x))),
    bookmarkSkills: bookmarked,
    excludedSkills: excluded,
    choices: deckChoices(ctx, result, ctx.events ?? new Map()),
    extra: extraCandidates(result, result.candidates, result.skills, {
      traineeCharacterId: trainee?.characterId ?? null,
    }),
  };
}

/** 보유했지만 돌파를 입력하지 않은 SSR(계산은 0돌로 한다) */
export const isUnsetLimitBreak = ({ ownership }: Pick<DesignContext, 'ownership'>, id: string) =>
  ownership.hasSupport(id) && ownership.supportLB(id) === null;

/** 덱에서 미입력(0돌)으로 계산한 카드인지. 풀돌 기준이거나 대여 칸이면 입력과 상관없이 풀돌로 계산한다 */
export const isUnsetInDeck = (
  ctx: Pick<DesignContext, 'ownership' | 'state'>,
  card: { cardId: string; rental: boolean },
) => ctx.state.basis === 'mine' && !card.rental && isUnsetLimitBreak(ctx, card.cardId);

/** 고를 선택지를 저장 모양으로. 고르지 않아도 나오는 단계는 스킬을 줄 때만 남긴다 */
export const choicesOf = (cardId: string, picks: readonly EventPick[]): DeckEventChoice[] =>
  picks
    .filter((p) => p.kind === 'choice' || p.skills.length > 0)
    .map((p) => ({
      cardId,
      eventId: p.eventId,
      choiceIndex: p.choiceIndex,
      skillIds: p.skills.map((x) => x.skillId),
      ...(p.kind !== 'choice' && { auto: true }),
    }));

/** 보이는 덱에서 고를 이벤트 선택지: 고정한 카드에서 정해 둔 것 + 추천이 센 스킬을 얻는 것 */
export function deckChoices(
  { data, state }: Pick<DesignContext, 'data' | 'state'>,
  { slots }: Pick<Design, 'slots'>,
  events: SupportEvents['byCard'],
): DeckEventChoice[] {
  const saved = state.eventChoices;
  const picks = deckPicks(slots, data.catalog.supports, events, decidedChoices(state));
  const known = new Set(saved.map((c) => `${c.cardId}/${c.eventId}`));
  return [
    ...saved,
    ...[...picks]
      .flatMap(([id, list]) => choicesOf(id, list))
      .filter((c) => !known.has(`${c.cardId}/${c.eventId}`)),
  ];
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
  /** 필수인데 덱으로 챙길 수 없는 이유(DECK-07 상태 중 금지·불일치·고유·계승·상위) */
  conflict: Extract<RequiredState, 'banned' | 'mismatch' | 'unique' | 'parent' | 'upper'> | null;
  /** 시나리오 전용 등 구입·인자 밖 경로 */
  scenario: boolean;
}

/**
 * 인자 비교 범위(DECK-10): 추천 후보(기본) / 모든 스킬 / 필수 지정(충돌 포함) / 별도 획득 경로
 */
export type CompareScope = 'priority' | 'all' | 'required' | 'special';
export const COMPARE_SCOPES: readonly CompareScope[] = ['priority', 'all', 'required', 'special'];

/** 서포트 힌트·이벤트가 아닌 경로(육성 카드 본체) */
const BODY_KINDS: ReadonlySet<AcquireRoute['kind']> = new Set([
  'innate',
  'awakening',
  'unique',
  'evolution',
  'cardEvent',
]);
const CONFLICTS = new Set(['banned', 'mismatch', 'unique', 'parent', 'upper']);

const BENEFIT_ORDER: Record<FactorBenefit, number> = {
  priority: 0,
  'main-dup': 1,
  fixed: 2,
  'no-route': 3,
};
const GRADE_ORDER: Record<SkillGrade, number> = { required: 0, core: 1, nice: 2, none: 3 };

/**
 * 인자 비교(DECK-10): 스킬마다 인자작 경로·본육성 경로·이득.
 * - priority: 덱 대상(가치가 있거나 필수) / all: 적합한 흰 인자 대상 전체
 * - required: 필수 지정 전부(금지·조건 불일치·고유·상위 같은 충돌도 포함, 흰 인자 대상이 아니어도)
 * - special: 서포트 카드가 아닌 경로(인자작 대상·최종 주자 본체, 시나리오 전용)가 있는 적합 스킬
 */
export function compareRows(
  ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>,
  design: Pick<
    Design,
    'slots' | 'trainee' | 'mustSkills' | 'bookmarkSkills' | 'targets' | 'requiredStatus'
  >,
  scope: CompareScope,
): CompareRow[] {
  const { catalog, index } = ctx.data;
  const eligible = factorEligible(index);
  const rows = new Map(design.slots.flatMap((r) => (r ? [[r.cardId, r] as const] : [])));
  const targets = new Map(design.targets.map((t) => [t.id, t]));
  /** 덱에서 고를 선택지로는 받지 못하는 목표 스킬 */
  const missed = (cardId: string, id: string) => {
    const row = rows.get(cardId)!;
    return targets.has(id) && !row.overlap.includes(id) && !row.gains.some((g) => g.skillId === id);
  };
  const factor = acquisition(
    [...rows.keys()].flatMap((cardId) => {
      const card = catalog.support(cardId);
      return card
        ? [{ ...card, eventSkills: card.eventSkills.filter((id) => !missed(cardId, id)) }]
        : [];
    }),
    design.trainee,
  );
  const main = mainRoutes(ctx);
  const required = new Map(design.requiredStatus.map((r) => [r.skillId, r.state]));
  const gradeOf = (id: string): SkillGrade => {
    const t = targets.get(id);
    if (required.has(id)) return 'required';
    return !t ? 'none' : t.must ? 'required' : t.core ? 'core' : t.value > 0 ? 'nice' : 'none';
  };
  const scenarioOnly = (v: SkillValuation) => v.reasons.some((r) => r.code === 'scenario');
  const bodyRoute = (id: string) =>
    [...(factor.get(id) ?? []), ...(main.get(id) ?? [])].some((r) => BODY_KINDS.has(r.kind));
  const pick = (v: SkillValuation): boolean => {
    switch (scope) {
      case 'required':
        return required.has(v.skillId);
      case 'special':
        return v.suitable && (bodyRoute(v.skillId) || scenarioOnly(v));
      case 'all':
        return v.suitable && eligible(v.skillId);
      default:
        return v.suitable && eligible(v.skillId) && targets.has(v.skillId);
    }
  };
  return ctx.profile.skills
    .filter(pick)
    .map((v) => {
      const state = required.get(v.skillId);
      return {
        skillId: v.skillId,
        valuation: v,
        grade: gradeOf(v.skillId),
        benefit: factorBenefit(v.skillId, factor, main, index),
        factor: factor.get(v.skillId) ?? [],
        main: main.get(v.skillId) ?? [],
        required: design.mustSkills.has(v.skillId) || required.has(v.skillId),
        bookmarked: design.bookmarkSkills.has(v.skillId),
        conflict: state && CONFLICTS.has(state) ? (state as CompareRow['conflict']) : null,
        scenario: scenarioOnly(v),
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.conflict) - Number(!!a.conflict) ||
        BENEFIT_ORDER[a.benefit] - BENEFIT_ORDER[b.benefit] ||
        GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] ||
        b.valuation.score - a.valuation.score ||
        a.skillId.localeCompare(b.skillId),
    );
}

// ─── 본육성 덱(DECK-05) ───────────────────────────────

export interface ObtainableRow {
  skillId: string;
  routes: readonly AcquireRoute[];
  /** 목표 평가(없으면 목표 밖 스킬) */
  valuation: SkillValuation | null;
}

/** 본육성(최종 주자 본체 + 본육성 덱)에서 얻는 스킬. 적합한 것 → 목표 점수 순 */
export function obtainableRows(
  ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>,
): ObtainableRow[] {
  const at = ctx.profile.index;
  return [...mainRoutes(ctx)]
    .map(([skillId, routes]) => ({
      skillId,
      routes,
      valuation: at[skillId] != null ? ctx.profile.skills[at[skillId]]! : null,
    }))
    .sort(
      (a, b) =>
        Number(!!b.valuation?.suitable) - Number(!!a.valuation?.suitable) ||
        (b.valuation?.score ?? 0) - (a.valuation?.score ?? 0) ||
        a.skillId.localeCompare(b.skillId),
    );
}

export interface MainPreset {
  preset: GuideDeckPreset;
  guideKey: string;
  /** 주자 공략에서 온 편성이면 주자 카드 id */
  runnerCardId: string | null;
}

/**
 * 목표에 맞는 공략(같은 대회·각질)의 본육성 편성. 목표 주자 공략 → 주자 한정 없는 공략 → 다른 주자 공략 순, 같은 id는 한 번
 */
export function mainPresets(ctx: Pick<DesignContext, 'data' | 'profile'>): MainPreset[] {
  const goal = ctx.profile.goal;
  if (goal.target.kind !== 'competition') return [];
  const eventId = goal.target.competitionId;
  const items = guideItems(ctx.data.guides.filter((g) => g.eventId === eventId)).filter(
    (i) => i.group.pace === goal.pace,
  );
  const runner = goal.runnerCardId;
  const ordered = [
    ...items.filter((i) => runner != null && i.runner?.cardId === runner),
    ...items.filter((i) => i.runner == null),
    ...items.filter((i) => i.runner != null && i.runner.cardId !== runner),
  ];
  const seen = new Set<string>();
  const out: MainPreset[] = [];
  for (const i of ordered)
    for (const preset of i.presets)
      if (preset.purpose === 'main' && !seen.has(`${i.guide.key}:${preset.id}`)) {
        seen.add(`${i.guide.key}:${preset.id}`);
        out.push({ preset, guideKey: i.guide.key, runnerCardId: i.runner?.cardId ?? null });
      }
  return out;
}

export interface PresetComparison extends MainPreset {
  /** [이 편성 적용]으로 넣을 6칸과 넣지 못하는 미보유 카드 */
  slots: (string | null)[];
  missing: string[];
  delta: RouteDelta;
}

/** 공략 편성마다 지금 본육성 덱 대비 획득 경로 증감(목표에 적합한 스킬, 점수 순 12개) */
export function comparePresets(ctx: DesignContext): PresetComparison[] {
  const { catalog } = ctx.data;
  const runner = ctx.profile.goal.runnerCardId ? catalog.card(ctx.profile.goal.runnerCardId) : null;
  const current = mainRoutes(ctx);
  const at = ctx.profile.index;
  const val = (id: string) => (at[id] != null ? ctx.profile.skills[at[id]]! : null);
  const owned = (id: string) => ctx.ownership.hasSupport(id);
  return mainPresets(ctx).map((p) => {
    const supports = p.preset.cards.flatMap((id) => [catalog.support(id)!].filter(Boolean));
    const next = acquisition(supports, runner);
    const { slots, missing } = presetMainDeck(p.preset, owned);
    return {
      ...p,
      slots,
      missing,
      delta: routeDelta(
        current,
        next,
        (id) => !!val(id)?.suitable,
        (id) => -(val(id)?.score ?? 0),
      ),
    };
  });
}
