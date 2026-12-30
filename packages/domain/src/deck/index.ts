/**
 * 인자작 덱(DECK, T07). 순수 함수.
 * - balancedDeck: 현행 균형 덱 탐색을 일반화한 엔진(고정 가중치면 현행 골든과 같은 결과)
 * - designFactorDeck: 목표 프로필 기반 설계(카드별 얻는 목표 스킬, 못 얻는 스킬, 확보율)
 */
export * from './types.ts';
export * from './balanced.ts';
export * from './best-deck.ts';
export * from './weights.ts';
export * from './design.ts';
export * from './other-decks.ts';
export * from './main.ts';
export * from './event-options.ts';
export * from './cases.ts';
