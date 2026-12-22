/**
 * 같은 대회는 한 날짜로 보여야 한다(A2). 목표(competitions.json)와 미래시·홈(future/events.json)을 맞춰 본다.
 * 수입원(future/income.json)의 대회 날짜는 보상을 받는 날이라 시작일과 다르고, 대회 기간 안이면 맞다.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Competition, FutureEvent, FutureIncomeFile, ServerDates } from '@uma/schema/data';
import type { RaceEventsSource } from '../src/collect/race-events';
import type { NewsNotice } from '../src/future/news';
import { GENERATED, SOURCES } from '../src/paths';
import { alignRaceDates, buildRaceSchedule } from '../src/steps/race-schedule';
import { readJson } from '../src/util';

const gen = (f: string) => readJson(path.join(GENERATED, f)).items;
const competitions: Competition[] = gen('competitions.json');
const events: FutureEvent[] = gen('future/events.json');
const income: FutureIncomeFile['items'] = gen('future/income.json');
const source: RaceEventsSource = readJson(path.join(SOURCES, 'race-events.json'));

const KIND = { cm: 'champions-meeting', loh: 'league-of-heroes' } as const;
/** 본문 첫머리의 "9/29 12:00から" → "09-29" */
const startOf = (text: string) =>
  /^(\d+)\/(\d+)/
    .exec(text.trim())!
    .slice(1)
    .map((x) => x.padStart(2, '0'))
    .join('-');
const kr = (d: ServerDates) => d.krDate ?? d.krEstimated ?? '';
const plus = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const races = events.filter((e) => e.kind === KIND.cm || e.kind === KIND.loh);
const firstSheetDay = kr(races[0]!.dates);

describe('대회 날짜 일치', () => {
  const listed = competitions.filter((c) => c.kind !== 'other' && c.endKr! >= firstSheetDay);

  it('목표에 있는 대회는 미래시에도 같은 시작일·종료일·확정 여부로 한 번만 나온다', () => {
    expect(listed.length).toBeGreaterThan(10);
    for (const c of listed) {
      const start = kr(c.dates);
      const same = races.filter(
        (e) =>
          e.kind === KIND[c.kind as 'cm' | 'loh'] &&
          kr(e.dates) >= start &&
          kr(e.dates) <= c.endKr!,
      );
      expect(
        same.map((e) => kr(e.dates)),
        `${c.id} ${c.name}`,
      ).toEqual([start]);
      expect(plus(start, same[0]!.durationDays!), c.id).toBe(c.endKr);
      expect(same[0]!.dates.krDate, c.id).toBe(c.dates.krDate);
    }
  });

  it('한국 일정이 있는 리그 오브 히어로스도 그 시작일을 쓴다', () => {
    for (const r of source.kr.loh.filter((x) => x.start >= firstSheetDay))
      expect(
        races.filter((e) => e.kind === KIND.loh && kr(e.dates) === r.start).length,
        `제${r.id}회`,
      ).toBe(1);
  });

  it('같은 일본 대회가 두 번 나오지 않는다', () => {
    const keys = races.map((e) => `${e.kind} ${e.dates.jpDate}`);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    for (const [kind, list] of [
      [KIND.cm, source.jp.cm],
      [KIND.loh, source.jp.loh],
    ] as const)
      for (const r of list) {
        const hits = races.filter(
          (e) => e.kind === kind && e.dates.jpDate! >= r.start && e.dates.jpDate! <= r.end,
        );
        expect(hits.length, `${kind} ${r.id}`).toBeLessThanOrEqual(1);
        if (hits[0]) expect(hits[0].dates.jpDate, `${kind} ${r.id}`).toBe(r.start);
      }
  });

  it('대회 보상을 받는 날(수입원)은 그 대회 기간 안이다', () => {
    const items = income.filter((i) => i.category === KIND.cm || i.category === KIND.loh);
    expect(items.length).toBeGreaterThan(20);
    for (const i of items) {
      const e = races.find((x) => x.incomeIds.includes(i.id))!;
      const start = kr(e.dates);
      expect(kr(i.dates) >= start && kr(i.dates) <= plus(start, e.durationDays!), i.id).toBe(true);
    }
  });
});

