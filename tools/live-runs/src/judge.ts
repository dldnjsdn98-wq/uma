/** 유튜버의 선택과 앱의 추천을 견준다. 같은 비율은 정답률이 아니다: 어긋난 턴을 찾는 데만 쓴다 */
import { choiceAdvice, STAT_KEYS, type ChoiceAdvice, type StatName } from '@uma/domain/training';
import { trainingAdvice, type TurnChoice, type TurnPlan } from '@uma/domain/training-advice';
import { STAT_NAMES } from './format.ts';
import { adviceInput, choiceInput, eventIdOf, type Context } from './input.ts';
import type { EventRow, TurnRow } from './run.ts';

export const VERDICTS = {
  pick: '추천과 같음',
  alt: '대안과 같음',
  differ: '다름',
  none: '추천 없음',
  skip: '견줄 수 없음',
} as const;
export type Verdict = keyof typeof VERDICTS;

export interface TurnJudged {
  row: TurnRow;
  verdict: Verdict;
  /** 견줄 수 없는 까닭 */
  why: string | null;
  plan: TurnPlan | null;
}
export interface EventJudged {
  row: EventRow;
  verdict: Exclude<Verdict, 'alt'>;
  why: string | null;
  advice: ChoiceAdvice | null;
}

const ACTIONS: Record<string, readonly TurnChoice['kind'][]> = {
  휴식: ['rest'],
  외출: ['outing'],
  레이스: ['race'],
  섬특훈: ['special'],
};
export const statOf = (name: string): StatName | null =>
  STAT_KEYS[STAT_NAMES.indexOf(name)] ?? null;

/** 추천 하나가 유튜버의 행동과 같은지. 훈련은 스탯까지 같아야 한다 */
function matches(c: TurnChoice | null, { action, target }: TurnRow): boolean {
  if (!c) return false;
  if (action !== '훈련') return ACTIONS[action]!.includes(c.kind);
  const stat = statOf(target)!;
  if (c.kind === 'training') return c.facts.stat === stat;
  return c.kind === 'press' && c.stats.includes(stat);
}

/** 앱이 추천하지 않는 턴이거나 유튜버의 행동을 모르는 까닭 */
function skipTurn(t: TurnRow, format: Context['run']['format']): string | null {
  if (t.turn == null) return '몇 번째 턴인지 모름';
  if (t.turn > 72) return '파이널즈';
  if (t.turnsLeft === 0) return '목표 레이스 날';
  if (t.unsure && format === 'video') return '읽은 값이 불확실함';
  if (!t.action) return '행동을 모름';
  if (!t.trainingsKnown) return '눌러 본 훈련을 모름';
  if (t.action === '보건실') return '양호실이 켜졌는지 적혀 있지 않음';
  if (t.action === '훈련') return statOf(t.target) ? null : '어느 훈련인지 모름';
  return t.action in ACTIONS ? null : `앱에 없는 행동(${t.action})`;
}

export function judgeTurn(c: Context, k: number): TurnJudged {
  const row = c.run.turns[k]!;
  const why = skipTurn(row, c.run.format);
  if (why) return { row, verdict: 'skip', why, plan: null };
  const plan = trainingAdvice(adviceInput(c, k));
  const verdict = !plan.pick
    ? 'none'
    : matches(plan.pick, row)
      ? 'pick'
      : matches(plan.alt, row)
        ? 'alt'
        : 'differ';
  return { row, verdict, why: null, plan };
}

/** @param count 자료의 선택지 수. 이벤트를 못 찾았으면 null */
function skipEvent({ picked, choices }: EventRow, count: number | null): string | null {
  if (count == null) return '이벤트를 찾지 못했거나 여럿이 맞음';
  if (picked == null) return '고른 번호를 모름';
  if (picked >= count || (choices.length && choices.length !== count))
    return '선택지 수가 자료와 다름';
  return null;
}

export function judgeEvent(c: Context, k: number): EventJudged {
  const event = c.timeline.events[k]!;
  const { row } = event;
  const id = eventIdOf(c, row);
  const why = skipEvent(row, id ? c.events.byId(id)!.event.choices.length : null);
  if (why) return { row, verdict: 'skip', why, advice: null };
  const advice = choiceAdvice(choiceInput(c, event));
  const verdict = !advice ? 'none' : advice.choiceIndex === row.picked ? 'pick' : 'differ';
  return { row, verdict, why: null, advice };
}
