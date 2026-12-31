/**
 * 레이스 목록(T06) 변환과 check:data 규칙.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Character, Race, TrainingScenario } from '@uma/schema/data';
import type { RacesSource } from '../src/collect/races';
import { GENERATED } from '../src/paths';
import { addFanGoals } from '../src/steps/fan-goals';
import { addRaceAliases, buildRaces } from '../src/steps/races';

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
  fansFirst: { 30: 11000 },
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
          { race: 100101, year: 2, month: 2, half: 2, fans_needed: 12000, fans_gain: 30 },
          { race: 100101, year: 3, month: 2, half: 2, fans_needed: 12000, fans_gain: 30 },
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
      fansNeeded: 12000,
      fansFirst: 11000,
    });
    expect(out.items[1]).not.toHaveProperty('fansNeeded');
    expect(out.items[1]).toMatchObject({
      grade: 'Pre-OP',
      terrain: 'turf',
      direction: 'right',
      schedule: [],
    });
  });

  it('한국판 팬 표에 없는 id면 1착의 팬 수를 비운다', () => {
    const row = { race: 100101, year: 2, month: 2, half: 2, fans_needed: 350, fans_gain: 58 };
    const [item] = buildRaces(src([race()], [row]), courses).items;
    expect(item).toMatchObject({ fansNeeded: 350 });
    expect(item).not.toHaveProperty('fansFirst');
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
    [
      '해마다 다른 팬 수',
      src(
        [race()],
        [
          { race: 100101, year: 2, month: 2, half: 2, fans_needed: 350, fans_gain: 30 },
          { race: 100101, year: 3, month: 2, half: 2, fans_needed: 400, fans_gain: 30 },
        ],
      ),
    ],
    [
      '없는 레이스의 일정',
      src([race()], [{ race: 1, year: 1, month: 6, half: 2, fans_needed: 0, fans_gain: 1 }]),
    ],
  ])('%s면 실패한다', (_, input) => {
    expect(() => buildRaces(input, courses)).toThrow();
  });
});

describe('다른 표기(D357)', () => {
  const races = JSON.parse(fs.readFileSync(path.join(GENERATED, 'races.json'), 'utf8'))
    .items as Race[];
  const alias = (id: string, ...aliases: string[]) => ({ items: [{ id, aliases }] });

  it('이름은 그대로 두고 다른 표기만 더한다', () => {
    const of = (id: string) => races.find((r) => r.id === id)!;
    expect([of('408801').nameKo, of('408801').aliases]).toEqual([
      '부용꽃 스테이크스',
      ['제비꽃 스테이크스'],
    ]);
    expect([of('202501').nameKo, of('202501').aliases]).toEqual(['올 커머스', ['올커머']]);
    expect(races.filter((r) => r.aliases)).toHaveLength(2);
  });
  it('없는 레이스, 자기 이름, 같은 때 열리는 레이스의 이름은 넣을 수 없다', () => {
    expect(() => addRaceAliases(races, alias('1', '별칭'))).toThrow('없는 레이스 1');
    expect(() => addRaceAliases(races, alias('408801', '부용꽃 스테이크스'))).toThrow(
      '구별할 수 없음',
    );
    const same = races.find(
      (r) =>
        r.id !== '408801' && r.schedule.some((s) => s.year === 1 && s.month === 9 && s.half === 2),
    )!;
    expect(() => addRaceAliases(races, alias('408801', same.nameKo))).toThrow('구별할 수 없음');
  });
});

describe('팬 수(T25)', () => {
  const items = <T>(file: string) =>
    JSON.parse(fs.readFileSync(path.join(GENERATED, file), 'utf8')).items as T[];

  it('육성 일정에 나오는 레이스에만 필요한 팬 수와 1착의 팬 수가 있다', () => {
    for (const r of items<Race>('races.json')) {
      const scheduled = r.schedule.length > 0;
      expect([r.id, r.fansNeeded != null, r.fansFirst != null]).toEqual([
        r.id,
        scheduled,
        scheduled,
      ]);
    }
  });
  it('육성마의 팬 수 목표와, 목표를 따로 정하는 시나리오', () => {
    const characters = items<Character>('characters.json');
    const goals = (id: string) => characters.find((c) => c.id === id)!.fanGoals;
    expect(goals('1052')).toEqual([
      { turn: 37, fans: 5000 },
      { turn: 45, fans: 9000 },
      { turn: 48, fans: 12000 },
    ]);
    expect(goals('1001')).toBeUndefined();
    expect(
      items<TrainingScenario>('scenarios.json')
        .filter((s) => s.ownGoals)
        .map((s) => s.id),
    ).toEqual(['climax', 'larc', 'beyond-dreams']);
  });
  it('목록에 없는 육성마의 목표는 실패한다', () => {
    expect(() =>
      addFanGoals([], { items: [{ character: 1, goals: [{ turn: 24, fans: 3000 }] }] }),
    ).toThrow('없는 육성마 1');
  });
});
