/**
 * 구입장 계산 한 번에: 행 → 후보 준비 → 균형 목표 → 배분 → 균형 평가.
 */
import type { BalanceRule, GoalProfile } from '@uma/schema/goal';
import { evaluateBalance, type BalanceResult } from '../goal/balance.ts';
import {
  optimizeBudget,
  type BalanceTargets,
  type OptimizeError,
  type OptimizeResult,
  type OptimizeSuccess,
} from './optimize.ts';
import {
  countedRecovery,
  prepareCandidates,
  type BudgetRow,
  type BudgetSkills,
  type Candidate,
  type ProfileLike,
} from './prepare.ts';

type BalanceProfile = ProfileLike & Pick<GoalProfile, 'balance'>;

/** 습득한 스킬 id(확인한 행만) */
export const ownedSkillIds = (rows: readonly BudgetRow[]): string[] =>
  rows.filter((r) => r.owned && r.reviewed && r.skillId).map((r) => r.skillId!);

type Tiers = Pick<BudgetSkills, 'lower'> & Partial<Pick<BudgetSkills, 'byId'>>;

/**
 * 같은 계열의 상·하위를 함께 습득했으면 상위만 남긴다. 게임에서 상위가 하위를 대신하므로
 * 하위의 회복량·가속까지 세면 균형이 채워진 것처럼 보인다(D250). 진화도 진화 전 스킬을 대신한다
 */
export function topTiers(ids: readonly string[], skills: Tiers): string[] {
  const replaced = new Set(
    ids.flatMap((id) => {
      const base = skills.byId?.(id)?.evolvesFrom?.skillId;
      return [...skills.lower(id), ...(base ? [base, ...skills.lower(base)] : [])];
    }),
  );
  return ids.filter((id) => !replaced.has(id));
}

/**
 * 프로필의 균형 규칙 중 구입으로 채울 수 있는 것(회복량·종반 가속)과 습득 스킬로 이미 채운 양.
 * 온존 판정 구간 뒤에 발동하는 회복('after')은 회복량에 셈하지 않는다.
 * 체감(diminishing)은 제약이 아니라 점수 규칙이고, 적성은 구입으로 바꿀 수 없어 빠진다.
 */
export function balanceTargets(
  profile: BalanceProfile,
  ownedIds: readonly string[],
  rules: readonly BalanceRule[] = profile.balance,
): BalanceTargets {
  const owned = [...new Set(ownedIds)]
    .map((id) => profile.skills[profile.index[id] ?? -1])
    .filter((s) => s != null && s.suitable);
  const out: BalanceTargets = {};
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.kind === 'recovery' && rule.minPct > 0)
      out.recovery = {
        minPct: rule.minPct,
        ownedPct: owned.reduce((n, s) => n + (s ? countedRecovery(s) : 0), 0),
      };
    if (rule.kind === 'acceleration' && rule.minCount > 0)
      out.acceleration = {
        minCount: rule.minCount,
        ownedCount: owned.filter((s) => s?.lateAccel).length,
      };
  }
  return out;
}

/**
 * 습득 + 추천 스킬 중 실제로 남는 것. 같은 계열 상위를 사면 습득한 하위를 대신하므로
 * 하위는 빼고 센다(회복량·가속이 이중으로 세어지지 않게).
 */
export function effectiveSkillIds(
  owned: readonly string[],
  picked: readonly { id: string }[],
  skills: Pick<BudgetSkills, 'family'> & Partial<Pick<BudgetSkills, 'byId'>>,
): string[] {
  const replaced = new Set(
    picked.flatMap((p) => {
      const base = skills.byId?.(p.id)?.evolvesFrom?.skillId;
      return [...skills.family(p.id), ...(base ? skills.family(base) : [])];
    }),
  );
  return [...owned.filter((id) => !replaced.has(id)), ...picked.map((p) => p.id)];
}

export interface PlanOptions {
  skills: BudgetSkills;
  profile: BalanceProfile | null;
  discount?: number;
  /** 균형 규칙 적용(기본 true). false면 ① 필수 → ③ 가치 최대만 */
  balance?: boolean;
  /** 공략 우선순위(스킬 id, 앞이 높음. domain/guides의 prioritizedSkillIds). 없으면 가치만 */
  priority?: readonly string[];
  /**
   * 자동으로 우선 구매가 된 행의 key(레어·계승, 목표가 요구하는 스킬). 아직 계산할 수 없으면(확인 전 등)
   * 오류로 전체 추천을 막지 않고 그 행만 뺀다. 직접 정한 우선 구매는 전처럼 오류로 알린다
   */
  autoRequired?: ReadonlySet<string>;
  /** autoRequired 가운데 금색·계승이라서 기본으로 켜진 행의 key. 예산이 모자라면 먼저 양보한다 */
  softRequired?: ReadonlySet<string>;
}

