/** 목표가 없을 때만 보이는 행. 정한 목표는 상단 바와 계산 근거에 있다 */
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { LinkList, LinkRow } from '@uma/ui';
import { m } from './messages.ts';

export function GoalLine() {
  if (activeGoalProfile.value || goalProfileStatus.value === 'loading') return null;
  return (
    <LinkList label={m.goal.set} plain>
      <LinkRow href="#/goal" icon="target" description={m.goal.noneHint}>
        {m.goal.set}
      </LinkRow>
    </LinkList>
  );
}
