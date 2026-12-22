/** 현재 목표 줄: 이름·각질·가치 근거, 목표가 없으면 안내 */
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { navigate } from '@uma/runtime';
import { Badge, Button, HelpIcon, Icon, Skeleton } from '@uma/ui';
import { m } from './messages.ts';
import { guideTargets } from './state.ts';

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
