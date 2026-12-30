/**
 * 목표 기반 인자작 덱 설계(DECK 변경 상자): 목표 프로필 + 보유·돌파 → 추천 6장,
 * 카드별 '얻는 목표 스킬', 못 얻는 목표 스킬(대여 후보 / 서포트 경로 없음), 목표 핵심 스킬 확보율.
 */
import type { LimitBreak } from '@uma/schema';
import type { Support, SupportPerformanceSlim, TrainingEvent } from '@uma/schema/data';
import type { GoalProfile, SkillGrade, StatWeights } from '@uma/schema/goal';
import { purchaseCost } from '../budget/index.ts';
import { isWeakness, type SkillIndex, type SkillKind } from '../skills/index.ts';
import {
  FULL_LB,
  peerMaxima,
  performanceScores,
  stepOf,
  type PerfBasis,
  type PerfCard,
} from '../support-perf/index.ts';
import { balancedDeck } from './balanced.ts';
import { bestDeck } from './best-deck.ts';
import { cardOptions, type EventCard, type EventPick } from './event-options.ts';
import type {
  DeckCandidate,
  DeckRow,
  DeckSearchOptions,
  DeckSearchResult,
  DeckSkill,
  Diminishing,
  PerfScores,
  Route,
} from './types.ts';
import {
  fixedSkillValues,
  goalSkillValues,
  LEGACY_WEIGHTS,
  type FixedWeights,
  type GoalDeckSkill,
  UPPER_SHARE,
} from './weights.ts';

/** 보유 조회(collection의 ownership selector 모양) */
export interface OwnershipLookup {
  hasSupport(id: string): boolean;
  /** 미보유 undefined, SSR 미입력 null */
  supportLB(id: string): LimitBreak | undefined;
}

const NO_PERF: PerfScores = { hint: null, pt: null, training: null };

/** 서포트에서 주는 스킬(힌트·이벤트 둘 다면 힌트로 한 번) */
export function supportSkills(
  s: Pick<Support, 'hintSkills' | 'eventSkills'>,
): { id: string; route: Route }[] {
  const hint = new Set(s.hintSkills);
  return [
    ...s.hintSkills.map((id) => ({ id, route: 'hint' as const })),
    ...s.eventSkills.filter((id) => !hint.has(id)).map((id) => ({ id, route: 'event' as const })),
  ];
}

export interface CandidateInput {
  supports: readonly Support[];
  performance: readonly SupportPerformanceSlim[];
  ownership: OwnershipLookup;
  basis: PerfBasis;
  /** R·SR도 후보에 넣기(기본은 SSR만, 현행) */
  includeLowerRarity?: boolean;
  /** 쓸 수 있는 카드(출시 등). 없으면 전부 */
  allowed?: (id: string) => boolean;
}

const candidatePool = (input: CandidateInput) =>
  input.supports.filter(
    (s) => (s.rarity === 3 || !!input.includeLowerRarity) && (input.allowed?.(s.id) ?? true),
  );

/** 덱 후보 만들기: 성능은 후보 풀 안 같은 등급·유형 풀돌 최댓값 대비 */
export function buildCandidates(input: CandidateInput): DeckCandidate[] {
  const pool = candidatePool(input);
  const perfById = new Map(input.performance.map((p) => [p.id, p]));
  const perfCards = new Map<string, PerfCard>();
  for (const s of pool) {
    const p = perfById.get(s.id);
    if (p) perfCards.set(s.id, { ...p, type: s.type });
  }
  const maxima = peerMaxima([...perfCards.values()]);
  return pool.map((s) => {
    const owned = input.ownership.hasSupport(s.id);
    const step = stepOf(s.rarity, input.ownership.supportLB(s.id) ?? null, input.basis);
    const pc = perfCards.get(s.id);
    return {
      id: s.id,
      characterId: s.characterId,
      type: s.type,
      rarity: s.rarity,
      owned,
      step: owned ? step : FULL_LB,
      skills: supportSkills(s),
      perf: owned ? (pc ? performanceScores(pc, step, maxima) : NO_PERF) : null,
      rentalPerf: pc ? performanceScores(pc, FULL_LB, maxima) : NO_PERF,
    };
  });
}

