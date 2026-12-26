/** 유튜브 영상에서 옮긴 대회 코스·유튜버 의견(sources/future/youtube.json) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FutureEvent } from '@uma/schema/data';
import { YoutubeFile, buildOpinions, fillRaceCourses } from '../src/future/youtube';
import { GENERATED, SOURCES } from '../src/paths';
import type { ScheduledRace } from '../src/steps/race-schedule';
import { readJson } from '../src/util';

const file = YoutubeFile.parse(readJson(path.join(SOURCES, 'future/youtube.json')));
const events: FutureEvent[] = readJson(path.join(GENERATED, 'future/events.json')).items;
const courses = readJson(path.join(GENERATED, 'courses/index.json')).items;
const at = (kind: string, month: string) =>
  events.find((e) => e.kind === kind && e.dates.krEstimated?.startsWith(month));

const race = (no: number, krEstimated: string): ScheduledRace => ({
  kind: 'champions-meeting',
  no,
  jpStart: '2026-03-22',
  jpEnd: '2026-03-28',
  dates: { krDate: null, krEstimated, jpDate: '2026-03-22' },
  durationDays: 6,
});
const event = (over: Partial<FutureEvent> = {}): FutureEvent => ({
  id: 'x',
  kind: 'champions-meeting',
  name: 'x',
  nameJa: null,
  dates: { krDate: null, krEstimated: '2027-07-11', jpDate: '2026-03-22' },
  durationDays: 6,
  summary: null,
  course: null,
  incomeIds: [],
  sources: [],
  ...over,
});
const races = [race(44, '2027-07-11')];
const only = (over: Partial<YoutubeFile>): YoutubeFile => ({
  ...file,
  courses: [],
  opinions: [],
  ...over,
});

describe('대회 코스 채우기', () => {
  it('2027년 챔피언스 미팅·리그 오브 히어로스에 모두 코스가 있고 예상 그대로다', () => {
    const list = events.filter(
      (e) =>
        ['champions-meeting', 'league-of-heroes'].includes(e.kind) &&
        (e.dates.krDate ?? e.dates.krEstimated)!.startsWith('2027'),
    );
    expect(list).toHaveLength(12);
    for (const e of list) {
      expect(e.course?.distance, e.id).toBeGreaterThan(0);
      expect(e.dates.krDate, e.id).toBeNull();
    }
    expect(at('league-of-heroes', '2027-03')!.course).toEqual({
      trackName: '모리오카',
      distance: 1600,
      ground: 'dirt',
    });
    expect(at('league-of-heroes', '2027-03')!.sources.at(-1)!.url).toMatch(/youtube\.com.*t=250s$/);
    // 목표의 대회 목록에 있는 대회는 그 코스를 쓴다
    expect(at('champions-meeting', '2027-01')!.course!.trackName).toBe('교토');
  });

  it('이미 있는 코스와 날짜는 바꾸지 않는다', () => {
    const f = only({ courses: file.courses.filter((c) => c.race === 'cm44') });
    const known = event({ course: { trackName: '도쿄', distance: 1800, ground: 'turf' } });
    expect(fillRaceCourses([known], races, [], courses, f)).toEqual([known]);
    const [filled] = fillRaceCourses([event()], races, [], courses, f);
    expect(filled).toMatchObject({ dates: event().dates, course: { distance: 2200 } });
  });

  it('없는 대회·코스는 빌드를 멈춘다', () => {
    const [c] = file.courses.filter((x) => x.race === 'cm44');
    expect(() => fillRaceCourses([event()], [], [], courses, only({ courses: [c!] }))).toThrow(
      /cm44/,
    );
    const wrong = only({ courses: [{ ...c!, distance: 2201 }] });
    expect(() => fillRaceCourses([event()], races, [], courses, wrong)).toThrow(/2201/);
  });
});

describe('유튜버 의견', () => {
  const known = {
    events: [event()],
    races,
    banners: new Set(['b-1']),
    cards: new Set(['112901']),
  };
  const base = { video: 'k20', at: '3:29', subject: '이름', text: '의견', runners: [] };

  it('회차는 일정으로, 시각은 초로 바꾸고 영상의 전제를 물려받는다', () => {
    const f = only({
      opinions: [
        { ...base, race: 'cm44' },
        { ...base, banner: 'b-1', basis: '일반 유저', video: 'n21', at: null },
      ],
    });
    expect(buildOpinions(f, known).items).toMatchObject([
      { target: { kind: 'event', id: 'x' }, at: 209, basis: '추입 계정', until: null },
      { target: { kind: 'banner', id: 'b-1' }, at: null, basis: '일반 유저' },
    ]);
  });

  it('없는 픽업·대회·카드·영상은 빌드를 멈춘다', () => {
    const bad = [
      { ...base, banner: 'b-2' },
      { ...base, race: 'cm99' },
      { ...base, event: 'nope' },
      { ...base, banner: 'b-1', video: 'z1' },
      { ...base, banner: 'b-1', runners: [{ name: 'x', cardId: '1', styles: [] }] },
    ];
    for (const o of bad)
      expect(() => buildOpinions(only({ opinions: [o as never] }), known)).toThrow(/유튜브 의견/);
  });

  it('의견마다 대상은 하나다', () => {
    const two = { ...file, opinions: [{ ...base, banner: 'b-1', race: 'cm44' }] };
    expect(YoutubeFile.safeParse(two).success).toBe(false);
  });
});
