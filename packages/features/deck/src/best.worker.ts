/// <reference lib="webworker" />
/** 화면에서 정해 둔 양(SCREEN_BUDGET)으로 다 찾지 못한 추천 덱과, 추천과 다른 덱들을 찾는 Worker */
import { bestDeck, otherDecks, type DeckSearch, type DeckSearchResult } from '@uma/domain/deck';
import { exposeWorker } from '@uma/workers';

exposeWorker(
  {
    best: ({ candidates, skills, options }: DeckSearch) => bestDeck(candidates, skills, options),
    others: ({ search, first }: { search: DeckSearch; first: DeckSearchResult }) =>
      otherDecks(search, first),
  },
  self as unknown as Parameters<typeof exposeWorker>[1],
);
