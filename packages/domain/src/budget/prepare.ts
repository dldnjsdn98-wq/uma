/**
 * 구입 후보 준비(SPB-03·05): 행(사진·텍스트·직접 추가·육성 도우미) → 계산용 후보.
 * 가치는 목표 프로필(GOAL-03)의 스킬 점수(평가기 값 × 가중치)를 쓰고,
 * 이미 습득한 같은 계열이 있으면 그 점수를 뺀 증분 가치로 본다.
 */
import type { GoalProfile, RecoveryTiming, SkillCategory, SkillGrade } from '@uma/schema/goal';
import {
  costCheck,
  HINT_DISCOUNT,
  hintCost,
  MAX_POINTS,
  purchaseCost,
  STATUS_DISCOUNTS,
  type CostStatus,
  type TierCost,
} from './cost.ts';
import type { Contribution } from './optimize.ts';

/** 구입장 한 줄(저장 형식과 같은 모양) */
export interface BudgetRow {
  /** 행 고유 키 */
  key: string;
  /** null = 이름(스킬) 선택 필요 */
  skillId: string | null;
  name: string;
  /** 0~5, 모르면 null */
  hintLv: number | null;
  /** 확인한 총비용. null = 힌트 Lv로 자동 계산 */
  cost: number | null;
  /** 사진에서 읽은 비용(참고) */
  screenCost: number | null;
  /** 이름·비용을 사람이 확인함(사진에서 읽은 행은 확인 전 계산 제외) */
  reviewed: boolean;
  owned: boolean;
  required: boolean;
  /** 우선 구매를 사람이 정함(켜거나 끔). 목표의 제외·필수보다 먼저 따른다 */
  requiredByUser?: boolean | undefined;
}

/** 후보 계산에 필요한 스킬 정보(@uma/domain/skills의 SkillIndex가 이 모양을 따른다) */
export interface BudgetSkills {
  byId(id: string):
    | {
        id: string;
        name: string;
        cost: number | null;
        harm?: string | null;
        /** 계승 스킬. 자료에 비용이 아직 없을 수 있다 */
        inherited?: boolean;
        /** 진화 전 스킬 */
        evolvesFrom?: { skillId: string } | null;
      }
    | undefined;
  /** 같은 계열(자기 포함) */
  family(id: string): readonly string[];
  /** 자기보다 아래 단계(가까운 순) */
  lower(id: string): readonly string[];
}

export type ProfileLike = Pick<GoalProfile, 'skills' | 'index'>;

/** 계산 제외 사유(문구는 화면이 만든다) */
export type ExcludeReason =
  | 'unresolved'
  | 'unreviewed'
  | 'no-cost'
  | 'unsuitable'
  | 'no-goal'
  | 'no-value'
  | 'duplicate'
  | 'owned-family-unreviewed'
  | 'owned'
  /** 상위 단계나 진화(다른 갈래 포함)를 이미 습득함 */
  | 'owned-upper'
  /** 목표에서 제외함 */
  | 'excluded'
  | 'owned-unvalued';

export interface Candidate {
  key: string;
  /** 빈 문자열 = 스킬 미정 */
  id: string;
  name: string;
  /** 계열 키(같은 계열은 하나만 산다). 진화는 진화 전 스킬의 계열에 든다 */
  group: string;
  /** 사면 함께 얻거나 대신하는 아래 단계(하위, 진화 전 스킬) */
  covers: string[];
  /** 계산에 쓰는 총비용(null = 모름) */
  cost: number | null;
  /** 모르는 하위 힌트를 가장 싸게 본 비용. cost보다 작으면 비용이 확실하지 않다 */
  costLow: number | null;
  /** 비용을 힌트 Lv로 계산했는지 */
  autoCost: boolean;
  /** 힌트로 계산한 비용과 화면 비용 대조 */
  expectedCost: number | null;
  costStatus: CostStatus;
  /** 증분 가치(목표 점수). null = 값 없음 */
  value: number | null;
  /** 지금 가진 같은 계열과의 차이(나빠지면 음수). 배분은 이 값으로 고른다 */
  net: number | null;
  /** 가치 / 비용(계산 대상일 때만) */
  ratio: number | null;
  /** 가치 / 비용(조건과 무관한 참고값) */
  referenceRatio: number | null;
  required: boolean;
  /** 필수지만 값이 없어 비용만 확보 */
  unvaluedRequired: boolean;
  reason: ExcludeReason | null;
  /** 목표 등급(목표가 없으면 null) */
  grade: SkillGrade | null;
  category: SkillCategory | null;
  /**
   * 회복 제약에 셈하는 회복량(최대 HP %). 온존 판정 구간 뒤('after')에 발동하는 회복은
   * 지구력 온존을 막지 못하므로 0이다(evaluateBalance와 같은 규칙).
   * 습득한 같은 계열이 있으면 그 회복량을 뺀 증분이다(상위 단계가 하위를 대신한다)
   */
  recoveryPct: number;
  /** 회복 스킬의 발동 시점(목표 프로필 값, 회복이 아니면 null) */
  recoveryTiming: RecoveryTiming | null;
  lateAccel: boolean;
  /** 사지 않으면 그대로 남는 같은 계열의 균형 기여(습득분) */
  keeps: Contribution;
  /** 샀을 때 이 계열이 내는 균형 기여 */
  gives: Contribution;
  suitable: boolean;
}

