/**
 * 추천·대안의 제목과 이유(TRN-13 4단계). 이유는 한 문장, 40자(공백 포함)를 넘지 않는다. 넘으면 덜 중요한 것부터 뺀다.
 * 순수 계산
 */
import {
  SAFE_FAIL,
  type RaceChoice,
  type EntryChoice,
  type TrainingPoint,
  type TurnChoice,
} from '@uma/domain/training-advice';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import { m } from '../messages.ts';

export const REASON_MAX = 40;
/** 이유에 넣는 카드·스킬 이름의 길이 */
const NAME_MAX = 9;

const statName = (s: StatName) => m.stats[STAT_KEYS.indexOf(s)]!;
/** 이유에 넣을 이름 */
export const cutName = (name: string) =>
  name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name;
const list = (names: readonly string[]) => m.advice.more(cutName(names[0]!), names.length - 1);
const moodName = (mood: string) => m.mood[mood] ?? mood;

export interface ChoiceText {
  title: string;
  reason: string;
  help: string;
  scope?: string;
}

/** 기믹이 권해서일 뿐 다른 이유가 없을 때. 긴 이름은 줄인다 */
function gimmickReason(name = '', max = REASON_MAX): string {
  const { reason } = m.advice.gimmick;
  const room = max - reason('').length;
  return reason(name.length > room ? `${name.slice(0, room - 1).trimEnd()}…` : name);
}

type Training = Extract<TurnChoice, { kind: 'training' }>;

/** 인자작은 남은 힌트가 많아 앞의 것만 적는다 */
const HELP_NAMES = 6;
const hintHelp = (names: readonly string[], factor: boolean) => {
  const h = m.advice.training.help;
  if (!factor) return h.hint(names.join(', '));
  return h.anyHint(m.advice.more(names.slice(0, HELP_NAMES).join(', '), names.length - HELP_NAMES));
};

/** 하면 특훈권이 버려지는 훈련: 첫 이유, 실패율, 그 사실 */
function ticketReason({ facts: f, ticket, over }: Training, factor: boolean): string {
  const t = m.advice.training;
  const first = (more: boolean) =>
    f.plan != null
      ? t.plan(f.plan)
      : factor && f.hint
        ? t.hinted
        : f.friendship
          ? t.friendship(f.friends)
          : f.bond
            ? t.bond(f.bond, more)
            : f.hint
              ? t.hinted
              : over
                ? t.overShort(over.by)
                : null;
  const risk = f.failRate === 0 ? null : t.fail(f.failRate);
  const say = (more: boolean) =>
    [first(more), risk, ticket === 'race' ? t.ticketRace : t.ticket].filter((x) => x).join(', ');
  const full = say(f.bondMore);
  return full.length <= REASON_MAX ? full : say(false);
}

