/** 겹치는 스킬을 이 목표의 인자작에서 빼기·다시 넣기(FAC-12 2단계). 저장과 덱 계산은 덱 기능이 한다 */
import { intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import { om } from './messages.ts';
import type { OverlapRow } from './model.ts';

const send = async (goalId: string, skillIds: readonly string[], excluded: boolean) => {
  try {
    // 덱 설정 하나를 고치는 일이라 차례로 보낸다
    for (const skillId of skillIds)
      await intents.send('deck.setFactorExcluded', { goalId, skillId, excluded });
    return true;
  } catch {
    toast.error(om.saveFailed);
    return false;
  }
};

/** 마지막 되돌리기 토스트. 여러 스킬을 잇달아 뺄 때 쌓이지 않게 앞의 것은 닫는다(줄의 단추로도 되돌릴 수 있다) */
let last = 0;

/**
 * 인자작에서 빼거나, 이미 뺐으면 다시 넣고 [되돌리기]를 띄운다. 그 사이 목표를 바꿔도 누를 때의 목표를 되돌린다.
 * 다시 넣을 때는 따로 뺀 같은 계열까지 함께 넣는다: 하나라도 남으면 덱에서는 계속 빠진다.
 */
export async function toggleExcluded(
  goalId: string,
  { skillId, name, excluded }: Pick<OverlapRow, 'skillId' | 'name' | 'excluded'>,
): Promise<void> {
  const back = excluded.length > 0;
  const ids = back ? excluded : [skillId];
  if (!(await send(goalId, ids, !back))) return;
  toast.dismiss(last);
  last = toast.success(back ? om.included(name) : om.excluded(name), {
    duration: 8000,
    action: { label: om.undo, onClick: () => void send(goalId, ids, back) },
  });
}
