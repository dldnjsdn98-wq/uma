/**
 * 버블 옆 한 줄에서 이름 뒤에 붙는 짧은 까닭(D394). 버블 카드의 이유(`choice-text.ts`)와 같은 값에서, 앞이 중요하게 만든다.
 * 순수 계산
 */
import type { TurnChoice } from '@uma/domain/training-advice';
import { m } from '../messages.ts';

export function choiceBrief(c: TurnChoice, factor = false): string[] {
  const t = m.onScreen.brief;
  const mood = (x: string) => t.mood(m.mood[x] ?? x);
  switch (c.kind) {
    case 'rest':
    case 'outing':
      switch (c.why) {
        case 'energy':
          return [t.energy(c.energy)];
        case 'mood':
        case 'low':
          return [mood(c.mood)];
        default:
          return [t[c.why]];
      }
    case 'race':
      return [
        ...(c.ticket ? [c.ticket === 'sure' ? t.ticket : t.ticketMaybe] : []),
        c.why === 'entry' && c.fansShort ? t.race.entryShort : t.race[c.why],
      ];
    case 'special':
      return [
        ...(c.builds ? [t.special.builds] : c.opens ? [t.special.opens] : []),
        c.why === 'friendship' ? t.special.friendship(c.friends!) : t.special[c.why],
      ];
    case 'infirmary':
      return [t.infirmary];
    case 'press':
      // 여럿이면 이름의 목록과 섞여 보인다
      return c.stats.length > 1 ? [] : [t.press[c.why]];
    case 'training': {
      const { facts: f } = c;
      const own = t.training;
      const why =
        f.plan != null
          ? own.plan
          : factor && f.hint
            ? own.hint
            : f.friendship
              ? own.friendship(f.friends)
              : f.bond
                ? own.bond(f.bond)
                : f.hint
                  ? own.hint
                  : f.fill
                    ? own.fill
                    : f.needPt != null
                      ? own.points
                      : c.gimmick
                        ? t.gimmick
                        : null;
      return [
        // 카드도 0%가 아니면 꼭 알린다
        ...(f.failRate === 0 ? [] : [own.fail(f.failRate)]),
        ...(c.ticket ? [t.ticket] : []),
        // 우정 1명인 훈련보다 앞에 둔 까닭
        ...(c.over ? [own.over(c.over.by)] : why ? [why] : []),
        ...(c.later ? [t.later] : []),
      ];
    }
  }
}
