import { guideChoices } from '@uma/domain/guides';
import { useLoad } from '@uma/runtime';
import type { Goal } from '@uma/schema/goal';
import { Select } from '@uma/ui';
import { editGoal, saveFailed } from './actions.ts';
import { goalGuides } from './data.ts';
import { m } from './messages.ts';

/**
 * 목표에 쓸 공략 고르기. 같은 대회·각질에 공략이 둘 이상일 때만 보인다.
 * used = 지금 목표 프로필이 쓴 공략(고르지 않았을 때 보일 값). 대회가 바뀌면 다시 읽게 key를 준다
 */
export function GuidePick({ goal, used }: { goal: Goal; used: string | null }) {
  const { data } = useLoad(() => goalGuides(goal));
  const choices = guideChoices(data ?? [], goal);
  if (choices.length < 2) return null;
  const value = choices.find((g) => g.key === goal.guideKey)?.key ?? used ?? choices[0]!.key;
  return (
    <div class="goal-pick">
      <Select
        label={m.summary.guidePick}
        value={value}
        options={choices.map((g) => ({ value: g.key, label: g.title }))}
        onChange={(guideKey) =>
          void editGoal(goal.id, (g) => ({ ...g, guideKey })).catch(saveFailed)
        }
      />
    </div>
  );
}
