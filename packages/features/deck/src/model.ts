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
  deckTargets,
  designFactorDeck,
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
  rowSkills,
  type OwnershipLookup,
  type RouteDelta,
  type RequiredState,
} from '@uma/domain/deck';
import type { GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import type { DeckData, SupportEvents } from './data.ts';
import { RENTAL_SLOT, traineeId, type DeckEventChoice, type DeckState } from './store.ts';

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
}

export interface Design extends FactorDeckResult {
  /** 덱 대상을 정한 공략(우선순위가 있을 때만). null = 목표 점수 기준 */
  guide: GuideTargets | null;
  trainee: CardView | null;
  /** 가계도 계획의 목표 스킬(있으면) */
  targetSkills: readonly string[];
  extra: readonly ExtraCandidate[];
  /** 덱 카드에서 고를 이벤트 선택지. 이벤트를 읽기 전에는 고정한 카드에서 정해 둔 것뿐이다(`deckChoices`) */
  choices: readonly DeckEventChoice[];
  /** 필수(도감 + 덮어쓰기 + 계획). 인자작에서 뺀 스킬은 없다 */
  mustSkills: ReadonlySet<string>;
  bookmarkSkills: ReadonlySet<string>;
  /** 이 목표의 인자작에서 빠진 스킬(목표에서 제외한 스킬, 인자작에서 뺀 스킬과 그 계열, 본육성에서 얻는 스킬) */
  excludedSkills: ReadonlySet<string>;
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
export function mainKin(
  ctx: Pick<DesignContext, 'data' | 'profile' | 'state'>,
): Map<string, AcquireRoute[]> {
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

/** 정해 둔 선택지가 주는 스킬: 카드 → 스킬 */
const skillsByCard = (choices: readonly DeckEventChoice[]) => {
  const out = new Map<string, string[]>();
  for (const c of choices) out.set(c.cardId, [...(out.get(c.cardId) ?? []), ...c.skillIds]);
  return out;
};

/** 칸마다 정한 카드 → 탐색의 고정 카드 */
const fixedSlots = (slots: readonly (string | null)[]) =>
  slots.flatMap((cardId, i) =>
    cardId ? [i === RENTAL_SLOT ? { cardId, rental: true } : { cardId, slot: i }] : [],
  );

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
  // 본육성에서 얻는 스킬은 도감·공략의 필수여도 뺀다. 덱에서 직접 필수로 넣었거나 가계도에서 고른 것만 남긴다
  if (skipsMain(state))
    for (const x of mainKin(ctx).keys())
      if (!direct.has(x) && !targetSkills.includes(x)) excluded.add(x);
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
      fixed: fixedSlots(state.locked),
      budget: SCREEN_BUDGET,
    },
    skillOptions: data.skillOptions,
    chosenSkills: skillsByCard(state.eventChoices),
  };
  return { input, guide, trainee, targetSkills, required, bookmarked, excluded };
}

export interface MainOverlap {
  skillId: string;
  /** 본육성에서 얻는 길(같은 계열 포함) */
  routes: readonly AcquireRoute[];
}

/** 본육성에서 얻을 수 있어 뺀 스킬: 빼지 않았으면 덱 대상이나 필수였을 것만 */
export function mainOverlap(ctx: DesignContext): MainOverlap[] {
  if (!skipsMain(ctx.state)) return [];
  const { input } = designInput({ ...ctx, state: { ...ctx.state, skipMain: false } });
  const dropped = designInput(ctx).excluded;
  const kin = mainKin(ctx);
  const wanted = [
    ...deckTargets(input, ctx.profile).flatMap((t) => (t.core ? [t.id] : [])),
    ...input.required!,
    ...ctx.profile.skills.flatMap((v) => (v.grade === 'required' ? [v.skillId] : [])),
  ];
  return [...new Set(wanted)].flatMap((skillId) => {
    const routes = kin.get(skillId);
    return routes && dropped.has(skillId) && !input.excluded!.has(skillId)
      ? [{ skillId, routes }]
      : [];
  });
}

/** 덱에 든 카드 중 고를 이벤트 선택지가 있는 카드 */
export const pickCards = (
  { data }: Pick<DesignContext, 'data'>,
  { slots }: Pick<Design, 'slots'>,
) =>
  slots.flatMap((row) => {
    const card = row && data.catalog.support(row.cardId);
    return card && rowSkills(row).some((id) => !card.hintSkills.includes(id)) ? [card.id] : [];
  });

/** `found`는 Worker가 끝까지 찾은 덱(`search.ts`) */
export function computeDesign(ctx: DesignContext, found?: DeckSearchResult): Design {
  const made = designInput(ctx);
  return toDesign(ctx, made, designFactorDeck(made.input, ctx.profile, found));
}

/** 카드를 모두 정한 덱(다른 추천, 고른 덱). 빈칸은 채우지 않는다 */
export interface FixedDeck {
  slots: readonly (string | null)[];
  /** 카드 → 이 덱에서 세는 스킬. 이벤트 선택지가 갈리는 카드를 어느 쪽으로 쓸지 정한다 */
  skills: ReadonlyMap<string, readonly string[]>;
}

