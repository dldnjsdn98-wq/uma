/** 추천 요약(사용·남는 Pt·균형)과 계산 근거 */
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { ExcludeReason } from '@uma/domain/budget';
import { Badge, Collapsible, Notice, Stat, StatRow } from '@uma/ui';
import { m } from './messages.ts';
import { budgetState, currentPlan, guideTargets } from './state.ts';
import { fmtInt } from './view.ts';

/** 추천에 든 그 분야 스킬 수(회복량이 있는 스킬 / 종반 가속 스킬) */
const pickedIn = (
  items: readonly { recoveryPct: number; lateAccel: boolean }[],
  kind: 'recovery' | 'acceleration',
) => items.filter((c) => (kind === 'recovery' ? c.recoveryPct > 0 : c.lateAccel)).length;

/** 사람이 확인하면 풀리는 제외 사유 */
const NEEDS_CHECK: ReadonlySet<ExcludeReason> = new Set(['unresolved', 'unreviewed', 'no-cost']);

export function Summary() {
  const plan = currentPlan.value;
  const s = budgetState.value.value;
  const r = plan?.result;
  if (!r) return null;
  // 확인하면 계산에 들어가는 것만 알린다(조건이 맞지 않는 스킬은 계산 제외 목록에 있다)
  const held = plan.held.filter((c) => NEEDS_CHECK.has(c.reason!)).map((c) => c.name);
  if (!r.ok)
    return (
      <p class="uma-field__error" role="alert">
        {m.error(r.error)}
      </p>
    );
  return (
    <div class="spb-stack">
      <StatRow>
        <Stat label={m.stats.used} value={fmtInt(r.cost)} unit={`/ ${fmtInt(s.points)} Pt`} />
        <Stat label={m.stats.left} value={fmtInt(r.remaining)} unit="Pt" accent />
        <Stat label={m.stats.picks} value={r.items.length} unit={m.stats.picksUnit} />
      </StatRow>
      {held.length > 0 && <Notice tone="warn">{m.held(held)}</Notice>}
      {r.balance.length > 0 && (
        <div class="spb-stack spb-stack--tight" role="status" data-testid="spb-balance">
          {r.balance.some((b) => b.met) && (
            <div class="spb-row">
              {r.balance
                .filter((b) => b.met)
                .map((b) => (
                  <Badge key={b.kind} tone="ok" icon="check">
                    {m.balance.met(b)}
                  </Badge>
                ))}
            </div>
          )}
          {r.balance
            .filter((b) => !b.met)
            .map((b) => (
              <Notice key={b.kind} tone="warn">
                {m.balance.short(b.kind, pickedIn(r.items, b.kind))}
              </Notice>
            ))}
        </div>
      )}
    </div>
  );
}

/** 계산 근거(SPB-01·05): 평가기, 효율 공식, 고르는 순서. 접어 둔다 */
export function Basis() {
  const profile = activeGoalProfile.value;
  const s = budgetState.value.value;
  const guide = (guideTargets.value?.prioritizedSkillIds.length ?? 0) > 0;
  return (
    <Collapsible title={m.basis.title}>
      <ul class="spb-list uma-muted">
        <li>{profile ? m.basis.valuator(profile.valuator.measured) : m.basis.noGoal}</li>
        <li>{m.basis.formula}</li>
        <li>{m.basis.order(s.balance && !!profile, guide)}</li>
        <li>{m.basis.reference}</li>
      </ul>
    </Collapsible>
  );
}
