/** 저장과 다른 기능에 보내는 요청(deck.wantSkills) */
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

export const canFindCards = () => intents.has('deck.wantSkills');

/** 빠진 스킬을 덱의 챙길 스킬(DECK-14)에 더한다. 덱 화면은 받는 쪽이 연다 */
export async function findCards(skillIds: string[]): Promise<void> {
  try {
    const { added, unknown } = await intents.send('deck.wantSkills', { skillIds });
    if (added > 0) toast.success(m.deck.added(added));
    else if (unknown.length < skillIds.length) toast.show(m.deck.already);
    if (unknown.length > 0) toast.show(m.deck.skipped(unknown.length));
  } catch {
    toast.error(m.deck.failed);
  }
}
