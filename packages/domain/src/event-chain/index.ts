/**
 * 서포트 카드 연속 이벤트의 순서(D80). 덱의 카드 찾기(DECK-14)와 육성의 놓친 스킬(TRN-11)이 같은 규칙을 쓴다.
 * 자료에 적힌 것만 보고 추측하지 않는다.
 */
import type { EventChoice, TrainingEvent } from '@uma/schema/data';

const CIRCLED = '①②③④⑤⑥⑦⑧⑨';

/** 글에 처음 나오는 ①~⑨의 숫자. 없으면 null */
export function circledNumber(text: string): number | null {
  const at = [...text].map((ch) => CIRCLED.indexOf(ch)).find((i) => i >= 0);
  return at === undefined ? null : at + 1;
}

/** 연속 이벤트 단계. 자료에 단계가 비었어도 이름에 ①②③이 있으면 그것을 쓴다 */
export const chainStep = (e: TrainingEvent): number | null => e.step ?? circledNumber(e.nameKo);

/** 이 결과가 나오면 연속 이벤트가 끊기는지 */
export const endsChain = (o: EventChoice['outcomes'][number]): boolean =>
  o.rewards.some((r) => r.type === 'chainEnd');

/** 외출이 끊기면 나오지 않는 이벤트("외출 가능 시 …", "외출 이벤트 모두 완료") */
function needsOuting(e: TrainingEvent): boolean {
  const texts = [...(e.condition ?? []), ...e.choices.map((c) => c.label ?? '')];
  return texts.some((t) => /외출 가능 시|외출 이벤트 모두 완료(?!하지)/.test(t));
}

/**
 * 카드의 연속 이벤트에서 몇 번째인지. 단계가 있으면 그 단계,
 * 단계 없이 연속 이벤트를 끊는 이벤트(외출 제안을 거절하는 선택지 등)는 관문이라 0,
 * 외출이 이어져야 나오는 이벤트는 맨 뒤(Infinity). 연속 이벤트와 상관없으면 null
 */
export function chainOrder(e: TrainingEvent): number | null {
  const step = chainStep(e);
  if (step !== null) return step;
  if (e.choices.some((c) => c.outcomes.some(endsChain))) return 0;
  return needsOuting(e) ? Infinity : null;
}
