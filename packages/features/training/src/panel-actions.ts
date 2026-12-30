/** 버블 패널·오버레이의 단추 → 앱에서 할 일(T19b). 앱 화면의 같은 단추와 같은 함수를 부른다. 모르는 이름은 버린다 */
import { closeDeckOffer, loadNear, unlinkDeck } from './deck-match-state.ts';
import { RESULT_SEND } from './overlay-model.ts';
import { closePast, undoPast, usePast } from './past-plan.ts';
import { closeResult, sendPerson } from './result-factors.ts';

const ACTIONS: Record<string, () => void> = {
  'deck-load': loadNear,
  'deck-undo': unlinkDeck,
  'deck-close': closeDeckOffer,
  'past-use': usePast,
  'past-undo': undoPast,
  'past-close': closePast,
  'result-close': closeResult,
};

export function runPanelAction(type: string): void {
  if (type.startsWith(RESULT_SEND)) void sendPerson(type.slice(RESULT_SEND.length));
  else if (Object.hasOwn(ACTIONS, type)) ACTIONS[type]!();
}