export type Weighting = 'goal' | 'fixed';

export interface DesignInput extends CandidateInput {
  index: SkillIndex;
  /** 인자작 대상(가계도의 '새로 육성할 개체' 또는 직접 고른 육성마) */
  trainee?: { characterId: string; innate: readonly string[] } | null;
  /** 본육성(최종 주자 + 본육성 덱)에서 얻는 스킬 id */
  mainSkills?: ReadonlySet<string>;
  /** 덮어쓰기: 필수·북마크·제외 */
  required?: ReadonlySet<string>;
  bookmarked?: ReadonlySet<string>;
  excluded?: ReadonlySet<string>;
  /** 덱에서 직접 필수로 넣은 스킬(`required` 가운데): 공략이 골랐으면 대회가 금지했어도 대상으로 둔다 */
  direct?: ReadonlySet<string>;
  /** 이번 설계에서 반드시 남길 스킬(deck.designFor의 targetSkills) */
  targetSkills?: readonly string[];
  /** 기본 goal. fixed = 현행 고정 가중치(1000/60/40) */
  weighting?: Weighting;
  fixedWeights?: FixedWeights;
  /** 한국어 명칭이 확인된 스킬만(현행) */
  requireLocalized?: boolean;
  search?: Omit<DeckSearchOptions, 'excludedCharacters' | 'covered'>;
  /**
   * 육성 중 스킬 Pt 상태 할인(%): 0 / 4 / 10(수완가). domain/budget의 STATUS_DISCOUNTS.
   * 할인이 크면 하위 흰 스킬에서 금색까지 올리기 쉬워 금색 가치를 더 넘긴다.
   */
  discount?: number;
  /** 덱 핵심 대상 기준(기본 DECK_CORE) */
  core?: { ratio: number; top: number };
  /**
   * 공략의 스킬 우선순위(domain/guides `guideTargetsFor(...).prioritizedSkillIds`, 앞이 높음).
   * 있으면 덱 핵심 대상을 이 목록으로 정한다. 흰 인자 대상이 아닌 스킬(금색)은 그 하위 흰 스킬로 바꾼다
   */
  guidePriority?: readonly string[];
  /** 이벤트 선택지가 갈리는 카드 → 함께 얻는 스킬 묶음들(supportSkillOptions). 없는 카드는 모두 함께 얻는다 */
  skillOptions?: ReadonlyMap<string, readonly (readonly string[])[]>;
  /** 카드 id → 이미 고르기로 정한 선택지가 주는 스킬 */
  chosenSkills?: ReadonlyMap<string, readonly string[]>;
}

/**
 * 공략 우선순위 → 덱 대상 id(흰 인자 대상만, 금색은 하위 흰 스킬로, 순서 유지·중복 없음).
 * 금색을 펼칠 때 같은 계열의 약점 스킬(×, `penalized`)은 넣지 않는다(D222)
 */
export function priorityTargets(
  priority: readonly string[],
  index: SkillIndex,
  eligible: (id: string) => boolean,
  penalized: (id: string) => boolean = () => false,
): string[] {
  const lower = (id: string) =>
    index.lower(id).filter((x) => eligible(x) && !isWeakness(index.byId(x)!) && !penalized(x));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of priority)
    for (const x of !index.byId(id) ? [] : eligible(id) ? [id] : lower(id))
      if (!seen.has(x)) {
        seen.add(x);
        out.push(x);
      }
  return out;
}

/** 목표 판정이 자기 페널티로 본 스킬인지(이름에 ×가 없는 약점 스킬) */
export const penalizedBy =
  (profile: Pick<GoalProfile, 'skills' | 'index'>) =>
  (id: string): boolean =>
    profile.skills[profile.index[id] ?? -1]?.judgement.reason === 'penalty';