/** 추천을 내지 못한 까닭. 이때 남는 Pt와 균형은 평가하지 않은 것이다 */
export type PlanError =
  | Exclude<OptimizeError, { code: 'required-over' }>
  | (Extract<OptimizeError, { code: 'required-over' }> & {
      /** 하위 힌트를 몰라 비싸게 잡은 비용이 있어 실제로는 살 수도 있음 */
      unsure: boolean;
      /** 가장 싸게 잡았을 때 모자란 Pt(short는 가장 비싸게 잡았을 때). unsure면 0 이하 */
      least: number;
    })
  /** 보유 Pt를 모름. 우선 구매에 필요한 Pt만 안다(least는 가장 싸게 잡았을 때) */
  | { code: 'points-unknown'; required: number; least: number };

export type PlanResult = OptimizeSuccess<Candidate> | { ok: false; error: PlanError };

/** 우선 구매를 모두 살 수 없을 때의 대안 */
export interface RelaxedPlan {
  /** soft = 금색·계승 기본 우선만 풀었음, partial = 꼭 필요한 것도 일부만 확보함 */
  kind: 'soft' | 'partial';
  result: OptimizeSuccess<Candidate>;
  report: BalanceResult | null;
  /** 이번에 사지 못하는 우선 구매 */
  dropped: Candidate[];
  /** 뺐지만 못 산다고 할 수 없는 우선 구매: 하위 힌트를 몰라 비싸게 잡았고, 싸게 잡으면 예산에 든다 */
  maybe: Candidate[];
}

/** 계산 대상인데 고르지 않은 까닭 */
export type SkipReason =
  /** 고른 스킬이 이 스킬을 포함하거나 대신함 */
  | { code: 'covered'; by: string }
  /** 같은 계열의 다른 스킬을 고름 */
  | { code: 'family'; by: string }
  /** 지금보다 나아지지 않음 */
  | { code: 'worthless' }
  /** 남는 Pt로는 살 수 없음. unsure = 하위 힌트를 몰라 비싸게 잡은 것이라 실제로는 살 수도 있음, least = 가장 싸게 잡았을 때 모자란 Pt */
  | { code: 'short'; short: number; least: number; unsure: boolean }
  /** 살 수는 있지만 다른 조합이 낫다 */
  | { code: 'outranked' };

export interface BudgetPlan {
  candidates: Candidate[];
  result: PlanResult;
  /** 습득 + 추천 스킬의 균형 평가(목표가 없거나 실패면 null) */
  report: BalanceResult | null;
  /** 자동 우선 구매지만 아직 계산할 수 없어 뺀 후보 */
  held: Candidate[];
  /** 우선 구매 비용이 보유 Pt를 넘을 때의 대안(그 밖에는 null) */
  relaxed: RelaxedPlan | null;
  /** 행 key → 고르지 않은 까닭(보이는 조합 기준) */
  skips: Record<string, SkipReason>;
}

/** 우선 구매의 세기: 직접 정함 > 목표(필수·진화·발동 조건) > 금색·계승 기본 */
const LEVELS = { user: 0, goal: 1, soft: 2 } as const;
interface Must {
  c: Candidate;
  level: keyof typeof LEVELS;
}

/** 먼저 확보할 순서: 세기 → 목표가 필수로 정한 것 → 가치 → 싼 것 */
const mustOrder = (a: Must, b: Must) =>
  LEVELS[a.level] - LEVELS[b.level] ||
  Number(b.c.grade === 'required') - Number(a.c.grade === 'required') ||
  (b.c.net ?? -Infinity) - (a.c.net ?? -Infinity) ||
  (a.c.cost ?? 0) - (b.c.cost ?? 0) ||
  0;

/**
 * 같은 계열의 우선 구매를 하나로 줄인다. 상위가 하위를 포함하면 상위만 남기고,
 * 함께 살 수 없으면(진화 갈래) 앞선 것만 남긴다. 직접 정한 둘이 부딪히면 고를 수 없어 clash로 알린다
 */
