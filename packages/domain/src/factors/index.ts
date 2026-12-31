/**
 * 인자 평가(FAC, T12). 순수 함수만 둔다.
 * - 사전: buildFactorCatalog(스킬 인덱스 + 인자 도감 + 분류 사전)
 * - 입력: parseFactorText, suggestFactorName, mergeFactors(한 개체 안에서만)
 * - 판정: classifyFactor, evaluateIndividual(통과/미달/확인 필요), compareIndividuals
 * - 점수: goalScore(목표 적합 0~100)
 * - 문장: describeRowReason, describeReason, 분류·상태 이름
 */
export * from './catalog.ts';
export * from './parse.ts';
export * from './evaluate.ts';
export * from './describe.ts';
export * from './context.ts';
export * from './score.ts';
export * from './reroll.ts';
export * from './reroll-pick.ts';
export * from './reroll-view.ts';
export * from './origins.ts';
export * from './raising.ts';