/**
 * 공략 우선순위에서 이 목표의 덱 대상을 고른다(`priorityTargets`). 뺀 스킬과 대회가 금지한 스킬은 넣지 않고,
 * 그 스킬이 금색이면 하위 흰 스킬로도 펼치지 않는다(D265). `direct`(덱에서 직접 필수로 넣은 스킬)는 금지여도 둔다
 */
export function guideDeckTargets(
  priority: readonly string[],
  profile: Pick<GoalProfile, 'skills' | 'index'>,
  index: SkillIndex,
  eligible: (id: string) => boolean,
  o: { excluded?: ReadonlySet<string>; direct?: ReadonlySet<string> } = {},
): string[] {
  const usable = (id: string) =>
    !o.excluded?.has(id) &&
    (!!o.direct?.has(id) ||
      profile.skills[profile.index[id] ?? -1]?.judgement.verdict !== 'banned');
  return priorityTargets(priority.filter(usable), index, eligible, penalizedBy(profile)).filter(
    usable,
  );
}

/** 상위 구입 비용 계산에 쓰는 힌트 Lv(흰 인자 계승·서포트 힌트 1회 = Lv1로 본다) */
export const ASSUMED_HINT_LV = 1;

/**
 * 금색 가치 중 하위 흰 스킬에 넘기는 비율. 기본 UPPER_SHARE(할인 없음)에
 * '할인 없음 비용 ÷ 할인 비용'(domain/budget의 purchaseCost: 상위 + 아직 안 산 하위 합)을 곱한다.
 * Pt 예산이 같으면 비용이 싼 만큼 상위까지 올릴 수 있는 경우가 늘어난다고 본다. 비용을 모르면 기본값.
 */
export function upperShareFor(index: SkillIndex, discount: number) {
  return (_lower: string, upper: string): number => {
    if (!discount) return UPPER_SHARE;
    const tier = (id: string) => ({ base: index.byId(id)?.cost ?? null, hintLv: ASSUMED_HINT_LV });
    const lowers = index.lower(upper).map(tier);
    const full = purchaseCost(tier(upper), lowers, 0);
    const cut = purchaseCost(tier(upper), lowers, discount);
    return full && cut ? Math.min(1, (UPPER_SHARE * full) / cut) : UPPER_SHARE;
  };
}

/** 목표 기반 기본 탐색 설정: 이벤트 경로는 힌트보다 낮게(현행 추가 후보와 같은 0.65), 스탯 보정 0.2(확보율 리포트로 정함) */
export const GOAL_SEARCH: Readonly<Pick<DeckSearchOptions, 'routeFactor' | 'statBalance'>> = {
  routeFactor: { hint: 1, event: 0.65 },
  statBalance: 0.2,
};

/** 목표 대상 스킬 상태 */
export type TargetStatus =
  /** 덱 카드로 얻음 */
  | 'deck'
  /** 인자작 대상 본체 기본 스킬 */
  | 'body'
  /** 덱 카드가 주지만 함께 고를 수 없는 다른 선택지에 있음 */
  | 'choice'
  /** 보유 카드에 있지만 자리가 모자람 */
  | 'owned'
  /** 미보유 카드에만 있음 → 대여 칸 후보 */
  | 'rental'
  /** 서포트 경로를 못 찾음(부모의 흰 인자로 이어받을 수는 있음) */
  | 'inherit';

export interface TargetSkill {
  skillId: string;
  grade: SkillGrade;
  must: boolean;
  /** 공략이 적은 스킬 */
  guide: boolean;
  status: TargetStatus;
  /** 얻는 카드(덱 안) 또는 후보 카드(덱 밖) */
  cards: readonly { cardId: string; route: Route }[];
}

export interface CoverageReport {
  targets: readonly TargetSkill[];
  /** 덱·본체로 덮은 수 */
  covered: number;
  /** covered / targets(대상이 없으면 1) */
  ratio: number;
  byStatus: Readonly<Record<TargetStatus, number>>;
}

