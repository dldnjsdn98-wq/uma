/**
 * 추천 행동(TRN-13, T21): 육성 상태 + 목표 → 지금 할 만한 일. 순수 함수.
 * 규칙은 `rules.ts`, 기준 숫자와 출처는 `limits.ts`
 */
import { ADVICE_MAX } from './limits.ts';
import { ADVICE_RULES } from './rules.ts';
import { trainingRows } from './trainings.ts';
import type { Advice, AdviceGroup, AdviceInput } from './types.ts';

export { shortfalls } from './rules.ts';
export * from './compare.ts';
export { markComparison } from './trainings.ts';
export { scenarioPlan, type ScenarioPlan } from './scenario.ts';
export { ADVICE_GROUPS } from './types.ts';
export type {
  Advice,
  AdviceGroup,
  AdviceInput,
  AdviceSupport,
  AdviceTurn,
  StatGap,
  TrainingFace,
  TrainingMenuRead,
  TrainingReason,
} from './types.ts';

/** 추천 목록(중요한 순, 최대 2개). 끝난 육성이면 빈 목록. off = 사용자가 끈 종류(자리는 다음 추천이 채운다) */
export function trainingAdvice(
  input: AdviceInput,
  off: ReadonlySet<AdviceGroup> = new Set(),
): Advice[] {
  if (input.state.ended) return [];
  const out: Advice[] = [];
  for (const step of ADVICE_RULES) {
    if (step.group === 'trainings') {
      out.push(...trainingRows(input, off));
    } else if (!off.has(step.group)) {
      for (const rule of step.rules) {
        const hit = rule(input);
        if (!hit) continue;
        out.push(hit);
        break;
      }
    }
    if (out.length >= ADVICE_MAX) break;
  }
  return out.slice(0, ADVICE_MAX);
}