export interface PrepareOptions {
  skills: BudgetSkills;
  /** 현재 목표 프로필. null이면 필수 스킬만 계산된다 */
  profile: ProfileLike | null;
  /** 상태 할인(0·4·10) */
  discount?: number;
}

/** 회복 제약에 셈하는 회복량: 온존 판정 구간 뒤('after')에 발동하면 0 */
export const countedRecovery = (v: {
  recoveryPct: number;
  recoveryTiming?: RecoveryTiming | null;
}): number => (v.recoveryTiming === 'after' ? 0 : v.recoveryPct);

const isCost = (n: number | null): n is number =>
  Number.isInteger(n) && n! >= 0 && n! <= MAX_POINTS;

/**
 * 상위 단계를 사기 전에 사야 하는 하위 단계(가까운 순).
 * 같은 계열의 자기 페널티 단계(×·서투름 등, `harm === 'penalty'`)는 사는 단계가 아니라서 뺀다.
 * 페널티를 가리려면 인덱스를 상세와 함께 만들어야 한다(`buildSkillIndex(index, details)`).
 */
export function purchaseLower(skills: BudgetSkills, id: string): string[] {
  return skills.lower(id).filter((l) => skills.byId(l)?.harm !== 'penalty');
}

/** 진화 전 스킬. 진화가 아니면 자기 자신 */
const baseOf = (skills: Pick<BudgetSkills, 'byId'>, id: string): string =>
  skills.byId(id)?.evolvesFrom?.skillId ?? id;

/** 이 스킬을 배우면 함께 얻거나 대신하는 아래 단계: 하위 단계, 진화면 진화 전 스킬과 그 하위까지 */
export function coveredBy(skills: BudgetSkills, id: string): string[] {
  const base = baseOf(skills, id);
  const lower = base === id ? [] : [base, ...purchaseLower(skills, base)];
  return [...new Set([...purchaseLower(skills, id), ...lower])];
}

type HintRow = Pick<BudgetRow, 'skillId' | 'hintLv' | 'owned'> &
  Partial<Pick<BudgetRow, 'reviewed'>>;

interface TierPrices {
  /** 사려는 단계. 진화는 사는 것이 아니라서 진화 전 스킬이 들어간다 */
  self: TierCost;
  lower: TierCost[];
}

/** 확인한 행에서만 힌트 Lv·습득을 찾는다. 확인하지 않은 값으로 비용을 깎으면 모자란 Pt를 권한다 */
function tierPrices(
  row: Pick<BudgetRow, 'skillId' | 'hintLv'>,
  rows: readonly HintRow[],
  skills: BudgetSkills,
): TierPrices | null {
  if (!row.skillId || !skills.byId(row.skillId)) return null;
  const tier = (id: string): TierCost => {
    const same = rows.filter((x) => x.skillId === id && x.reviewed !== false);
    return {
      base: skills.byId(id)?.cost ?? null,
      hintLv: (same.find((x) => !x.owned) ?? same[0])?.hintLv ?? null,
      owned: same.some((x) => x.owned),
    };
  };
  const base = baseOf(skills, row.skillId);
  const own = tier(base);
  return {
    self:
      base === row.skillId
        ? { base: own.base, hintLv: row.hintLv }
        : { ...own, hintLv: own.hintLv ?? 0 },
    lower: purchaseLower(skills, base).map(tier),
  };
}

function priceOf({ self, lower }: TierPrices, discount: number): number | null {
  // 진화 전 스킬을 이미 배웠으면 더 낼 Pt가 없다
  return self.owned ? 0 : purchaseCost(self, lower, discount);
}

