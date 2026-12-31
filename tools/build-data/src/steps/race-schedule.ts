/**
 * 대회(챔피언스 미팅·리그 오브 히어로스)의 한국 시작일을 한 곳에서 정한다(A2).
 * 시트의 대회 날짜는 보상을 받는 날(마지막 경기 날)이라 시작일보다 5~8일 늦다. 일정에는 시작일을 쓴다.
 */
import type { Competition, FutureEvent, FutureEventKind, ServerDates } from '@uma/schema/data';
import type { RaceEvent, RaceEventsSource } from '../collect/race-events';

export interface ScheduledRace {
  kind: FutureEventKind;
  /** 회차(일본·한국 공통) */
  no: number;
  jpStart: string;
  jpEnd: string;
  dates: ServerDates;
  /** 한국 기간. 한국 종료일을 모르면 일본 기간 */
  durationDays: number;
}

const days = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** 한국 시작일: 대회 목록(competitions.json) → GameTora 한국 일정 → 일본 시작일 + 격차 모델 */
export function buildRaceSchedule(
  src: RaceEventsSource,
  competitions: readonly Competition[],
  estimate: (jpDate: string) => string,
): ScheduledRace[] {
  const listed = new Map(competitions.map((c) => [c.id, c]));
  const krLoh = new Map(src.kr.loh.map((r) => [r.id, r]));
  const krPeriod = (
    id: string,
    jp: RaceEvent,
    kr: RaceEvent | undefined,
  ): { dates: ServerDates; end: string | null } => {
    const c = listed.get(id);
    if (c) return { dates: { ...c.dates, jpDate: jp.start }, end: c.endKr };
    // 수집일 뒤에 시작하는 일정은 예상(competitions와 같은 규칙)
    const started = kr && kr.start <= src.collectedAt;
    return {
      dates: {
        krDate: started ? kr.start : null,
        krEstimated: started ? null : (kr?.start ?? estimate(jp.start)),
        jpDate: jp.start,
      },
      end: kr?.end ?? null,
    };
  };
  const race = (
    kind: FutureEventKind,
    id: string,
    jp: RaceEvent,
    kr?: RaceEvent,
  ): ScheduledRace => {
    const { dates, end } = krPeriod(id, jp, kr);
    const start = dates.krDate ?? dates.krEstimated;
    return {
      kind,
      no: jp.id,
      jpStart: jp.start,
      jpEnd: jp.end,
      dates,
      durationDays: start && end ? days(start, end) : days(jp.start, jp.end),
    };
  };
  return [
    ...src.jp.cm.map((r) => race('champions-meeting', `cm${r.id}`, r)),
    ...src.jp.loh.map((r) => race('league-of-heroes', `loh${r.id}`, r, krLoh.get(r.id))),
  ];
}

/** 일본 날짜가 들어 있는 대회 */
export const findRace = (
  kind: string,
  jpDate: string | null,
  schedule: readonly ScheduledRace[],
): ScheduledRace | undefined =>
  jpDate
    ? schedule.find((r) => r.kind === kind && r.jpStart <= jpDate && jpDate <= r.jpEnd)
    : undefined;

/** 이름에 적힌 회차를 일정표에 맞춘다(시트는 제16회 리그 오브 히어로스를 제15회로 적었다) */
export const fixRound = (name: string, race: ScheduledRace | undefined): string =>
  race ? name.replace(/^제\d+회/, `제${race.no}회`) : name;

/** 대회 일정의 이름·시작일·기간을 맞춘다. 일정표에 없으면 그대로 */
export function alignRaceDates(e: FutureEvent, schedule: readonly ScheduledRace[]): FutureEvent {
  const race = findRace(e.kind, e.dates.jpDate, schedule);
  if (!race) return e;
  return {
    ...e,
    name: fixRound(e.name, race),
    dates: race.dates,
    durationDays: race.durationDays,
  };
}