export interface FactorDeckResult extends DeckSearchResult {
  candidates: readonly DeckCandidate[];
  /** 계산에 쓴 스킬 가치(고정 가중치 모드면 현행 점수) */
  skills: readonly DeckSkill[];
  /** 덱을 찾은 입력. `proven`이 false면 `budget` 없이 다시 찾을 수 있다 */
  search: DeckSearch;
  /** 목표 기반 덱 대상(가중치 모드와 상관없이 같음): 핵심·필수 표시 */
  targets: readonly GoalDeckSkill[];
  coverage: CoverageReport;
  /** 필수 스킬마다 확보 상태(DECK-07) */
  requiredStatus: readonly RequiredSkillStatus[];
}

/**
 * 필수 스킬 확보 상태(DECK-07).
 * - banned: 대회 금지 / mismatch: 이 레이스·각질에서 발동하지 않음(정적 조건 불일치)
 * - unique: 본체 고유·진화 등 인자·구입으로 얻을 수 없음(별도 확인)
 * - parent: 계승 고유(다른 우마무스메의 고유). 부모로 계승해야만 얻는다
 * - upper: 금색 등 흰 인자 대상이 아님(하위 흰 스킬로 이어 가는지 별도 확인)
 * - 그 밖: 덱 대상과 같은 상태(deck·body·owned·rental·inherit). inherit은 "경로 미확인"이며 획득 불가로 단정하지 않는다
 */
export type RequiredState = 'banned' | 'mismatch' | 'unique' | 'parent' | 'upper' | TargetStatus;

export interface RequiredSkillStatus {
  skillId: string;
  state: RequiredState;
  /** 얻는 카드(덱 안) 또는 후보 카드 */
  cards: readonly { cardId: string; route: Route }[];
}

/** 필수 스킬마다 상태: 금지·불일치 → 얻을 수 없음 → 부모 계승 → 흰 인자 아님 → 덱 확보 리포트 상태 */
export function requiredStatusOf(
  must: Iterable<string>,
  profile: GoalProfile,
  coverage: CoverageReport,
  eligible: (id: string) => boolean,
  kindOf: (id: string) => SkillKind | undefined,
  excluded?: ReadonlySet<string>,
): RequiredSkillStatus[] {
  const targets = new Map(coverage.targets.map((t) => [t.skillId, t]));
  const out: RequiredSkillStatus[] = [];
  for (const id of new Set(must)) {
    if (excluded?.has(id)) continue;
    const v = profile.skills[profile.index[id] ?? -1];
    const t = targets.get(id);
    const verdict = v?.judgement.verdict;
    // 목표 주자의 고유·진화는 얻을 수 있다고 판정되므로 종류로도 본다(D124)
    const kind = kindOf(id);
    const state: RequiredState =
      verdict === 'banned'
        ? 'banned'
        : verdict === 'ng' && !t
          ? 'mismatch'
          : (v && !v.obtainable) || kind === 'unique' || kind === 'evolution'
            ? 'unique'
            : kind === 'inherited'
              ? 'parent'
              : !eligible(id)
                ? 'upper'
                : (t?.status ?? 'inherit');
    out.push({ skillId: id, state, cards: t?.cards ?? [] });
  }
  return out;
}

/** 덱 후보가 될 수 있는 스킬: 흰 인자 대상(+ 한국어 확인) */
export function factorEligible(index: SkillIndex, requireLocalized = true) {
  return (id: string) => {
    const s = index.byId(id);
    return !!s && s.factorEligible && (!requireLocalized || s.localized);
  };
}

/** 같은 계열 중 하나라도 본육성에서 얻는지 */
export function duplicateSet(index: SkillIndex, mainSkills: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const s of index.all) if (index.family(s.id).some((id) => mainSkills.has(id))) out.add(s.id);
  return out;
}

