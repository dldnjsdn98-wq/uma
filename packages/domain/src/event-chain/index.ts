/**
 * 이벤트 자료를 읽는 규칙: 연속 이벤트의 순서(D80)와 선택지 결과의 구분. 덱의 카드 찾기(DECK-14)와 육성의 놓친 스킬(TRN-11)이 같은 규칙을 쓴다.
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

type Outcome = EventChoice['outcomes'][number];

/** 선택지 하나에서 받는 것 */
export interface ChoiceResults {
  /** 이 가운데 하나를 받는다. 하나뿐이면 늘 받는 것. 늘 함께 받는 '공통'은 각각에 합쳐 둔다 */
  results: Pick<Outcome, 'when' | 'rewards'>[];
  /** 조건이 맞으면 위에 더해 받는 것("정열 존 상태일 때" 등). 서로 함께 받을 수 없는 조건일 수 있다 */
  extras: Pick<Outcome, 'when' | 'rewards'>[];
}

/**
 * 결과를 '하나만 받는 것'과 '더해 받는 것'으로 가른다. 자료의 모양만 본다:
 * - 이름 없는 결과(when이 null)가 있으면 그것을 늘 받고, 이름 있는 결과는 그 조건에서 더해 받는다
 * - '또는'은 바로 앞 결과 대신 받는다
 * - 이름 없는 결과가 없으면 이름 있는 것(컨디션별 등) 가운데 하나만 받는다. '공통'은 늘 받는다
 */
export function choiceResults(choice: Pick<EventChoice, 'outcomes'>): ChoiceResults {
  const always = choice.outcomes.filter((o) => o.when === '공통');
  const rest = choice.outcomes.filter((o) => o.when !== '공통');
  const based = rest.some((o) => o.when === null);
  const results: ChoiceResults['results'] = [];
  const extras: ChoiceResults['extras'] = [];
  for (const { when, rewards } of rest) {
    const last = extras.at(-1);
    if (when === '또는' && last) extras.push({ when: last.when, rewards });
    else if (based && when !== null && when !== '또는') extras.push({ when, rewards });
    else results.push({ when, rewards });
  }
  const common = always.flatMap((o) => o.rewards);
  if (!common.length) return { results, extras };
  const all = results.length ? results : [{ when: null, rewards: [] }];
  return {
    results: all.map((o) => ({ when: o.when, rewards: [...o.rewards, ...common] })),
    extras,
  };
}

/** 이 결과가 나오면 연속 이벤트가 끊기는지 */
export const endsChain = (o: Pick<Outcome, 'rewards'>): boolean =>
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