/**
 * 행의 자동 비용(힌트 Lv + 아직 사지 않은 하위 단계). 구입장(T13)과 육성 도우미(T15) 힌트 표가 같이 쓴다.
 * rows는 하위 단계의 힌트 Lv·습득 여부를 찾는 데만 쓴다. 같은 스킬이 여러 줄이면 습득한 줄이 먼저고,
 * 확인하지 않은(`reviewed: false`) 줄의 힌트·습득은 쓰지 않는다(D424).
 */
export function autoCost(
  row: Pick<BudgetRow, 'skillId' | 'hintLv'>,
  rows: readonly HintRow[],
  skills: BudgetSkills,
  discount = 0,
): number | null {
  const prices = tierPrices(row, rows, skills);
  return prices && priceOf(prices, discount);
}

/** 남은 금액이 하위 단계들의 비용(습득한 단계는 0)으로 딱 떨어지는지 */
const fits = (rest: number, options: readonly (readonly (number | null)[])[]): boolean =>
  options.length === 0
    ? rest === 0
    : options[0]!.some((c) => c != null && c <= rest && fits(rest - c, options.slice(1)));

/** 그 기본 비용의 힌트 Lv별 비용 */
const pricesOf = (base: number | null, discount: number) =>
  HINT_DISCOUNT.map((_, lv) => hintCost(base, lv, discount));

/**
 * 화면 비용이 이 행의 힌트 Lv, 지금 상태 할인, 아는 하위 단계로 나올 수 있는지(모르는 하위 힌트만 따져 본다).
 * 맞으면 하위 힌트를 몰라도 화면 비용이 정확한 총비용이다. 다른 할인으로만 설명되면 쓰지 않는다: 잘못 읽은 값일 수 있다
 */
function screenCostFits(prices: TierPrices, cost: number, discount: number): boolean {
  const own = hintCost(prices.self.base, prices.self.hintLv, discount);
  const lower = prices.lower
    .filter((t) => !t.owned)
    .map((t) =>
      t.hintLv == null ? pricesOf(t.base, discount) : [hintCost(t.base, t.hintLv, discount)],
    );
  return own != null && own <= cost && fits(cost - own, lower);
}

/**
 * 화면 비용이 나올 수 있는 힌트 Lv들(상태 할인 0·4·10과 하위 단계의 힌트·습득을 모두 따져 본다).
 * 비어 있으면 이 스킬의 비용이 아니다. 하나뿐이면 비용만으로 힌트 Lv를 안다.
 */
export function hintLvsForCost(skills: BudgetSkills, id: string, cost: number): number[] {
  const base = skills.byId(id)?.cost;
  if (base == null || !Number.isInteger(cost) || cost <= 0) return [];
  const lower = purchaseLower(skills, id).map((l) => skills.byId(l)?.cost ?? null);
  const found = new Set<number>();
  for (const discount of STATUS_DISCOUNTS) {
    const options = lower.map((l) => [0, ...pricesOf(l, discount)]);
    pricesOf(base, discount).forEach((own, lv) => {
      if (own != null && own <= cost && fits(cost - own, options)) found.add(lv);
    });
  }
  return [...found].sort((a, b) => a - b);
}

/** 자료에 기본 비용이 없을 때 비용으로 볼 범위(실제 비용은 가장 싼 스킬도 40을 넘는다) */
const UNKNOWN_BASE_COST = { min: 40, max: 999 } as const;

/**
 * 화면에서 읽은 숫자가 그 스킬의 비용일 수 있는지.
 * 자료에 기본 비용이 없으면(새로 나온 계승 스킬 등) 확인할 수 없으므로 범위만 본다.
 */
export function isPossibleCost(skills: BudgetSkills, id: string, cost: number): boolean {
  if (skills.byId(id)?.cost != null) return hintLvsForCost(skills, id, cost).length > 0;
  return Number.isInteger(cost) && cost >= UNKNOWN_BASE_COST.min && cost <= UNKNOWN_BASE_COST.max;
}

type Valuation = ProfileLike['skills'][number];

/** 값이 있는 점수(값을 낸 평가기가 없으면 null) */
const scoreOf = (v: Valuation | null): number | null =>
  v && v.suitable && v.confidence !== 'none' ? v.score : null;

