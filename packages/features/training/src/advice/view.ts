/** 추천 → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다 */
import type { IconName } from '@uma/schema';
import type { Advice } from '@uma/domain/training-advice';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import { m } from '../messages.ts';

export interface AdviceView {
  kind: Advice['kind'];
  icon: IconName;
  title: string;
  reason: string;
  /** ⓘ */
  help: string;
}

const statName = (s: StatName) => m.stats[STAT_KEYS.indexOf(s)]!;
const list = (names: readonly string[]) => m.advice.more(names[0]!, names.length - 1);

export function adviceView(a: Advice, supportName: (id: string) => string | undefined): AdviceView {
  const t = m.advice;
  switch (a.kind) {
    case 'low-energy':
      return {
        kind: a.kind,
        icon: 'activity',
        title: t.lowEnergy.title,
        reason: t.lowEnergy.reason(a.energy),
        help: t.lowEnergy.help,
      };
    case 'before-camp':
      return {
        kind: a.kind,
        icon: 'calendar',
        title: t.beforeCamp.title,
        reason: t.beforeCamp.reason(a.energy),
        help: t.beforeCamp.help,
      };
    case 'low-mood':
      return {
        kind: a.kind,
        icon: 'activity',
        title: a.camp ? t.lowMood.campTitle : t.lowMood.title,
        reason: t.lowMood.reason(m.mood[a.mood] ?? a.mood),
        help: a.camp ? t.lowMood.campHelp : t.lowMood.help,
      };
    case 'stat-gap':
      return {
        kind: a.kind,
        icon: 'gauge',
        title: t.statGap.title(statName(a.first.stat)),
        reason:
          t.statGap.reason(a.first.gap) + (a.second ? t.statGap.next(statName(a.second.stat)) : ''),
        help: t.statGap.help(a.first.target),
      };
    case 'buy-skills':
      return {
        kind: a.kind,
        icon: 'coins',
        title: t.buySkills.title,
        reason: t.buySkills.reason(list(a.names), a.skillPt),
        help: a.ending ? t.buySkills.endingHelp : t.buySkills.help,
      };
    case 'key-events':
      return {
        kind: a.kind,
        icon: 'star',
        title: t.keyEvents.title(supportName(a.supportId) ?? m.unknownCard),
        reason: list(a.names),
        help: t.keyEvents.help,
      };
  }
}