function trainingReason(
  c: Training,
  support: (id: string) => string | undefined,
  factor: boolean,
): string {
  const t = m.advice.training;
  const { facts: f, versus } = c;
  const plain = f.plan == null && !f.friendship && !f.bond && !f.hint && !f.fill;
  if (c.ticket) return ticketReason(c, factor);
  if (c.over) {
    const risk = f.failRate === 0 ? [] : [t.fail(f.failRate)];
    return [...risk, t.over(statName(c.over.stat), c.over.by)].join(', ');
  }
  if (c.later) {
    const risk = f.failRate === 0 ? [] : [t.fail(f.failRate)];
    const say = (more: boolean) => `${[t.bond(f.bond, more), ...risk].join(', ')}. ${t.later}`;
    const full = say(f.bondMore);
    return full.length <= REASON_MAX ? full : say(false);
  }
  if (c.gimmick && plain && !versus)
    return f.failRate === 0
      ? gimmickReason(c.gimmick)
      : m.advice.gimmick.fail(t.failEnd(f.failRate));
  // 이때 못한 점은 실패율이 아니다
  const worseText = (p: Exclude<TrainingPoint, 'fail'>) =>
    factor && p === 'hint' ? t.worse.anyHint : t.worse[p];
  if (versus?.better === 'fail' && versus.worse !== 'fail')
    return `${t.lowerFail(f.failRate ?? 0)} ${worseText(versus.worse)}`;
  if (versus && versus.better !== 'fail') {
    // 실패할 수 있거나 실패율을 모르면 그것을 꼭 알린다
    const worse =
      versus.worse === 'fail' || f.failRate !== 0 ? t.failEnd(f.failRate) : worseText(versus.worse);
    const better =
      factor && versus.better === 'hint' ? t.better.anyHint : t.better[versus.better](versus.by);
    return `${better} ${worse}`;
  }
  if (
    f.fill &&
    f.failRate !== 0 &&
    !c.best &&
    !f.friendship &&
    !f.bond &&
    !f.hint &&
    f.plan == null
  )
    return `${t.fillBut(f.fill)} ${t.failEnd(f.failRate)}`;
  if (f.needPt != null && plain && f.skillPt && f.failRate !== 0)
    return `${t.skillPtBut(f.skillPt)} ${t.failEnd(f.failRate)}`;
  // Pt만 이유이면 다른 면에서 앞선다고 하지 않는다
  if (!factor && plain && f.needPt && f.skillPt)
    return c.fillsMost === 'skillPt' ? t.end.mostSkillPtShort : t.end.skillPt(f.skillPt);
  // 앞이 중요하다. 첫 이유와 실패율은 빼지 않는다
  const hint = f.hint?.supportId
    ? [`${cutName(support(f.hint.supportId) ?? m.unknownCard)} 힌트`]
    : [];
  const facts = [
    ...(f.plan != null ? [t.plan(f.plan)] : []),
    ...(factor ? hint : []),
    ...(f.friendship ? [t.friendship(f.friends)] : []),
    ...(f.bond ? [t.bond(f.bond, f.bondMore)] : []),
    ...(factor ? [] : hint),
  ];
  const risk = f.failRate === 0 ? [] : [t.fail(f.failRate)];
  const end =
    f.plan != null
      ? t.end.plan
      : factor && f.hint
        ? t.end.anyHint(list(f.hint.names))
        : c.best
          ? t.end.best
          : c.fillsMost === 'skillPt'
            ? t.end.mostSkillPt
            : c.fillsMost
              ? t.end.most(c.fillsMost === 'all' ? t.anyStat : statName(c.fillsMost))
              : c.onlySafe
                ? t.end.safe
                : f.friendship
                  ? t.end.friendship
                  : f.bond
                    ? t.end.bond
                    : f.hint
                      ? t.end.hint
                      : f.needPt != null && !f.fill
                        ? t.end.skillPt(f.skillPt ?? 0)
                        : t.end.fill(f.fill ?? 0);
  for (let keep = facts.length; ; keep--) {
    const text = [...facts.slice(0, keep), ...risk, end].join(', ');
    if (text.length <= REASON_MAX) return text;
    // 첫 이유와 실패율만으로도 길면 맺는 말을 뺀다
    if (keep <= 1) return [...facts.slice(0, 1), t.failEnd(f.failRate)].join(', ');
  }
}

/** 제목에 넣는 레이스 이름의 길이 */
const RACE_NAME_MAX = 14;

/** 제목이 이름을 다 보이면 이유에서는 되풀이하지 않는다 */
const entryReason = ({ name, fansShort }: EntryChoice): string => {
  const t = m.advice.race;
  if (!name || name.length <= RACE_NAME_MAX) return fansShort ? t.entryShort : t.entry;
  const named = fansShort ? t.entryShortNamed : t.entryNamed;
  const room = REASON_MAX - named('').length;
  return named(name.length > room ? `${name.slice(0, room - 1).trimEnd()}…` : name);
};

/** 앞의 레이스 이름과 나머지 수 */
export const raceTitle = ([first = '', ...more]: readonly string[]) =>
  m.advice.more(
    first.length > RACE_NAME_MAX ? `${first.slice(0, RACE_NAME_MAX - 1).trimEnd()}…` : first,
    more.length,
  );

type Race = RaceChoice & { gimmick?: string };

type RaceTicket = 'sure' | 'if' | 'may';
const raceTicket = (t: NonNullable<TurnChoice['ticket']>): RaceTicket =>
  t === true || t === 'race' ? 'may' : t;
/** 지금 특훈권이 버려질 수 있으면 이유의 첫 문장 뒤에 말한다(D385). 길면 첫 문장을 짧은 말로 바꾼다 */
function withTicket(ticket: RaceTicket, reason: string, short: string): string {
  const tail = `. ${m.advice.race.ticketShort[ticket]}`;
  const [first] = reason.split('. ');
  return (first!.length + tail.length <= REASON_MAX ? first : short) + tail;
}