/** 제외 사유를 정하는 데 필요한 사실 */
interface ReasonFacts {
  known: boolean;
  reviewed: boolean;
  /** 계산에 쓸 수 있는 비용이 있음 */
  hasCost: boolean;
  hasProfile: boolean;
  valuation: Valuation | null;
  /** 앞에 같은 스킬 행이 있음 */
  duplicate: boolean;
  /** 이 스킬을 이미 습득함 */
  owned: boolean;
  /** 이 스킬을 대신하는 상위·진화를 습득함 */
  ownedUpper: boolean;
  /** 목표에서 제외함(직접 우선 구매로 정했으면 아니다) */
  excluded: boolean;
  /** 같은 계열에 확인 안 된 습득 행이 있음 */
  familyUnreviewed: boolean;
  /** 습득한 같은 계열의 값을 모름 */
  ownedUnvalued: boolean;
  /** 필수인데 값이 없음(비용만 확보) */
  unvaluedRequired: boolean;
}

/**
 * 계산에서 빼는 사유. 습득·중복·목표 제외가 먼저고, 그다음 이름 → 확인 → 비용 → 목표 → 조건 → 값 → 습득 확인 순서다.
 * 필수인데 값이나 목표만 없으면 빼지 않는다(비용만 확보).
 */
function excludeReason(f: ReasonFacts): ExcludeReason | null {
  if (f.owned) return 'owned';
  if (f.duplicate) return 'duplicate';
  if (f.ownedUpper) return 'owned-upper';
  if (f.excluded) return 'excluded';
  if (!f.known) return 'unresolved';
  if (!f.reviewed) return 'unreviewed';
  if (!f.hasCost) return 'no-cost';
  if (!f.hasProfile) return f.unvaluedRequired ? null : 'no-goal';
  if (f.valuation && !f.valuation.suitable) return 'unsuitable';
  if (scoreOf(f.valuation) == null) return f.unvaluedRequired ? null : 'no-value';
  if (f.familyUnreviewed) return 'owned-family-unreviewed';
  return f.ownedUnvalued ? 'owned-unvalued' : null;
}

/** 습득한 같은 계열이 이미 내고 있는 몫. 상위 단계가 하위를 대신하므로 후보에서 뺀다 */
interface OwnedShare {
  score: number;
  recoveryPct: number;
  lateAccel: boolean;
  /** 값을 모르는 습득 스킬이 있음 */
  unvalued: boolean;
}

function ownedShare(owned: readonly (Valuation | null)[]): OwnedShare {
  const scores = owned.map(scoreOf);
  const suitable = owned.filter((v): v is Valuation => !!v?.suitable);
  return {
    score: Math.max(0, ...scores.map((s) => s ?? 0)),
    recoveryPct: Math.max(0, ...suitable.map(countedRecovery)),
    lateAccel: suitable.some((v) => v.lateAccel),
    unvalued: scores.some((s) => s == null),
  };
}

const contributionOf = (v: Valuation | null | undefined): Contribution => ({
  recoveryPct: v?.suitable ? countedRecovery(v) : 0,
  accel: v?.suitable && v.lateAccel ? 1 : 0,
});

/** 목표 프로필에서 온 후보 값: 등급·분류와, 습득분을 뺀 균형 기여 */
function profileFields(v: Valuation | null, owned: OwnedShare) {
  return {
    grade: v?.grade ?? null,
    category: v?.category ?? null,
    recoveryPct: v?.suitable
      ? Math.max(0, Math.round((countedRecovery(v) - owned.recoveryPct) * 10) / 10)
      : 0,
    recoveryTiming: v?.recoveryTiming ?? null,
    lateAccel: v?.suitable ? v.lateAccel && !owned.lateAccel : false,
    suitable: v?.suitable ?? false,
  };
}

/**
 * 행 → 후보. 습득한 행은 후보에서 빠지고 같은 계열 가치 계산에만 쓰인다.
 */