/** 균형 규칙의 같은 분야 체감 → 탐색 옵션 */
export function diminishingFrom(profile: GoalProfile): Partial<Record<string, Diminishing>> {
  const out: Partial<Record<string, Diminishing>> = {};
  for (const r of profile.balance)
    if (r.kind === 'diminishing' && r.enabled)
      out[r.category] = { softCap: r.softCap, decay: r.decay };
  return out;
}

/** 목표 프로필 → 고정 가중치 입력(현행 rankSkills를 프로필 판정으로) */
function fixedFromProfile(
  profile: GoalProfile,
  eligible: (id: string) => boolean,
  input: DesignInput,
  duplicate: ReadonlySet<string>,
  must: ReadonlySet<string>,
) {
  return fixedSkillValues(
    profile.skills
      .filter((v) => eligible(v.skillId) && !input.excluded?.has(v.skillId))
      .map((v) => ({
        id: v.skillId,
        suitable: v.suitable,
        matches: v.judgement.matches,
        required: must.has(v.skillId),
        bookmarked: !!input.bookmarked?.has(v.skillId),
        guide: v.reasons.some((r) => r.code === 'guide'),
        duplicate: duplicate.has(v.skillId),
        category: v.category,
      })),
    input.fixedWeights ?? LEGACY_WEIGHTS,
  );
}

/** 덱 대상 스킬의 가치(목표 기준 `targets`, 가중치 모드에 맞춘 `skills`)와 필수 */
function deckSkills(input: DesignInput, profile: GoalProfile) {
  const eligible = factorEligible(input.index, input.requireLocalized ?? true);
  const duplicate = input.mainSkills?.size
    ? duplicateSet(input.index, input.mainSkills)
    : new Set<string>();
  const must = new Set([
    ...(input.required ?? []),
    ...(input.targetSkills ?? []),
    ...profile.skills.filter((v) => v.grade === 'required').map((v) => v.skillId),
  ]);
  const targets = goalSkillValues(profile, eligible, {
    required: must,
    bookmarked: input.bookmarked,
    excluded: input.excluded,
    duplicate,
    upper: (id) => input.index.upper(id),
    upperShare: upperShareFor(input.index, input.discount ?? 0),
    core: input.core,
    priority: input.guidePriority?.length
      ? guideDeckTargets(input.guidePriority, profile, input.index, eligible, input)
      : undefined,
  });
  const skills =
    input.weighting === 'fixed'
      ? fixedFromProfile(profile, eligible, input, duplicate, must)
      : targets;
  return { eligible, must, targets, skills };
}

/** 덱 대상 스킬(목표 기준). 덱을 찾지 않고 대상만 볼 때 쓴다 */
export const deckTargets = (input: DesignInput, profile: GoalProfile): readonly GoalDeckSkill[] =>
  deckSkills(input, profile).targets;

/**
 * 이 카드로 함께 얻을 수 있는 원하는 스킬 묶음들(다른 묶음에 포함되는 것은 뺀다).
 * `groups`는 이벤트로만 주는 스킬의 묶음(supportSkillOptions)이고, 힌트로 주는 스킬은 언제나 함께 얻는다.
 * `chosen`(이미 정한 선택지가 주는 스킬)을 모두 주는 묶음이 있으면 그 안에서만 고른다
 */
function skillGroups(
  card: EventCard,
  groups: readonly (readonly string[])[],
  wanted: ReadonlySet<string>,
  chosen: readonly string[] = [],
): string[][] {
  const kept = groups.filter((g) => chosen.every((id) => g.includes(id)));
  const hints = card.hintSkills.filter((id) => wanted.has(id));
  const sets = (kept.length ? kept : groups).map((g) => [
    ...hints,
    ...g.filter((id) => wanted.has(id)),
  ]);
  return sets.filter(
    (a, i) =>
      !sets.some(
        (b, j) => i !== j && a.every((id) => b.includes(id)) && (b.length > a.length || j < i),
      ),
  );
}

