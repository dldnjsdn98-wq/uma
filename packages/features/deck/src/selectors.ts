/**
 * 인자작 덱 기능이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-deck/selectors`만 import).
 * 덱을 바꾸려면 intent `deck.designFor`를 보낸다. 추천 결과는 저장하지 않으므로 공개하지 않는다.
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { deckStore, type DeckEventChoice, type DeckState } from './store.ts';

export type { DeckEventChoice };

export interface DeckSelection {
  /** 인자작 대상 육성 카드(가계도가 넘긴 계획이 있으면 그 카드, 없으면 null) */
  trainee: string | null;
  /** 본육성 덱 6칸(5 = 대여, 빈 칸 null) */
  mainDeck: readonly (string | null)[];
  /** 인자작 덱에서 직접 고정한 6칸(자동 설계 추천은 빠짐) */
  factorDeck: readonly (string | null)[];
  /** factorDeck 카드에서 고르기로 정한 이벤트 선택지(DECK-14). 정하지 않았으면 빈 목록 */
  eventChoices: readonly DeckEventChoice[];
}

/** 저장값 → 공개 모양(순수). eventChoices가 없는 v2 모양도 받는다 */
export const deckSelectionOf = (
  s: Omit<DeckState, 'eventChoices'> & Partial<Pick<DeckState, 'eventChoices'>>,
): DeckSelection => ({
  trainee: s.plan?.cardId ?? s.trainee,
  mainDeck: [...s.mainDeck],
  factorDeck: [...s.locked],
  eventChoices: s.eventChoices ?? [],
});

const state = persisted(deckStore);

/** 저장된 덱 선택(T15 육성 도우미가 "덱에서 불러오기"에 쓴다). 저장소를 읽기 전에는 null */
export const deckSelection = computed<DeckSelection | null>(() =>
  state.loaded.value ? deckSelectionOf(state.value.value) : null,
);