/** 가장 높은 등급의 레이스에 필요한 팬 수를 이유 뒤에 붙인다. 지금 팬 수를 모를 때만이고, 자리가 없으면 덜 중요한 말을 뺀다 */
function raceReason(c: Race): string {
  const t = m.advice.race;
  const need = c.needs?.[0];
  if (need == null) return plainRaceReason(c);
  const tail = c.milestone ? t.needsEntry(need) : t.needs(need);
  const own =
    c.why === 'gimmick'
      ? gimmickReason(c.gimmick, REASON_MAX - tail.length - 2)
      : c.why === 'first' || c.why === 'points'
        ? t.short[c.why]
        : plainRaceReason(c);
  const full = `${own}. ${tail}`;
  if (full.length <= REASON_MAX) return full;
  // 적성이 맞다는 말이나 이번뿐이라는 말은 뒤 문장이다. 첫 문장은 남긴다
  return `${own.split('. ')[0]}. ${tail}`;
}

function plainRaceReason(c: Race): string {
  const t = m.advice.race;
  if (c.why === 'gimmick') return gimmickReason(c.gimmick);
  if (c.why === 'first') return t.first;
  if (c.milestone) return t.milestone(t.until[c.milestone.turn]!, c.milestone.fans);
  const fit = t.fit(t.terrain[c.terrain], t.distance[c.distance]);
  if (c.why === 'points') return t.points;
  if (c.why === 'recover') return t.recover(c.recover ?? 0);
  if (c.why === 'weak' || c.why === 'light') return `${t[c.why]}. ${fit}`;
  return `${t.fans(c.fansLeft)}. ${c.last && !c.mayGrow ? t.last : fit}`;
}

/** @param factor 인자작의 순서로 골랐음(힌트가 필수·핵심만이 아니다) */
export function choiceText(
  c: TurnChoice,
  support: (id: string) => string | undefined,
  factor = false,
): ChoiceText {
  const own = ownText(c, support, factor);
  const press = m.advice.press;
  const text = c.more
    ? {
        ...own,
        scope: [...(own.scope ? [own.scope] : []), press.more(statName(c.more))].join(' · '),
      }
    : own;
  const more = [
    ...(c.more ? [press.moreHelp(statName(c.more))] : []),
    ...(c.specialty ? [m.advice.outing.specialty(c.specialty === true ? null : c.specialty)] : []),
    ...(c.tucker ? [m.advice.outing.tucker[c.tucker]] : []),
    ...(c.ticket
      ? [
          c.kind === 'training'
            ? c.ticket === 'race'
              ? m.advice.training.ticketRaceHelp
              : m.advice.training.ticketHelp
            : m.advice.race.ticketHelp[raceTicket(c.ticket)],
        ]
      : []),
    ...(c.gimmick ? [m.advice.gimmick.help(c.gimmick)] : []),
  ];
  return more.length ? { ...text, help: [text.help, ...more].filter((x) => x).join('. ') } : text;
}