/** 덱을 찾는 데 필요한 것만 모은 값. 그대로 Worker에 넘길 수 있다 */
export interface DeckSearch {
  candidates: readonly DeckCandidate[];
  skills: readonly DeckSkill[];
  options: DeckSearchOptions;
}

/**
 * 목표 기반 인자작 덱 설계. `found`는 같은 입력의 `search`로 따로(Worker에서) 찾은 덱이다.
 * 주면 찾지 않고 그 덱으로 결과를 만든다
 */
export function designFactorDeck(
  input: DesignInput,
  profile: GoalProfile,
  found?: DeckSearchResult,
): FactorDeckResult {
  const { eligible, must, targets, skills } = deckSkills(input, profile);
  const wanted = new Set([...skills, ...targets].map((s) => s.id));
  const cards = new Map(candidatePool(input).map((s) => [s.id, s]));
  const candidates = buildCandidates(input).map((c): DeckCandidate => {
    const groups = input.skillOptions?.get(c.id);
    if (!groups) return c;
    const chosen = input.chosenSkills
      ?.get(c.id)
      ?.filter((id) => !cards.get(c.id)!.hintSkills.includes(id));
    return { ...c, options: skillGroups(cards.get(c.id)!, groups, wanted, chosen) };
  });
  const fixedWeights = input.weighting === 'fixed';
  const options: DeckSearchOptions = {
    ...(!fixedWeights && {
      ...GOAL_SEARCH,
      statWeights: profile.statProfile.weights as StatWeights,
      diminishing: diminishingFrom(profile),
    }),
    ...input.search,
    excludedCharacters: input.trainee ? [input.trainee.characterId] : [],
    covered: input.trainee?.innate ?? [],
  };
  const result = found ?? (fixedWeights ? balancedDeck : bestDeck)(candidates, skills, options);
  const coverage = coverageReport(result, candidates, targets, input.trainee ?? null);
  return {
    ...result,
    candidates,
    skills,
    search: { candidates, skills, options },
    targets,
    coverage,
    requiredStatus: requiredStatusOf(
      must,
      profile,
      coverage,
      eligible,
      (id) => input.index.byId(id)?.kind,
      input.excluded,
    ),
  };
}

/** 덱 카드로 세는 스킬(새로 얻는 것과 다른 카드·본체와 겹치는 것) */
export const rowSkills = (row: Pick<DeckRow, 'gains' | 'overlap'>) => [
  ...row.gains.map((g) => g.skillId),
  ...row.overlap,
];

/**
 * 추천 덱의 카드마다 고를 이벤트 선택지(순서대로). 덱이 세는 스킬을 모두 주는 방법을 고른다.
 * 이벤트 자료가 없는 카드는 없다
 */
export function deckPicks(
  slots: DeckSearchResult['slots'],
  supports: readonly (EventCard & { id: string })[],
  events: ReadonlyMap<string, readonly TrainingEvent[]>,
  chosenSkills?: DesignInput['chosenSkills'],
): Map<string, readonly EventPick[]> {
  const cards = new Map(supports.map((s) => [s.id, s]));
  return new Map(
    slots.flatMap((row) => {
      const list = row && events.get(row.cardId);
      if (!list) return [];
      const counted = rowSkills(row);
      const options = cardOptions(
        cards.get(row.cardId)!,
        list,
        new Set([...counted, ...(chosenSkills?.get(row.cardId) ?? [])]),
      );
      const option = options.find((o) => counted.every((id) => o.skills.includes(id)));
      return option ? [[row.cardId, option.picks] as const] : [];
    }),
  );
}

/**
 * 목표 핵심 스킬 확보 리포트. 대상 = 덱 핵심 대상(흰 인자로 남길 수 있는 목표 상위 스킬)과 필수.
 */