function settleMusts(musts: readonly Must[]): { kept: Must[]; clash: string | null } {
  const kept = new Map<string, Must>();
  let clash: string | null = null;
  for (const m of [...musts].sort(mustOrder)) {
    const prev = kept.get(m.c.group);
    if (!prev || m.c.covers.includes(prev.c.id)) kept.set(m.c.group, m);
    else if (!prev.c.covers.includes(m.c.id) && prev.level === 'user' && m.level === 'user')
      clash ??= m.c.group;
  }
  return { kept: [...kept.values()], clash };
}

const costSum = (musts: readonly Must[], of: (c: Candidate) => number | null) =>
  musts.reduce((n, m) => n + (of(m.c) ?? 0), 0);

/** 예산 안에 드는 만큼 앞에서부터 확보한다 */
function fitMusts(musts: readonly Must[], points: number): Must[] {
  let got: Must[] = [];
  for (const m of [...musts].sort(mustOrder)) {
    const next = [...got, m];
    if (costSum(settleMusts(next).kept, (c) => c.cost) <= points) got = next;
  }
  return got;
}

/** 우선 구매를 kept로만 둔 후보 */
function withMusts(candidates: readonly Candidate[], kept: readonly Must[]): Candidate[] {
  const keys = new Set(kept.map((m) => m.c.key));
  return candidates.map((c) => {
    const required = keys.has(c.key) || (c.required && c.reason != null);
    return required === c.required
      ? c
      : { ...c, required, unvaluedRequired: required && c.value == null };
  });
}

/** 고르지 않은 까닭 */
function skipReasons(
  candidates: readonly Candidate[],
  { items, cost, remaining }: OptimizeSuccess<Candidate>,
  maybe: readonly Candidate[] = [],
): Record<string, SkipReason> {
  // 고른 것의 비용도 비싸게 잡은 것일 수 있다. 가장 싸게 잡으면 이만큼 남는다
  const most = cost + remaining - items.reduce((n, c) => n + (c.costLow ?? 0), 0);
  const maybeKeys = new Set(maybe.map((c) => c.key));
  const picked = new Set(items.map((c) => c.key));
  const byGroup = new Map(items.map((c) => [c.group, c]));
  const out: Record<string, SkipReason> = {};
  for (const c of candidates) {
    if (c.reason || picked.has(c.key)) continue;
    const by = byGroup.get(c.group);
    if (by) out[c.key] = { code: by.covers.includes(c.id) ? 'covered' : 'family', by: by.id };
    else if (
      c.net != null &&
      c.net <= 0 &&
      c.gives.recoveryPct <= c.keeps.recoveryPct &&
      c.gives.accel <= c.keeps.accel
    )
      out[c.key] = { code: 'worthless' };
    else if (c.cost != null && c.cost > remaining) {
      const least = (c.costLow ?? c.cost) - most;
      const unsure = maybeKeys.has(c.key) || least <= 0;
      out[c.key] = { code: 'short', short: c.cost - remaining, least, unsure };
    } else out[c.key] = { code: 'outranked' };
  }
  return out;
}

/** 목표가 요구하는 진화의 진화 전 스킬. 이것을 배워야 진화할 수 있다 */
const requiredEvolutionBases = (profile: ProfileLike | null, skills: BudgetSkills): Set<string> =>
  new Set(
    (profile?.skills ?? [])
      .filter((s) => s.grade === 'required')
      .flatMap((s) => skills.byId(s.skillId)?.evolvesFrom?.skillId ?? []),
  );

/** 목표 주자가 쓸 수 있는 진화의 진화 전 스킬 id → 진화 스킬 id. 자동 우선 구매에 쓴다 */
export function runnerEvolutionBases(
  profile: ProfileLike | null,
  skills: Pick<BudgetSkills, 'byId'>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of profile?.skills ?? []) {
    if (!s.suitable || !s.reasons.some((r) => r.code === 'runner')) continue;
    if (s.reasons.some((r) => r.code === 'excluded')) continue;
    const base = skills.byId(s.skillId)?.evolvesFrom?.skillId;
    if (base && !out.has(base)) out.set(base, s.skillId);
  }
  return out;
}

