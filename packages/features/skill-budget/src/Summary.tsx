/** 추천에 대해 알릴 것(오류, 확인할 우선 구매, 균형)과 계산 근거 */
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { Badge, Collapsible, HelpIcon, Notice } from '@uma/ui';
import { m } from './messages.ts';
import { budgetState, currentPlan, guideTargets } from './state.ts';
import { needsCheck } from './view.ts';

/** 추천에 든 그 분야 스킬 수(회복량이 있는 스킬 / 종반 가속 스킬) */
const pickedIn = (
  items: readonly { recoveryPct: number; lateAccel: boolean }[],
  kind: 'recovery' | 'acceleration',
) => items.filter((c) => (kind === 'recovery' ? c.recoveryPct > 0 : c.lateAccel)).length;

export function Summary() {
  const plan = currentPlan.value;
  const r = plan?.result;
  if (!r) return null;
  // 확인하면 계산에 들어가는 것만 알린다(조건이 맞지 않는 스킬은 계산 제외 목록에 있다)
  // 추천이 하나도 없으면 제목과 큰 버튼이 확인하라고 말한다
  const held = r.ok && r.items.length ? plan.held.filter(needsCheck).map((c) => c.name) : [];
  if (!r.ok)
    return (
      <p class="uma-field__error" role="alert">
        {m.error(r.error)}
      </p>
    );
  // 추천한 것이 없으면 균형을 말할 것도 없다
  const balance = r.items.length ? r.balance : [];
  if (!held.length && !balance.length) return null;
  return (
    <div class="spb-stack spb-stack--tight">
      {held.length > 0 && <Notice tone="warn">{m.held(held)}</Notice>}
      {balance.length > 0 && (
        <div class="spb-stack spb-stack--tight" role="status" data-testid="spb-balance">
          {balance.some((b) => b.met) && (
            <div class="spb-row">
              {balance
                .filter((b) => b.met)
                .map((b) => (
                  <Badge key={b.kind} tone="ok" icon="check">
                    {m.balance.met(b)}
                  </Badge>
                ))}
            </div>
          )}
          {balance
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
    <Collapsible title={m.basis.title} look="row">
      <ul class="spb-list uma-muted">
        {profile && <li>{m.basis.goal(profile.goal.name, m.paces[profile.goal.pace] ?? '')}</li>}
        <li>
          {profile ? m.basis.valuator(profile.valuator.measured) : m.basis.noGoal}{' '}
          {profile && <HelpIcon>{m.goal.valueHelp}</HelpIcon>}
        </li>
        <li>{m.basis.formula}</li>
        <li>{m.basis.order(s.balance && !!profile, guide)}</li>
        <li>{m.basis.reference}</li>
      </ul>
    </Collapsible>
  );
}