export function coverageReport(
  result: DeckSearchResult,
  candidates: readonly DeckCandidate[],
  skills: readonly GoalDeckSkill[],
  trainee?: { characterId: string; innate: readonly string[] } | null,
): CoverageReport {
  const deckIds = new Set(result.slots.flatMap((r) => (r ? [r.cardId] : [])));
  const innate = new Set(trainee?.innate ?? []);
  const traineeChar = trainee?.characterId ?? null;
  const providers = new Map<string, { card: DeckCandidate; route: Route }[]>();
  for (const card of candidates)
    for (const { id, route } of card.skills) {
      const list = providers.get(id) ?? [];
      list.push({ card, route });
      providers.set(id, list);
    }
  const targets: TargetSkill[] = [];
  for (const t of skills) {
    if (!t.core) continue;
    const list = (providers.get(t.id) ?? []).filter((p) => p.card.characterId !== traineeChar);
    const inDeck = list.filter((p) => deckIds.has(p.card.id));
    const status: TargetStatus = innate.has(t.id)
      ? 'body'
      : inDeck.length
        ? result.covered.has(t.id)
          ? 'deck'
          : 'choice'
        : list.some((p) => p.card.owned)
          ? 'owned'
          : list.length
            ? 'rental'
            : 'inherit';
    const shown =
      status === 'deck' || status === 'choice'
        ? inDeck
        : status === 'owned'
          ? list.filter((p) => p.card.owned)
          : list;
    targets.push({
      skillId: t.id,
      grade: t.must ? 'required' : 'core',
      must: t.must,
      guide: t.guide,
      status,
      cards: shown.map((p) => ({ cardId: p.card.id, route: p.route })),
    });
  }
  const byStatus = { deck: 0, body: 0, choice: 0, owned: 0, rental: 0, inherit: 0 };
  for (const t of targets) byStatus[t.status]++;
  const covered = byStatus.deck + byStatus.body;
  return { targets, covered, ratio: targets.length ? covered / targets.length : 1, byStatus };
}

export interface ExtraCandidate {
  cardId: string;
  owned: boolean;
  gains: readonly { skillId: string; route: Route; value: number; must: boolean }[];
  score: number;
}

/**
 * 추가 후보 카드(DECK-09): 덱에 없는 스킬을 더 주는 카드. 덱 카드·인자작 대상과 같은 캐릭터는 뺀다.
 * 점수 = Σ 스킬 가치 × 경로 계수(힌트 1, 이벤트 0.65, 현행).
 */
export function extraCandidates(
  result: Pick<DeckSearchResult, 'slots' | 'covered'>,
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  o: { traineeCharacterId?: string | null; limit?: number; ownedOnly?: boolean } = {},
): ExtraCandidate[] {
  const deck = result.slots.filter((r) => r != null);
  const ids = new Set(deck.map((r) => r.cardId));
  const chars = new Set(
    candidates.filter((c) => ids.has(c.id)).flatMap((c) => (c.characterId ? [c.characterId] : [])),
  );
  if (o.traineeCharacterId) chars.add(o.traineeCharacterId);
  const map = new Map(skills.map((s) => [s.id, s]));
  const factor = GOAL_SEARCH.routeFactor!;
  return candidates
    .filter((c) => !ids.has(c.id) && !(c.characterId && chars.has(c.characterId)))
    .filter((c) => !o.ownedOnly || c.owned)
    .map((c) => {
      const gains = c.skills.flatMap(({ id, route }) => {
        const s = map.get(id);
        return s && !result.covered.has(id) && (s.value > 0 || s.must)
          ? [{ skillId: id, route, value: s.value * factor[route], must: s.must }]
          : [];
      });
      return { cardId: c.id, owned: c.owned, gains, score: gains.reduce((n, g) => n + g.value, 0) };
    })
    .filter((x) => x.gains.length)
    .sort(
      (a, b) =>
        b.gains.filter((g) => g.must).length - a.gains.filter((g) => g.must).length ||
        b.score - a.score ||
        a.cardId.localeCompare(b.cardId),
    )
    .slice(0, o.limit ?? 8);
}