describe('일본 공지', () => {
  it('일정표에 있는 대회의 공지는 대회마다 하나씩 모두 나온다', () => {
    const notices: NewsNotice[] = readJson(path.join(SOURCES, 'future/news-notices.json')).items;
    const starts = notices
      .filter((n) => /「チャンピオンズミーティング .+」開催！/.test(n.title))
      .map((n) => n.postAt.slice(0, 4) + '-' + startOf(n.text));
    expect(starts.length).toBeGreaterThan(2);
    for (const start of starts)
      expect(
        races.filter((e) => e.id.startsWith('jp-') && e.dates.jpDate === start).length,
        start,
      ).toBe(1);
  });
});

describe('회차 이름', () => {
  it('수입원의 회차도 일본 일정의 회차와 같다', () => {
    const items = income.filter((i) => /^제\d+회 리그/.test(i.name));
    expect(items.length).toBeGreaterThan(5);
    for (const i of items) {
      const jp = i.dates.jpDate!;
      const race = source.jp.loh.find((r) => r.start <= jp && jp <= r.end)!;
      expect(i.name, i.id).toContain(`제${race.id}회`);
    }
  });

  it('리그 오브 히어로스 회차가 일본 일정의 회차와 같다', () => {
    const named = races.filter((e) => /^제\d+회/.test(e.name));
    expect(named.length).toBeGreaterThan(5);
    for (const e of named)
      expect(e.name).toContain(`제${source.jp.loh.find((r) => r.start === e.dates.jpDate)!.id}회`);
  });
});

describe('대회 일정표', () => {
  const comp = (id: string, krEstimated: string) =>
    ({ id, dates: { krDate: null, krEstimated, jpDate: null } }) as Competition;
  const src: RaceEventsSource = {
    source: '',
    collectedAt: '2026-12-22',
    kr: {
      loh: [
        { id: 12, start: '2026-12-04', end: '2026-12-13' },
        { id: 13, start: '2027-03-12', end: '2027-03-24' },
      ],
    },
    jp: {
      cm: [
        { id: 40, start: '2025-09-22', end: '2025-09-28' },
        { id: 44, start: '2026-03-22', end: '2026-03-28' },
      ],
      loh: [
        { id: 12, start: '2025-08-15', end: '2025-08-24' },
        { id: 13, start: '2025-11-21', end: '2025-11-30' },
      ],
    },
  };
  const schedule = buildRaceSchedule(src, [comp('cm40', '2027-01-11')], () => '2099-01-01');
  const at = (kind: FutureEvent['kind'], jpDate: string) =>
    alignRaceDates(
      {
        kind,
        name: '제1회',
        dates: { krDate: null, krEstimated: '2027-01-16', jpDate },
        durationDays: null,
      } as FutureEvent,
      schedule,
    );

  it('대회 목록 → 한국 일정 → 격차 모델 순으로 시작일을 정한다', () => {
    expect(at('champions-meeting', '2025-09-27')).toMatchObject({
      dates: { krDate: null, krEstimated: '2027-01-11', jpDate: '2025-09-22' },
      durationDays: 6,
    });
    expect(at('champions-meeting', '2026-03-27').dates.krEstimated).toBe('2099-01-01');
    // 한국 일정은 수집일까지 시작한 것만 확정
    expect(at('league-of-heroes', '2025-08-23').dates.krDate).toBe('2026-12-04');
    expect(at('league-of-heroes', '2025-11-29').dates).toMatchObject({
      krDate: null,
      krEstimated: '2027-03-12',
    });
    // 한국 종료일을 알면 일본 기간(9일) 대신 한국 기간
    expect(at('league-of-heroes', '2025-11-29').durationDays).toBe(12);
  });

  it('일정표에 없는 대회와 다른 종류는 그대로 둔다', () => {
    expect(at('champions-meeting', '2025-10-05').dates.krEstimated).toBe('2027-01-16');
    expect(at('story-event', '2025-09-27').dates.krEstimated).toBe('2027-01-16');
  });
});
