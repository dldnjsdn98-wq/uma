/** 일정 달력의 날짜 계산(순수): 한 달의 날짜, 날마다 진행 중인 일정, 폰에서 고른 날 */
import type { FutureEventKind } from '@uma/schema/data';
import type { IconName } from '@uma/schema';
import { addDays } from '@uma/domain/income';
import type { EventRow } from './event-rows.ts';

/** 그 달의 모든 날짜(YYYY-MM-DD) */
export function monthDays(month: string): string[] {
  const [y, mo] = month.split('-').map(Number) as [number, number];
  const count = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => addDays(`${month}-01`, i));
}

/** 그날 시작하거나 진행 중인 일정 */
export const eventsOn = (rows: readonly EventRow[], day: string): EventRow[] =>
  rows.filter((r) => r.date <= day && (r.end ?? r.date) >= day);

/** 처음 고를 날: 오늘, 그 달에 오늘이 없으면 일정이 있는 첫 날, 일정도 없으면 1일 */
export function defaultDay(
  days: readonly string[],
  rows: readonly EventRow[],
  today: string,
): string {
  if (days.includes(today)) return today;
  return days.find((d) => eventsOn(rows, d).length > 0) ?? days[0]!;
}

/** 폰 달력 칸에는 종류 17개를 다 구별할 자리가 없어 4묶음의 아이콘으로 보인다(이름은 아래 목록에) */
export type EventGroup = 'pickup' | 'race' | 'event' | 'campaign';
export const EVENT_GROUPS: Record<EventGroup, IconName> = {
  pickup: 'cards',
  race: 'trophy',
  event: 'book',
  campaign: 'star',
};
const GROUP_OF: Record<FutureEventKind, EventGroup> = {
  gacha: 'pickup',
  'new-chara': 'pickup',
  'champions-meeting': 'race',
  'league-of-heroes': 'race',
  'monthly-match': 'race',
  'team-race-season': 'race',
  'strongest-team': 'race',
  'legend-race': 'event',
  'story-event': 'event',
  'racing-carnival': 'event',
  'takion-research': 'event',
  'trainer-exam': 'event',
  'masters-challenge': 'event',
  other: 'event',
  scenario: 'campaign',
  anniversary: 'campaign',
  campaign: 'campaign',
};
export const eventIcon = (kind: FutureEventKind): IconName => EVENT_GROUPS[GROUP_OF[kind]];

/** 그날 일정의 묶음 아이콘(겹치지 않게, 늘 같은 순서) */
export function dayIcons(items: readonly EventRow[]): IconName[] {
  const has = new Set(items.map((r) => GROUP_OF[r.e.kind]));
  return (Object.keys(EVENT_GROUPS) as EventGroup[])
    .filter((g) => has.has(g))
    .map((g) => EVENT_GROUPS[g]);
}

/** 화살표·Home·End로 옮겨 갈 날. 달 밖으로는 나가지 않는다. 다른 키는 null */
export function moveDay(days: readonly string[], day: string, key: string): string | null {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[key];
  if (step !== undefined) return days[days.indexOf(day) + step] ?? day;
  if (key === 'Home') return days[0]!;
  if (key === 'End') return days.at(-1)!;
  return null;
}
