/** 겹치는 스킬을 이 목표의 인자작에서 빼기·다시 넣기(FAC-12 2단계). 저장과 덱 계산은 덱 기능이 한다 */
import { intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import { om } from './messages.ts';
import type { OverlapRow } from './model.ts';

const send = async (goalId: string, skillId: string, excluded: boolean): Promise<boolean> => {
  try {
    await intents.send('deck.setFactorExcluded', { goalId, skillId, excluded });
    return true;
  } catch {
    toast.error(om.saveFailed);
    return false;
  }
};

/** 마지막 되돌리기 토스트. 여러 스킬을 잇달아 뺄 때 쌓이지 않게 앞의 것은 닫는다(줄의 단추로도 되돌릴 수 있다) */
let last = 0;

/** 바꾸고 [되돌리기]를 띄운다. 그 사이 목표를 바꿔도 누를 때의 목표를 되돌린다 */
export async function setExcluded(
  goalId: string,
  { skillId, name }: Pick<OverlapRow, 'skillId' | 'name'>,
  excluded: boolean,
): Promise<void> {
  if (!(await send(goalId, skillId, excluded))) return;
  toast.dismiss(last);
  last = toast.success(excluded ? om.excluded(name) : om.included(name), {
    duration: 8000,
    action: { label: om.undo, onClick: () => void send(goalId, skillId, !excluded) },
  });
}
