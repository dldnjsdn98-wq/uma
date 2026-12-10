/**
 * 저장 상태 바꾸기와 intent 처리. 화면과 intent가 같은 함수를 쓴다.
 */
import type { IntentPayload } from '@uma/schema';
import { navigate, persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { EMPTY_SLOTS, deckStore, type DeckState } from './store.ts';

export const deckState = persisted(deckStore);

export function updateDeck(patch: Partial<DeckState> | ((s: DeckState) => Partial<DeckState>)) {
  return deckState.update((cur) => ({
    ...cur,
    ...(typeof patch === 'function' ? patch(cur) : patch),
  }));
}

/** 화면에서 저장: 실패만 알린다 */
export const save = (patch: Parameters<typeof updateDeck>[0]) =>
  updateDeck(patch).catch(() => void toast.error(m.saveFailed));

/** 가계도가 넘긴 계획 적용: 인자작 대상과 목표 스킬. 직접 고정한 카드는 비운다 */
export function applyPlan(cardId: string, targetSkills: readonly string[] = []) {
  return updateDeck({
    trainee: cardId,
    plan: { cardId, targetSkills: [...new Set(targetSkills)] },
    locked: [...EMPTY_SLOTS],
  });
}

/** intent `deck.designFor`(받는 쪽). 계획을 적용하고 인자작 덱 화면으로 옮긴다 */
export async function handleDesignFor(payload: IntentPayload<'deck.designFor'>): Promise<void> {
  await deckState.reload();
  await applyPlan(payload.cardId, payload.targetSkills ?? []);
  navigate('/deck');
}
