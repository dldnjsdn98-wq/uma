/**
 * 버블에서 쓰는 추천의 문장(T30). 게임 위 한 줄과 앱 화면이 쓰는 이름(`choice-text.ts`의 title)과 까닭은 바꾸지 않는다.
 * 순수 계산
 */
import type { TurnChoice } from '@uma/domain/training-advice';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import { m } from '../messages.ts';
import { raceTitle } from './choice-text.ts';

export interface AdviceSay {
  /** 추천이면 문장, 알림이면 행의 이름 */
  title: string;
  /** 다섯을 다 눌러 보지 않았으면 몇 개 가운데 골랐는지 */
  seen?: string;
  /** 더 눌러 볼 훈련 */
  more?: string;
  /** 행의 값 */
  value?: string;
}

const statName = (s: StatName) => m.stats[STAT_KEYS.indexOf(s)]!;

/** 권할 행동의 이름 */
function named(c: Exclude<TurnChoice, { kind: 'press' }>): string {
  const t = m.advice;
  switch (c.kind) {
    case 'rest':
    case 'outing':
    case 'special':
    case 'infirmary':
      return t[c.kind].title;
    case 'race': {
      const names = c.why === 'entry' ? (c.name ? [c.name] : []) : c.names;
      return names.length ? t.say.race(raceTitle(names)) : t.race.title;
    }
    case 'training':
      return t.say.training(statName(c.facts.stat));
  }
}

/** 실패율이 안전선을 넘거나 모르는 훈련은 대안에서 괜찮다고 하지 않는다 */
const risky = (c: TurnChoice) =>
  c.kind === 'training' && (c.facts.failRate == null || c.facts.failRate > c.facts.safeFail);

export function sayChoice(c: TurnChoice, role: 'pick' | 'alt'): AdviceSay {
  const t = m.advice.say;
  if (c.kind === 'press') {
    const names = c.stats.map(statName).join(', ');
    return { title: t.press(names, { again: c.why === 'reread', too: role === 'alt' }) };
  }
  const title = role === 'pick' ? t.pick(named(c)) : (risky(c) ? t.can : t.alt)(named(c));
  return {
    title,
    ...(c.kind === 'training' && c.seen < STAT_KEYS.length ? { seen: t.seen(c.seen) } : {}),
    ...(c.more ? { more: t.more(statName(c.more)) } : {}),
  };
}
