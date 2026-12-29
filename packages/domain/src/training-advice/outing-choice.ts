/** 무인도의 터커 외출 뒤에 고를 것(책·사진집, T28 G2). 이번 턴의 추천이 말하는 것과 늘 같다 */
import { scenarioOuting } from './scenario.ts';
import type { TurnAdvice } from './turn-choice.ts';
import type { AdviceGroup, AdviceInput, TurnChoice } from './types.ts';

/** 외출을 권하지 않은 턴에도 사용자가 외출할 수 있어 규칙의 답을 준다. 규칙이 말하지 않으면 null */
export function outingChoice(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  { pick, alt }: TurnAdvice,
): 'book' | 'photo' | null {
  if (off.has('scenario')) return null;
  // 섬 특훈을 기다리려는 외출은 규칙과 상관없이 사진집이다
  const told = [pick, alt].find((c: TurnChoice | null) => c?.kind === 'outing');
  return (told?.kind === 'outing' && told.tucker) || scenarioOuting(i);
}
