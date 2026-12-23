/**
 * 저장 상태 바꾸기와 intent 처리. 화면과 intent가 같은 함수를 쓴다.
 */
import type { IntentPayload } from '@uma/schema';
import { navigate, persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { EMPTY_SLOTS, deckStore, type DeckState } from './store.ts';

export const deckState = persisted(deckStore);

/** 저장 상태를 바꾼다. 저장하지 못하면 오류를 낸다 */
export function updateDeck(patch: Partial<DeckState> | ((s: DeckState) => Partial<DeckState>)) {
  return deckState.update((cur) => {
    const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) };
    // 고정이 풀린 카드의 이벤트 선택지는 남기지 않는다(나중에 다시 고정해도 정하지 않은 상태로)
    return {
      ...next,
      eventChoices: next.eventChoices.filter((c) => next.locked.includes(c.cardId)),
    };
  });
}

/** 화면에서 저장: 실패만 알린다. 저장했으면 true */
export const save = (patch: Parameters<typeof updateDeck>[0]) =>
  updateDeck(patch).then(
    () => true,
    () => {
      toast.error(m.saveFailed);
      return false;
    },
  );

/** 가계도가 넘긴 계획 적용: 인자작 대상과 목표 스킬. 직접 고정한 카드는 비운다 */
function applyPlan(cardId: string, targetSkills: readonly string[] = []) {
  return updateDeck({
    trainee: cardId,
    plan: { cardId, targetSkills: [...new Set(targetSkills)] },
    locked: [...EMPTY_SLOTS],
  });
}

/**
 * 본육성 덱 제안(deck.designFor의 mainDeck, GDE-03)을 지금 덱에 적용할지: 본육성 덱이 비어 있을 때만.
 * 칸 수가 6이 아니거나 숫자 id가 아닌 값이 있으면 적용하지 않는다.
 */
export function mainDeckFromIntent(
  current: readonly (string | null)[],
  proposed: readonly (string | null)[] | undefined,
): (string | null)[] | null {
  if (!proposed || proposed.length !== EMPTY_SLOTS.length) return null;
  if (current.some((x) => x != null)) return null;
  if (!proposed.every((x) => x == null || /^\d+$/.test(x))) return null;
  if (proposed.every((x) => x == null)) return null;
  return [...proposed];
}

/** intent `deck.designFor`(받는 쪽). 계획을 적용하고 인자작 덱 화면으로 옮긴다 */
export async function handleDesignFor(payload: IntentPayload<'deck.designFor'>): Promise<void> {
  await deckState.reload();
  await applyPlan(payload.cardId, payload.targetSkills ?? []);
  const main = mainDeckFromIntent(deckState.value.value.mainDeck, payload.mainDeck);
  if (main) {
    await updateDeck({ mainDeck: main });
    toast.success(m.mainDeckApplied);
  }
  navigate('/deck');
}
