/**
 * 목표 기반 인자작 덱 설계(DECK 변경 상자): 목표 프로필 + 보유·돌파 → 추천 6장,
 * 카드별 '얻는 목표 스킬', 못 얻는 목표 스킬(대여 후보 / 가계도 계승 필요), 목표 핵심 스킬 확보율.
 */
import type { LimitBreak } from '@uma/schema';
import type { Support, SupportPerformanceSlim } from '@uma/schema/data';
import type { GoalProfile, SkillGrade, StatWeights } from '@uma/schema/goal';
import type { SkillIndex } from '../skills/index.ts';
import {
  FULL_LB,
  peerMaxima,
  performanceScores,
  stepOf,
  type PerfBasis,
  type PerfCard,
} from '../support-perf/index.ts';
import {
  balancedDeck,
  type DeckCandidate,
  type DeckSearchOptions,
  type DeckSearchResult,
  type DeckSkill,
  type Diminishing,
  type PerfScores,
  type Route,
} from './balanced.ts';
import { fixedSkillValues, goalSkillValues, LEGACY_WEIGHTS, type FixedWeights } from './weights.ts';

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

/** 덱 후보 만들기: 성능은 후보 풀 안 같은 등급·유형 풀돌 최댓값 대비 */
export function buildCandidates(input: CandidateInput): DeckCandidate[] {
  const pool = input.supports.filter(
    (s) => (s.rarity === 3 || !!input.includeLowerRarity) && (input.allowed?.(s.id) ?? true),
  );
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
  /** 이번 설계에서 반드시 남길 스킬(deck.designFor의 targetSkills) */
  targetSkills?: readonly string[];
  /** 기본 goal. fixed = 현행 고정 가중치(1000/60/40) */
  weighting?: Weighting;
  fixedWeights?: FixedWeights;
  /** 한국어 명칭이 확인된 스킬만(현행) */
  requireLocalized?: boolean;
  search?: Omit<DeckSearchOptions, 'excludedCharacters' | 'covered'>;
}

/** 목표 기반 기본 탐색 설정: 이벤트 경로는 힌트보다 낮게(현행 추가 후보와 같은 0.65), 스탯 보정 0.5 */
export const GOAL_SEARCH: Readonly<Pick<DeckSearchOptions, 'routeFactor' | 'statBalance'>> = {
  routeFactor: { hint: 1, event: 0.65 },
  statBalance: 0.5,
};

/** 목표 대상 스킬 상태 */
export type TargetStatus =
  /** 덱 카드로 얻음 */
  | 'deck'
  /** 인자작 대상 본체 기본 스킬 */
  | 'body'
  /** 보유 카드에 있지만 자리가 모자람 */
  | 'owned'
  /** 미보유 카드에만 있음 → 대여 칸 후보 */
  | 'rental'
  /** 어느 서포트로도 못 얻음 → 가계도 계승 필요 */
  | 'inherit';

export interface TargetSkill {
  skillId: string;
  grade: SkillGrade;
  must: boolean;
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
  skills: readonly DeckSkill[];
  coverage: CoverageReport;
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
        guide: v.reasons.some((r) => r.code === 'guide' || r.code === 'required-guide'),
        duplicate: duplicate.has(v.skillId),
        category: v.category,
      })),
    input.fixedWeights ?? LEGACY_WEIGHTS,
  );
}

/** 목표 기반 인자작 덱 설계 */
export function designFactorDeck(input: DesignInput, profile: GoalProfile): FactorDeckResult {
  const eligible = factorEligible(input.index, input.requireLocalized ?? true);
  const duplicate = input.mainSkills?.size
    ? duplicateSet(input.index, input.mainSkills)
    : new Set<string>();
  const must = new Set([
    ...(input.required ?? []),
    ...(input.targetSkills ?? []),
    ...profile.skills.filter((v) => v.grade === 'required').map((v) => v.skillId),
  ]);
  const skills =
    input.weighting === 'fixed'
      ? fixedFromProfile(profile, eligible, input, duplicate, must)
      : goalSkillValues(profile, eligible, {
          required: must,
          bookmarked: input.bookmarked,
          excluded: input.excluded,
          duplicate,
        });
  const candidates = buildCandidates(input);
  const goalMode = input.weighting !== 'fixed';
  const result = balancedDeck(candidates, skills, {
    ...(goalMode
      ? {
          ...GOAL_SEARCH,
          statWeights: profile.statProfile.weights as StatWeights,
          diminishing: diminishingFrom(profile),
        }
      : {}),
    ...input.search,
    excludedCharacters: input.trainee ? [input.trainee.characterId] : [],
    covered: input.trainee?.innate ?? [],
  });
  return {
    ...result,
    candidates,
    skills,
    coverage: coverageReport(result, candidates, profile, {
      eligible,
      must,
      excluded: input.excluded,
      trainee: input.trainee ?? null,
    }),
  };
}

/**
 * 목표 핵심 스킬 확보 리포트. 대상 = 필수·핵심 등급(+덮어쓰기 필수) 중 적합하고 흰 인자로 남길 수 있는 스킬.
 */
export function coverageReport(
  result: DeckSearchResult,
  candidates: readonly DeckCandidate[],
  profile: GoalProfile,
  o: {
    eligible: (id: string) => boolean;
    must?: ReadonlySet<string>;
    excluded?: ReadonlySet<string>;
    trainee?: { characterId: string; innate: readonly string[] } | null;
  },
): CoverageReport {
  const deckCards = result.slots.filter((r) => r != null);
  const deckIds = new Set(deckCards.map((r) => r.cardId));
  const innate = new Set(o.trainee?.innate ?? []);
  const traineeChar = o.trainee?.characterId ?? null;
  const providers = new Map<string, { card: DeckCandidate; route: Route }[]>();
  for (const card of candidates)
    for (const { id, route } of card.skills) {
      const list = providers.get(id) ?? [];
      list.push({ card, route });
      providers.set(id, list);
    }
  const targets: TargetSkill[] = [];
  for (const v of profile.skills) {
    const must = !!o.must?.has(v.skillId);
    if (!v.suitable || o.excluded?.has(v.skillId) || !o.eligible(v.skillId)) continue;
    if (!must && v.grade !== 'required' && v.grade !== 'core') continue;
    const list = (providers.get(v.skillId) ?? []).filter((p) => p.card.characterId !== traineeChar);
    const inDeck = list.filter((p) => deckIds.has(p.card.id));
    const status: TargetStatus = inDeck.length
      ? 'deck'
      : innate.has(v.skillId)
        ? 'body'
        : list.some((p) => p.card.owned)
          ? 'owned'
          : list.length
            ? 'rental'
            : 'inherit';
    const shown =
      status === 'deck' ? inDeck : status === 'owned' ? list.filter((p) => p.card.owned) : list;
    targets.push({
      skillId: v.skillId,
      grade: must ? 'required' : v.grade,
      must,
      status,
      cards: shown.map((p) => ({ cardId: p.card.id, route: p.route })),
    });
  }
  const byStatus = { deck: 0, body: 0, owned: 0, rental: 0, inherit: 0 };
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