export function prepareCandidates(
  rows: readonly BudgetRow[],
  { skills, profile, discount = 0 }: PrepareOptions,
): Candidate[] {
  const valuation = (id: string) =>
    profile ? (profile.skills[profile.index[id] ?? -1] ?? null) : null;
  const ownedReviewed = rows.filter(
    (r) => r.owned && r.reviewed && r.skillId && skills.byId(r.skillId),
  );
  const ownedIds = new Set(ownedReviewed.map((r) => r.skillId!));
  /** 습득한 상위·진화가 대신하는 스킬. 게임에서 다시 살 수 없다 */
  const replaced = new Set([...ownedIds].flatMap((id) => coveredBy(skills, id)));
  const evolved = new Set(
    [...ownedIds].filter((id) => baseOf(skills, id) !== id).map((id) => baseOf(skills, id)),
  );
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const r of rows) {
    if (r.owned) continue;
    const id = r.skillId ?? '';
    const skill = id ? skills.byId(id) : undefined;
    const root = baseOf(skills, id);
    const familyIds = id ? skills.family(root) : [];
    const family = new Set(familyIds.length ? familyIds : [root]);
    const inFamily = (o: string) => family.has(baseOf(skills, o));
    const v = skill ? valuation(id) : null;
    const prices = tierPrices(r, rows, skills);
    const expectedCost = prices && priceOf(prices, discount);
    const onScreen = r.cost == null && r.reviewed && !prices?.self.owned ? r.screenCost : null;
    // 자료에 기본 비용이 없는 계승 스킬은 견줄 것이 없어, 확인한 화면 비용이 유일한 값이다
    const screenOnly =
      onScreen != null &&
      !!skill?.inherited &&
      skill.cost == null &&
      isPossibleCost(skills, id, onScreen);
    const fromScreen =
      screenOnly ||
      (onScreen != null && prices != null && screenCostFits(prices, onScreen, discount));
    const rawCost = r.cost ?? (fromScreen ? r.screenCost : expectedCost);
    const cost = isCost(rawCost) ? rawCost : null;
    const cheapest =
      prices &&
      priceOf(
        { ...prices, lower: prices.lower.map((t) => ({ ...t, hintLv: t.hintLv ?? 5 })) },
        discount,
      );
    const sameOwned = ownedReviewed.filter((o) => inFamily(o.skillId!));
    // 약점 단계(×·서투름 등)는 내는 몫이 없다. 값을 모르는 스킬로 보면 같은 계열을 추천하지 못한다
    const working = sameOwned
      .map((o) => o.skillId!)
      .filter((o) => skills.byId(o)?.harm !== 'penalty');
    const owned = ownedShare(working.map(valuation));
    const keeps = working
      .filter((o) => !replaced.has(o))
      .map((o) => contributionOf(valuation(o)))
      .reduce(
        (n, c) => ({ recoveryPct: n.recoveryPct + c.recoveryPct, accel: n.accel + c.accel }),
        {
          recoveryPct: 0,
          accel: 0,
        },
      );

    const score = scoreOf(v);
    const value = score == null ? null : Math.max(0, score - owned.score);
    const unvaluedRequired = r.required && value == null;
    const reason = excludeReason({
      known: !!skill,
      reviewed: r.reviewed,
      hasCost: cost != null,
      hasProfile: !!profile,
      valuation: v,
      duplicate: !!id && seen.has(id),
      owned: ownedIds.has(id),
      // 한 스킬은 한 갈래로만 진화한다
      ownedUpper: replaced.has(id) || (root !== id && evolved.has(root)),
      excluded:
        !!v?.reasons.some((x) => x.code === 'excluded') && !(r.required && r.requiredByUser),
      familyUnreviewed: rows.some(
        (o) => o.owned && !o.reviewed && !!o.skillId && inFamily(o.skillId),
      ),
      ownedUnvalued: owned.unvalued,
      unvaluedRequired,
    });
    const met = reason === 'owned-upper' || reason === 'excluded';
    if (id) seen.add(id);
    // 값이 있으면 조건에 맞는 스킬이라(scoreOf) 비율을 그대로 쓴다
    const ratio = value != null && cost != null && cost > 0 ? value / cost : null;
    out.push({
      key: r.key,
      id,
      name: skill?.name ?? r.name,
      group: [...family].sort().join(','),
      covers: skill ? coveredBy(skills, id) : [],
      cost,
      costLow: r.cost == null && !fromScreen && cost != null ? (cheapest ?? cost) : cost,
      autoCost: r.cost == null,
      expectedCost,
      costStatus: screenOnly
        ? 'screen-only'
        : fromScreen
          ? 'match'
          : costCheck(expectedCost, r.screenCost).status,
      value,
      net: score == null ? null : score - owned.score,
      ratio,
      referenceRatio: ratio,
      // 이미 가졌거나 목표에서 뺀 스킬은 확보할 것이 없다
      required: r.required && !met,
      unvaluedRequired: unvaluedRequired && !met,
      reason,
      ...profileFields(v, owned),
      keeps,
      gives: contributionOf(v),
    });
  }
  return out;
}
