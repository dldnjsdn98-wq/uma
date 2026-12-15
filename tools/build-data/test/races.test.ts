/**
 * 레이스 목록(T06) 변환과 check:data 규칙.
 */
import { describe, expect, it } from 'vitest';
import type { RacesSource } from '../src/collect/races';
import { buildRaces } from '../src/steps/races';

type SrcRace = RacesSource['races'][number];
const race = (over: Partial<SrcRace> = {}): SrcRace => ({
  id: 100101,
  name_ko: '페브러리 스테이크스',
  name_ja: 'フェブラリーステークス',
  grade: 100,
  track: 10006,
  course_id: 10611,
  terrain: 2,
  distance: 1600,
  direction: 2,
  ...over,
});
const src = (races: SrcRace[], instances: RacesSource['instances'] = []): RacesSource => ({
  source: 'https://gametora.com/ko/umamusume/races',
  collectedAt: '2026-12-15',
  races,
  instances,
});
const courses = new Map([
  ['10611', { trackId: '10006', length: 1600 }],
  ['10914', { trackId: '10009', length: 2500 }],
]);

describe('buildRaces', () => {
  it('코드를 이름으로 바꾸고 육성 일정을 붙인다', () => {
    const out = buildRaces(
      src(
        [
          race(),
          race({
            id: 101001,
            grade: 700,
            track: 10009,
            course_id: 10914,
            terrain: 1,
            distance: 2500,
            direction: 1,
          }),
        ],
        [
          { race: 100101, year: 2, month: 2, half: 2 },
          { race: 100101, year: 3, month: 2, half: 2 },
        ],
      ),
      courses,
    );
    expect(out.items[0]).toEqual({
      id: '100101',
      nameKo: '페브러리 스테이크스',
      nameJa: 'フェブラリーステークス',
      grade: 'G1',
      trackId: '10006',
      courseKey: '10611',
      terrain: 'dirt',
      distance: 1600,
      direction: 'left',
      schedule: [
        { year: 2, month: 2, half: 2 },
        { year: 3, month: 2, half: 2 },
      ],
    });
    expect(out.items[1]).toMatchObject({
      grade: 'Pre-OP',
      terrain: 'turf',
      direction: 'right',
      schedule: [],
    });
  });

  it('pre_nar·영어판 미출시·순회 개최 표시는 notes로 남긴다', () => {
    const out = buildRaces(
      src([race({ did_not_exist: 'pre_nar', unreleased_servers: ['en'], alts: 2 })]),
      courses,
    );
    expect(out.notes.some((n) => n.includes("'pre_nar'") && n.includes('(100101)'))).toBe(true);
    expect(out.notes.some((n) => n.startsWith('GameTora 영어판 미출시 표시 1건'))).toBe(true);
    expect(out.notes.some((n) => n.startsWith('개최 경기장이 해마다'))).toBe(true);
  });

  it.each<[string, RacesSource]>([
    ['중복 id', src([race(), race()])],
    ['없는 코스', src([race({ course_id: 99999 })])],
    ['코스와 다른 경기장', src([race({ track: 10005 })])],
    ['코스와 다른 거리', src([race({ distance: 1800 })])],
    ['알 수 없는 등급', src([race({ grade: 900 })])],
    ['알 수 없는 방향', src([race({ direction: 3 })])],
    ['없는 레이스의 일정', src([race()], [{ race: 1, year: 1, month: 6, half: 2 }])],
  ])('%s면 실패한다', (_, input) => {
    expect(() => buildRaces(input, courses)).toThrow();
  });
});
