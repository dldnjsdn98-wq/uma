/** 버블 패널·오버레이의 단추 → 앱에서 할 일(T19b). 앱 화면의 같은 단추와 같은 함수를 부른다. 모르는 이름은 버린다 */
import { navigate } from '@uma/runtime';
import { closeDeckOffer, loadNear, unlinkDeck } from './deck-match-state.ts';
import { closeJoin, deckWanted, undoJoinDeck, loadJoinDeck } from './join-deck.ts';
import { JOIN_USE, RESULT_SEND } from './overlay-model.ts';
import { closePast, undoPast, usePast } from './past-plan.ts';
import { closeResult, sendPerson } from './result-factors.ts';

/** 앱의 덱 창을 연다. 안드로이드는 패널이 앱도 앞으로 띄운다 */
function pickDeck(): void {
  navigate('/training');
  deckWanted.value = true;
}

const ACTIONS: Record<string, () => void> = {
  'deck-load': loadNear,
  'deck-undo': unlinkDeck,
  'deck-close': closeDeckOffer,
  'join-undo': undoJoinDeck,
  'join-close': closeJoin,
  'join-pick': pickDeck,
  'past-use': usePast,
  'past-undo': undoPast,
  'past-close': closePast,
  'result-close': closeResult,
};

export function runPanelAction(type: string): void {
  if (type.startsWith(RESULT_SEND)) void sendPerson(type.slice(RESULT_SEND.length));
  else if (type.startsWith(JOIN_USE)) loadJoinDeck(type.slice(JOIN_USE.length));
  else if (Object.hasOwn(ACTIONS, type)) ACTIONS[type]!();
}
