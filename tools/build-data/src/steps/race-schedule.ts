/**
 * 대회(챔피언스 미팅·리그 오브 히어로스)의 한국 시작일을 한 곳에서 정한다(A2).
 * 시트의 대회 날짜는 보상을 받는 날(마지막 경기 날)이라 시작일보다 5~8일 늦다. 일정에는 시작일을 쓴다.
 */
import type { Competition, FutureEvent, FutureEventKind, ServerDates } from '@uma/schema/data';
import type { RaceEvent, RaceEventsSource } from '../collect/race-events';

export interface ScheduledRace {
  kind: FutureEventKind;
  jpStart: string;
  jpEnd: string;
  dates: ServerDates;
  durationDays: number;
}

const days = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** 한국 시작일: 대회 목록(competitions.json) → GameTora 한국 일정 → 일본 시작일 + 격차 모델 */
export function buildRaceSchedule(
  src: RaceEventsSource,
  competitions: readonly Competition[],
  estimate: (jpDate: string) => string,
): ScheduledRace[] {
  const byId = new Map(competitions.map((c) => [c.id, c.dates]));
  const krLoh = new Map(src.kr.loh.map((r) => [r.id, r.start]));
  const krDates = (id: string, krStart: string | undefined, jpDate: string): ServerDates => {
    const listed = byId.get(id);
    if (listed) return { ...listed, jpDate };
    // 수집일 뒤에 시작하는 일정은 예상(competitions와 같은 규칙)
    if (krStart && krStart <= src.collectedAt)
      return { krDate: krStart, krEstimated: null, jpDate };
    return { krDate: null, krEstimated: krStart ?? estimate(jpDate), jpDate };
  };
  const race = (kind: FutureEventKind, id: string, r: RaceEvent, krStart?: string) => ({
    kind,
    jpStart: r.start,
    jpEnd: r.end,
    dates: krDates(id, krStart, r.start),
    durationDays: days(r.start, r.end),
  });
  return [
    ...src.jp.cm.map((r) => race('champions-meeting', `cm${r.id}`, r)),
    ...src.jp.loh.map((r) => race('league-of-heroes', `loh${r.id}`, r, krLoh.get(r.id))),
  ];
}

/** 일본 날짜가 들어 있는 대회를 찾아 시작일과 기간을 맞춘다. 일정표에 없으면 그대로 */
export function alignRaceDates(e: FutureEvent, schedule: readonly ScheduledRace[]): FutureEvent {
  const jp = e.dates.jpDate;
  const race = jp && schedule.find((r) => r.kind === e.kind && r.jpStart <= jp && jp <= r.jpEnd);
  return race ? { ...e, dates: race.dates, durationDays: race.durationDays } : e;
}
