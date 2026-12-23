/** 점검 목록: 부족 → 확인 필요 → 충족. 같은 상태 안에서는 고유·진화 발동이 맨 앞이다 */
import type { AptitudeTarget, BalanceRule, StatKeyName } from '@uma/schema/goal';
import type { AptitudeKey } from '../grades/index.ts';
import {
  evaluateBalance,
  targetAptitudeKeys,
  type RuleResult,
  type StaminaVerdict,
} from '../goal/index.ts';
import type {
  CheckStatus,
  Coverage,
  MissingSkill,
  RunnerCheck,
  RunnerContext,
  RunnerInput,
  RunnerStamina,
  StatRow,
  TriggerNeed,
} from './types.ts';

const avoids = (v: StaminaVerdict) => v === 'ample' || v === 'avoid';

export function staminaStatus(s: RunnerStamina): CheckStatus {
  if (s.kind === 'missing') return 'unknown';
  if (avoids(s.result.verdict)) return 'pass';
  // 판정 구간에 걸치는 회복이 언제 발동하느냐에 달렸다
  return s.best && avoids(s.best.verdict) ? 'unknown' : 'fail';
}

function ruleChecks(
  runner: RunnerInput,
  { profile }: Pick<RunnerContext, 'profile'>,
  ownedIds: readonly string[],
): RunnerCheck[] {
  const keys: Record<AptitudeTarget, AptitudeKey> = targetAptitudeKeys({
    ...profile.race,
    pace: profile.goal.pace,
  });
  const { rules } = evaluateBalance(
    {
      // 스킬을 하나도 넣지 않았으면 부족이 아니라 모르는 것이다
      ...(ownedIds.length > 0 ? { skillIds: ownedIds } : {}),
      aptitudes: {
        ground: runner.aptitudes[keys.ground],
        distance: runner.aptitudes[keys.distance],
        style: runner.aptitudes[keys.style],
      },
    },
    profile,
  );
  const byId = new Map<string, RuleResult>(rules.map((r) => [r.ruleId, r]));
  return profile.balance.flatMap((rule: BalanceRule): RunnerCheck[] => {
    const result = byId.get(rule.id);
    if (!rule.enabled || !result) return [];
    const status = result.status === 'skip' ? 'unknown' : result.status;
    if (rule.kind === 'aptitude')
      return [
        { kind: 'aptitude', status, target: rule.target, key: keys[rule.target], rule: result },
      ];
    if (rule.kind === 'recovery' || rule.kind === 'acceleration')
      return [{ kind: rule.kind, status, rule: result }];
    return [];
  });
}

function statsCheck(rows: readonly StatRow[]): RunnerCheck[] {
  const aimed = rows.filter((r) => r.target != null);
  if (aimed.length === 0) return [];
  const pick = (f: (r: StatRow) => boolean): StatKeyName[] => aimed.filter(f).map((r) => r.key);
  const short = pick((r) => r.diff != null && r.diff < 0);
  const empty = pick((r) => r.value == null);
  const status = short.length > 0 ? 'fail' : empty.length > 0 ? 'unknown' : 'pass';
  return [{ kind: 'stats', status, short, empty }];
}

function requiredCheck(
  { have, total }: Coverage,
  missing: readonly MissingSkill[],
  hasSkills: boolean,
): RunnerCheck[] {
  if (total === 0) return [];
  const gone = missing.filter((s) => s.grade === 'required');
  const sure = gone.some((s) => s.state !== 'maybe-evolved');
  const status = have === total ? 'pass' : sure && hasSkills ? 'fail' : 'unknown';
  return [{ kind: 'required', status, have, total }];
}

const ORDER: Record<CheckStatus, number> = { fail: 0, unknown: 1, pass: 2 };

export function buildChecks(
  runner: RunnerInput,
  ctx: Pick<RunnerContext, 'profile'>,
  parts: {
    ownedIds: readonly string[];
    needs: readonly TriggerNeed[];
    missing: readonly MissingSkill[];
    required: Coverage;
    stats: readonly StatRow[];
    stamina: RunnerStamina;
  },
): RunnerCheck[] {
  const hasSkills = parts.ownedIds.length > 0;
  const rules = ruleChecks(runner, ctx, parts.ownedIds);
  const of = (kind: RunnerCheck['kind']) => rules.filter((r) => r.kind === kind);
  const list: RunnerCheck[] = [
    ...parts.needs.map((need): RunnerCheck => {
      const status = need.owned ? 'pass' : hasSkills ? 'fail' : 'unknown';
      return { kind: 'trigger', status, need };
    }),
    ...requiredCheck(parts.required, parts.missing, hasSkills),
    ...of('aptitude'),
    { kind: 'stamina', status: staminaStatus(parts.stamina) },
    ...of('recovery'),
    ...of('acceleration'),
    ...statsCheck(parts.stats),
  ];
  return list.sort((a, b) => ORDER[a.status] - ORDER[b.status]);
}