function ownText(
  c: TurnChoice,
  support: (id: string) => string | undefined,
  factor: boolean,
): ChoiceText {
  const t = m.advice;
  switch (c.kind) {
    case 'rest':
      if (c.why === 'gimmick')
        return { title: t.rest.title, reason: gimmickReason(c.gimmick), help: '' };
      return {
        title: t.rest.title,
        reason:
          c.why === 'mood'
            ? t.rest.mood(moodName(c.mood))
            : c.why === 'camp'
              ? t.rest.camp(c.energy)
              : c.minFail
                ? t.rest.energyFail(c.energy, c.minFail)
                : t.rest.energy(c.energy),
        help: t.rest.help[c.why],
      };
    case 'outing':
      if (c.why === 'gimmick')
        return { title: t.outing.title, reason: gimmickReason(c.gimmick), help: '' };
      return {
        title: t.outing.title,
        reason:
          c.why === 'save'
            ? t.outing.save
            : c.why === 'refill'
              ? t.outing.refill(c.energy)
              : c.why === 'energy'
                ? c.specialty
                  ? t.outing.energySpecialty(c.energy)
                  : t.outing.energy(c.energy)
                : t.outing.low(moodName(c.mood)),
        help: t.outing.help[c.why],
      };
    case 'race': {
      if (c.why === 'entry')
        return {
          title: c.name ? t.race.named(raceTitle([c.name])) : t.race.title,
          reason: c.ticket
            ? withTicket(
                raceTicket(c.ticket),
                c.fansShort ? t.race.entryShort : t.race.entry,
                t.race.entry,
              )
            : entryReason(c),
          help: [
            ...(c.fansShort ? [t.race.entryNeeds(c.fansShort)] : []),
            ...(c.lowEnergy != null ? [t.race.lowEnergy(c.lowEnergy)] : []),
            ...(c.inRow
              ? [t.race.inRow(c.inRow)]
              : c.streak
                ? [c.streak === 'table' ? t.race.entryStreak : t.race.streak]
                : []),
            t.race.entryHelp(c.cost),
          ].join('. '),
        };
      const names = c.names
        .slice(0, 3)
        .map((name, k) => (c.needs?.[k] ? `${name}(${t.race.needs(c.needs[k])})` : name))
        .join(', ');
      return {
        title: names ? t.race.named(raceTitle(c.names)) : t.race.title,
        reason: c.ticket
          ? withTicket(
              raceTicket(c.ticket),
              plainRaceReason(c),
              c.why === 'recover'
                ? t.race.short.recover
                : c.why === 'gimmick'
                  ? t.race.short.gimmick
                  : t.race.fans(null),
            )
          : raceReason(c),
        help: [
          t.race.help(c.names.length > 3 ? t.more(names, c.names.length - 3) : names, c.cost),
          // 필요한 팬 수나 특훈권이 이유의 자리를 차지하면 여기에 적는다
          ...(c.last && !c.mayGrow && (c.needs?.[0] || c.ticket) ? [t.race.last] : []),
          ...(c.needs ? [t.race.needsHelp] : []),
          ...(c.inRow ? [t.race.inRow(c.inRow)] : c.streakRisk ? [t.race.streak] : []),
          ...(c.milestone ? [t.race.milestoneHelp] : []),
          ...(c.milestone?.director ? [m.director[c.milestone.director]] : []),
        ].join('. '),
      };
    }
    case 'special':
      return {
        title: t.special.title,
        reason: c.builds
          ? t.special.builds
          : c.opens || c.why === 'opens'
            ? t.special.opens
            : c.race
              ? t.special.race[c.race]
              : c.why === 'expiring' || c.why === 'camp' || c.why === 'final'
                ? t.special[c.why]
                : t.special[c.why](c.friends!),
        help: [t.special.help, ...(c.hint ? [t.special.hint] : [])].join('. '),
      };
    case 'infirmary':
      return { title: t.infirmary.title, reason: t.infirmary.lit, help: t.infirmary.help };
    case 'press':
      if (c.why === 'reread')
        return {
          title: t.press.again(c.stats.map(statName).join(', ')),
          reason: t.press.reread,
          help: t.press.rereadHelp,
        };
      return {
        title: t.press.title(c.stats.map(statName).join(', ')),
        reason:
          c.why === 'gimmick'
            ? gimmickReason(c.gimmick)
            : c.why === 'friendship'
              ? t.press.friendship
              : factor
                ? t.press.anyHint(list(c.names))
                : t.press.hint(list(c.names)),
        help:
          c.why === 'gimmick'
            ? t.training.help.scope
            : c.why === 'friendship'
              ? t.training.help.friendship
              : hintHelp(c.names, factor),
      };
    case 'training': {
      const { facts: f, seen } = c;
      const h = t.training.help;
      return {
        title: statName(f.stat),
        reason: trainingReason(c, support, factor),
        ...(seen < STAT_KEYS.length ? { scope: t.scope(seen) } : {}),
        help: [
          h.scope,
          ...(f.failRate && f.failRate <= SAFE_FAIL
            ? [h.fail(SAFE_FAIL)]
            : f.failRate && f.failRate <= f.safeFail
              ? [h.camp(f.safeFail)]
              : []),
          ...(f.plan != null ? [t.island.help] : []),
          ...(f.needPt ? [h.points(f.needPt, f.comingPt ?? 0)] : []),
          ...(c.over ? [h.over] : []),
          ...(f.friendship ? [h.friendship] : []),
          ...(f.bond ? [h.bond] : []),
          ...(f.hint ? [hintHelp(f.hint.names, factor)] : []),
        ].join('. '),
      };
    }
  }
}