export function planBudget(
  rows: readonly BudgetRow[],
  /** null = 아직 모름(0 Pt와 다르다) */
  points: number | null,
  {
    skills,
    profile,
    discount = 0,
    balance = true,
    priority = [],
    autoRequired,
    softRequired,
  }: PlanOptions,
): BudgetPlan {
  const byUser = new Set(rows.filter((r) => r.requiredByUser).map((r) => r.key));
  const prepared = prepareCandidates(
    rows.map((r) => (r.required && !autoRequired?.has(r.key) ? { ...r, requiredByUser: true } : r)),
    { skills, profile, discount },
  );
  const held = prepared.filter((c) => c.required && c.reason != null && !!autoRequired?.has(c.key));
  const heldKeys = new Set(held.map((c) => c.key));
  const open = prepared.map((c) =>
    heldKeys.has(c.key) ? { ...c, required: false, unvaluedRequired: false } : c,
  );

  const bases = requiredEvolutionBases(profile, skills);
  const musts = open.flatMap((c): Must[] => {
    if (c.reason) return [];
    if (c.required && !autoRequired?.has(c.key)) return [{ c, level: 'user' }];
    const goal = !byUser.has(c.key) && (c.grade === 'required' || bases.has(c.id));
    if (goal || (c.required && !softRequired?.has(c.key))) return [{ c, level: 'goal' }];
    return c.required ? [{ c, level: 'soft' }] : [];
  });
  const { kept, clash } = settleMusts(musts);
  const candidates = withMusts(open, kept);

  const owned = topTiers(ownedSkillIds(rows), skills);
  const targets = balance && profile ? balanceTargets(profile, owned) : null;
  const evaluate = (items: readonly Candidate[]) =>
    profile
      ? evaluateBalance({ skillIds: effectiveSkillIds(owned, items, skills) }, profile)
      : null;
  const base = { candidates, held, relaxed: null, skips: {} };
  const fail = (error: PlanError): BudgetPlan => ({
    ...base,
    result: { ok: false, error },
    report: null,
  });

  if (points == null)
    return fail({
      code: 'points-unknown',
      required: costSum(kept, (c) => c.cost),
      least: costSum(kept, (c) => c.costLow),
    });
  if (clash) return fail({ code: 'required-same-family', group: clash });
  const result: OptimizeResult<Candidate> = optimizeBudget(candidates, points, targets, priority);
  if (result.ok)
    return {
      ...base,
      result,
      report: evaluate(result.items),
      skips: skipReasons(candidates, result),
    };
  if (result.error.code !== 'required-over') return fail(result.error);

  const relaxed = relax();
  const least = costSum(kept, (c) => c.costLow) - points;
  return {
    ...fail({ ...result.error, unsure: least <= 0, least }),
    relaxed,
    skips: relaxed ? skipReasons(candidates, relaxed.result, relaxed.maybe) : {},
  };

  /** 금색·계승 기본 우선을 먼저 풀고, 그래도 넘치면 확보할 수 있는 만큼만 고른다 */
  function relax(): RelaxedPlan | null {
    const hard = musts.filter((m) => m.level !== 'soft');
    const fitting = fitMusts(hard, points!);
    const partial = fitting.length < hard.length;
    // 목표가 없으면 가치를 몰라 견줄 수 없다: 기본 우선 구매를 싼 것부터 담는다
    const wanted = partial || profile ? fitting : fitMusts(musts, points!);
    const chosen = withMusts(candidates, settleMusts(wanted).kept);
    const got = optimizeBudget(
      partial ? chosen.filter((c) => c.required) : chosen,
      points!,
      targets,
      priority,
    );
    if (!got.ok) return null;
    const have = new Set(got.items.flatMap((c) => [c.id, ...c.covers]));
    const bought = musts.filter((m) => have.has(m.c.id));
    const missing = musts.filter((m) => !have.has(m.c.id));
    /** 산 우선 구매에 하나를 더하면, 비싸게 잡아 넘치지만 싸게 잡으면 예산에 드는지 */
    const isMaybe = (m: Must) => {
      const { kept: all } = settleMusts([...bought, m]);
      const sum = (of: (c: Candidate) => number | null) => costSum(all, of);
      return all.includes(m) && sum((c) => c.costLow) <= points! && sum((c) => c.cost) > points!;
    };
    return {
      kind: partial ? 'partial' : 'soft',
      result: got,
      report: evaluate(got.items),
      dropped: missing.filter((m) => !isMaybe(m)).map((m) => m.c),
      maybe: missing.filter(isMaybe).map((m) => m.c),
    };
  }
}
