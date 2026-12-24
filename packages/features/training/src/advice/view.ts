/** 추천 → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다 */
import type { IconName } from '@uma/schema';
import type { Advice, TrainingReason } from '@uma/domain/training-advice';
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

type SupportName = (id: string) => string | undefined;

const reasonText = (r: TrainingReason, supportName: SupportName): string => {
  const t = m.advice.training;
  if (r.kind === 'friendship') return t.friendship(r.count);
  if (r.kind === 'bond') return t.bond(r.count, r.more);
  return r.supportId
    ? t.hintFrom(supportName(r.supportId) ?? m.unknownCard, list(r.names))
    : t.hint(list(r.names));
};

export function adviceView(a: Advice, supportName: SupportName): AdviceView {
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
    case 'training':
      return {
        kind: a.kind,
        icon: a.reasons[0]?.kind === 'hint' ? 'info' : 'users',
        title: statName(a.stat),
        reason: [
          ...a.reasons.map((r) => reasonText(r, supportName)),
          t.training.fail(a.failRate),
        ].join(' · '),
        help: a.reasons.map((r) => t.training.help[r.kind]).join('. '),
      };
    case 'friendship-buttons':
      return {
        kind: a.kind,
        icon: 'users',
        title: a.stats.map(statName).join(', '),
        reason: [
          t.training.friendshipUnseen,
          ...(a.hint
            ? [t.training.hintAt(a.hint.stats.map(statName).join(', '), list(a.hint.names))]
            : []),
        ].join(' · '),
        help: [t.training.help.friendship, ...(a.hint ? [t.training.help.hint] : [])].join('. '),
      };
    case 'island-plan':
      return {
        kind: a.kind,
        icon: 'calendar',
        title: t.island.evalTurns(a.evalTurns),
        reason: a.fills.length
          ? t.island.fills(a.fills.map(statName).join(', '))
          : t.island.pace[a.pace],
        help: t.island.help,
      };
    case 'hint-buttons':
      return {
        kind: a.kind,
        icon: 'info',
        title: a.stats.map(statName).join(', '),
        reason: t.training.hint(list(a.names)),
        help: t.training.help.hint,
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
