/** 저장과 다른 기능에 보내는 요청(deck.designFor) */
import { intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { editRunner } from './model.ts';
import { runnersState } from './state.ts';
import type { Runner, RunnersState } from './store.ts';

/** 저장. 실패하면 알리고 false */
export const save = (fn: (s: RunnersState) => RunnersState): Promise<boolean> =>
  runnersState.update(fn).then(
    () => true,
    () => (toast.error(m.saveFailed), false),
  );

export const saveRunner = (id: string, fn: (r: Runner) => Runner): Promise<boolean> =>
  save((s) => editRunner(s, id, fn));

export const canFindCards = () => intents.has('deck.designFor');

/** 없는 스킬을 덱으로 넘긴다. 덱은 고정한 카드를 비우고 이 계획으로 바꾼다 */
export async function findCards(cardId: string, targetSkills: string[]): Promise<void> {
  try {
    await intents.send('deck.designFor', { cardId, targetSkills });
  } catch {
    toast.error(m.deck.failed);
  }
}
