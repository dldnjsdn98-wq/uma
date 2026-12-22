/** 현재 목표 줄, 추천 요약(사용·남는 Pt·균형), 계산 근거 */
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { navigate } from '@uma/runtime';
import {
  Badge,
  Button,
  Collapsible,
  HelpIcon,
  Icon,
  Notice,
  Skeleton,
  Stat,
  StatRow,
} from '@uma/ui';
import { m } from './messages.ts';
import { budgetState, currentPlan, guideTargets } from './state.ts';

export function GoalLine() {
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  if (status === 'loading') return <Skeleton width="12rem" />;
  if (!profile)
    return (
      <div class="spb-row">
        <Badge tone="warn" icon="warning">
          {m.goal.none}
        </Badge>
        <span class="uma-muted">{m.goal.noneHint}</span>
        <Button size="sm" icon="target" onClick={() => navigate('/goal')}>
          {m.goal.set}
        </Button>
      </div>
    );
  return (
    <div class="spb-row">
      <Icon name="target" />
      <span class="uma-strong">{profile.goal.name}</span>
      {!profile.goal.name.includes(m.paces[profile.goal.pace] ?? '') && (
        <Badge>{m.paces[profile.goal.pace]}</Badge>
      )}
      <Badge tone={profile.valuator.measured ? 'ok' : 'neutral'}>
        {profile.valuator.measured ? m.goal.measured : m.goal.estimated}
      </Badge>
      <HelpIcon>{m.goal.valueHelp}</HelpIcon>
      {(guideTargets.value?.prioritizedSkillIds.length ?? 0) > 0 && (
        <Badge tone="accent">{m.goal.guide}</Badge>
      )}
    </div>
  );
}

/** 추천에 든 그 분야 스킬 수(회복량이 있는 스킬 / 종반 가속 스킬) */
const pickedIn = (
  items: readonly { recoveryPct: number; lateAccel: boolean }[],
  kind: 'recovery' | 'acceleration',
) => items.filter((c) => (kind === 'recovery' ? c.recoveryPct > 0 : c.lateAccel)).length;

export function Summary() {
  const plan = currentPlan.value;
  const s = budgetState.value.value;
  const r = plan?.result;
  if (!r) return null;
  if (!r.ok)
    return (
      <p class="uma-field__error" role="alert">
        {m.error(r.error)}
      </p>
    );
  return (
    <div class="spb-stack">
      <StatRow>
        <Stat
          label={m.stats.used}
          value={r.cost.toLocaleString('ko-KR')}
          unit={`/ ${s.points.toLocaleString('ko-KR')} Pt`}
        />
        <Stat label={m.stats.left} value={r.remaining.toLocaleString('ko-KR')} unit="Pt" accent />
        <Stat label={m.stats.picks} value={r.items.length} unit={m.stats.picksUnit} />
      </StatRow>
      {r.balance.length > 0 && (
        <div class="spb-stack spb-stack--tight" role="status" data-testid="spb-balance">
          {r.balance.some((b) => b.met) && (
            <div class="spb-row">
              {r.balance
                .filter((b) => b.met)
                .map((b) => (
                  <Badge key={b.kind} tone="ok" icon="check" title={m.balance.detail(b)}>
                    {m.balance.met[b.kind]}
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
