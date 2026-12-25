/// <reference lib="webworker" />
/** 추천 덱을 끝까지 찾는 Worker. 화면에서 정해 둔 양(SCREEN_BUDGET)으로 다 찾지 못했을 때만 쓴다 */
import { bestDeck, type DeckSearch } from '@uma/domain/deck';
import { exposeWorker } from '@uma/workers';

exposeWorker(
  { best: ({ candidates, skills, options }: DeckSearch) => bestDeck(candidates, skills, options) },
  self as unknown as Parameters<typeof exposeWorker>[1],
);
