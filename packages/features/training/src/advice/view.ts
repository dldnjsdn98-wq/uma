/** 추천 → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다 */
import type { IconName } from '@uma/schema';
import type { Advice, TurnChoice, TurnPlan } from '@uma/domain/training-advice';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import { m } from '../messages.ts';
import { choiceText, cutName } from './choice-text.ts';
import { sayChoice, type AdviceSay } from './say.ts';

export interface AdviceView {
  kind: Advice['kind'] | TurnChoice['kind'];
  /** 이번 턴의 추천·대안. 턴을 쓰지 않는 알림이면 없음 */
  role?: 'pick' | 'alt';
  /** 추천보다 위에 둘 알림 */
  first?: true;
  icon: IconName;
  title: string;
  /** 다섯 훈련을 다 눌러 보지 않았음 */
  scope?: string;
  reason: string;
  /** ⓘ */
  help: string;
  /** 버블의 문장이나 행 */
  say?: AdviceSay;
}

/** 추천이 없는 까닭: 훈련을 눌러 봐야 함, 더 눌러 봐야 함, 다 눌렀지만 없음, 목표 레이스의 날 */
export type AdviceWait = 'press' | 'more' | 'none' | 'race';

const statName = (s: StatName) => m.stats[STAT_KEYS.indexOf(s)]!;
const list = (names: readonly string[]) => m.advice.more(names[0]!, names.length - 1);

type SupportName = (id: string) => string | undefined;

/** 턴을 쓰지 않는 알림 */
export function adviceView(
  a: Advice,
  support: { full: SupportName; short: SupportName },
): AdviceView {
  const t = m.advice;
  switch (a.kind) {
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
    case 'stat-gap':
      return {
        kind: a.kind,
        icon: 'gauge',
        title: t.statGap.title(statName(a.first.stat)),
        reason:
          t.statGap.reason(a.first.gap) + (a.second ? t.statGap.next(statName(a.second.stat)) : ''),
        help: t.statGap.help(a.first.target, a.first.coming, a.first.cap),
      };
    case 'buy-skills': {
      const b = t.buySkills;
      const cards = (a.bonusCards ?? []).map((c) =>
        b.card(c, support.short(c.supportId) ?? m.unknownCard),
      );
      const say = a.ending
        ? { title: b.ending }
        : { title: b.row, value: b.count(a.names.length, !!a.early) };
      const base = { kind: a.kind, icon: 'coins', say } as const;
      if (!a.early)
        return {
          ...base,
          title: b.title,
          reason: b.reason(list(a.names), a.skillPt),
          help: a.ending ? b.endingHelp : [b.help, ...cards].join('. '),
        };
      const { card, names, learned } = a.early;
      const short = support.short(card.supportId) ?? m.unknownCard;
      const count =
        learned && (learned.count || !learned.more)
          ? b.learned(learned.count, learned.more, card.maxSkills)
          : '';
      return {
        ...base,
        title: b.early(m.advice.more(cutName(names[0]!), names.length - 1)),
        reason: b.earlyReason(card, cutName(short), count),
        help: [
          b.earlyHelp,
          ...cards,
          ...(count ? [b.counted] : []),
          ...(learned?.more ? [b.unsure] : []),
          b.all(a.names.join(', '), a.skillPt),
        ].join('. '),
      };
    }
    case 'key-events':
      return {
        kind: a.kind,
        icon: 'star',
        title: t.keyEvents.title(support.full(a.supportId) ?? m.unknownCard),
        reason: list(a.names),
        help: t.keyEvents.help,
      };
  }
}

const ICONS: Record<TurnChoice['kind'], IconName> = {
  rest: 'activity',
  outing: 'map',
  race: 'trophy',
  press: 'search',
  special: 'star',
  infirmary: 'activity',
  training: 'target',
};

/** 화면에 놓을 순서: 파이널즈의 스킬 구입 → 추천 → 대안 → 알림 */
export function planViews(
  { first, pick, alt, notes, scenario, factorRun }: TurnPlan,
  /** full = 긴 이름(알림), short = 이유에 넣을 짧은 이름 */
  support: { full: SupportName; short: SupportName },
): AdviceView[] {
  const choice = (c: TurnChoice, role: 'pick' | 'alt'): AdviceView => ({
    kind: c.kind,
    role,
    icon: ICONS[c.kind],
    ...choiceText(c, support.short, factorRun),
    say: sayChoice(c, role),
  });
  // 시나리오 추천을 껐으면 시나리오를 말하지 않는다
  const { common, line, styles } = m.advice.scenario;
  const rule = scenario && styles[scenario];
  const note = [
    ...(factorRun ? [m.advice.factorRun] : []),
    ...(scenario === undefined ? [] : [rule ? line(rule) : common]),
  ];
  const top = pick && choice(pick, 'pick');
  return [
    ...(first ? [{ ...adviceView(first, support), first: true as const }] : []),
    ...(top ? [{ ...top, help: [top.help, ...note].join('. ') }] : []),
    ...(alt ? [choice(alt, 'alt')] : []),
    ...notes.map((a) => adviceView(a, support)),
  ];
}