export function designOf(ctx: DesignContext, { slots, skills }: FixedDeck): Design {
  const made = designInput(ctx);
  // 고정한 카드에서 정해 둔 선택지는 추천을 찾을 때와 똑같이 지킨다(D341)
  const chosenSkills = new Map(made.input.chosenSkills);
  for (const [id, list] of skills) chosenSkills.set(id, [...(chosenSkills.get(id) ?? []), ...list]);
  const input: DesignInput = {
    ...made.input,
    chosenSkills,
    search: { ...made.input.search, fixed: fixedSlots(slots), fill: false },
  };
  const result = designFactorDeck(input, ctx.profile);
  const design = toDesign(ctx, made, {
    ...result,
    // 직접 고정한 카드만 '고정'이다. 나머지는 추천과 같은 이유를 붙인다
    slots: result.slots.map(
      (row) =>
        row &&
        (ctx.state.locked.includes(row.cardId)
          ? row
          : {
              ...row,
              reason: row.gains.some((g) => g.must)
                ? 'must'
                : row.gains.length
                  ? 'fresh'
                  : 'performance',
            }),
    ),
  });
  return design;
}

/** 고른 덱에서 쓸 수 없게 된 카드 */
export function lostCards(
  { data }: Pick<DesignContext, 'data'>,
  { candidates, trainee }: Pick<Design, 'candidates' | 'trainee'>,
  slots: readonly (string | null)[],
): string[] {
  const usable = new Map(candidates.map((c) => [c.id, c]));
  const characters = new Set([trainee?.characterId]);
  return slots.flatMap((id, i) => {
    if (!id) return [];
    const card = usable.get(id);
    const character = data.catalog.support(id)?.characterId;
    const lost =
      !card || (i !== RENTAL_SLOT && !card.owned) || (character && characters.has(character));
    if (!lost && character) characters.add(character);
    return lost ? [id] : [];
  });
}

/** [이 덱 쓰기]로 고른 덱. 고르지 않았으면 null. `lost`는 쓸 수 없게 된 카드(칸을 비운다) */
export function chosenDesign(
  ctx: DesignContext,
  best: Design,
): { design: Design; lost: readonly string[] } | null {
  const deck = ctx.state.chosen[ctx.profile.goal.id];
  if (!deck) return null;
  const lost = lostCards(ctx, best, deck.slots);
  const design = designOf(ctx, {
    slots: deck.slots.map((id) => (id && lost.includes(id) ? null : id)),
    skills: skillsByCard(deck.eventChoices),
  });
  return {
    design: { ...design, choices: deck.eventChoices.filter((c) => !lost.includes(c.cardId)) },
    lost,
  };
}

function toDesign(
  ctx: DesignContext,
  { guide, trainee, targetSkills, required, bookmarked, excluded }: ReturnType<typeof designInput>,
  result: FactorDeckResult,
): Design {
  return {
    ...result,
    guide,
    trainee,
    targetSkills,
    mustSkills: new Set([...required, ...targetSkills].filter((x) => !excluded.has(x))),
    bookmarkSkills: bookmarked,
    excludedSkills: excluded,
    choices: ctx.state.eventChoices,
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
  const picks = deckPicks(slots, data.catalog.supports, events, skillsByCard(state.eventChoices));
  const known = new Set(saved.map((c) => `${c.cardId}/${c.eventId}`));
  return [
    ...saved,
    ...[...picks]
      .flatMap(([id, list]) => choicesOf(id, list))
      .filter((c) => !known.has(`${c.cardId}/${c.eventId}`)),
  ];
}

/** '바꿔 넣을 카드'로 보일 수 */
const SWAPS = 10;

/** 이 칸에 바꿔 넣어도 덱이 챙기는 핵심 스킬이 그대로인 카드. 성능이 좋은 순. 핵심 표시가 없으면(고정 가중치) 없다 */
export function swapCards(
  design: Pick<Design, 'slots' | 'candidates' | 'skills' | 'trainee' | 'search'>,
  slot: number,
): string[] {
  const core = new Set(design.skills.filter((s) => s.core).map((s) => s.id));
  if (!core.size) return [];
  const others = design.slots.flatMap((r, i) => (r && i !== slot ? [r] : []));
  const has = new Set(others.flatMap(rowSkills));
  const need = rowSkills(design.slots[slot]!).filter((id) => core.has(id) && !has.has(id));
  const byId = new Map(design.candidates.map((c) => [c.id, c]));
  const taken = new Set([
    design.trainee?.characterId,
    ...others.map((r) => byId.get(r.cardId)?.characterId),
  ]);
  const deck = new Set(design.slots.map((r) => r?.cardId));
  const weights = design.search.options.weights;
  const scoreOf = (c: Design['candidates'][number]) => {
    const perf = slot === RENTAL_SLOT ? c.rentalPerf : c.perf;
    return (['hint', 'pt', 'training'] as const).reduce(
      (n, k) => n + (perf?.[k] ?? 0) * (weights?.[k] ?? 1),
      0,
    );
  };
  return design.candidates
    .filter(
      (c) =>
        !deck.has(c.id) &&
        (c.owned || slot === RENTAL_SLOT) &&
        !(c.characterId && taken.has(c.characterId)) &&
        (c.options?.length ? c.options : [c.skills.map((s) => s.id)]).some((o) =>
          need.every((id) => o.includes(id)),
        ),
    )
    .map((c) => ({ id: c.id, score: scoreOf(c) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, SWAPS)
    .map((c) => c.id);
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
    return targets.has(id) && !rowSkills(rows.get(cardId)!).includes(id);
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
