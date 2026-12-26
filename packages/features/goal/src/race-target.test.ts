/**
 * 레이스 이름으로 고른 레이스 목표(race.raceId, 선택 필드). 실제 데이터(packages/data/generated)로 확인한다.
 * 예전 목표(raceId 없음)는 코스로만 계산하고 이름도 코스로 보인다.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildGoalProfile } from '@uma/domain/goal';
import type { Goal, GoalTarget } from '@uma/schema/goal';
import { nameOfTarget } from './auto-name.ts';
import { goalData, loadBase, raceOf, setDataClient } from './data.ts';
import { raceSeason, sameTarget, sortedRaces } from './model.ts';
import { goalStore } from './store.ts';

const raceGoal = (target: GoalTarget): Goal => ({
  id: 'g-race',
  name: 'race',
  target,
  pace: '2',
  runnerCardId: null,
  adjustments: { required: [], excluded: [], weights: {} },
  balance: null,
  valuator: 'auto',
  createdAt: '',
  updatedAt: '',
});

const OLD: GoalTarget = { kind: 'race', courseKey: '10906', season: 0, weather: 0, condition: 0 };
/** 타카라즈카 기념(한신 2200) */
const TAKARAZUKA = '101201';

beforeAll(() => {
  setDataClient(createDataClient({ fetchJson: readFromDirectory() }));
});

describe('레이스 목록', () => {
  it('목록을 불러오고 G1이 먼저, 일정 밖 변형은 같은 등급 안에서 뒤', async () => {
    const b = await loadBase();
    expect(b.races.length).toBeGreaterThan(300);
    const sorted = sortedRaces(b.races);
    expect(sorted[0]!.grade).toBe('G1');
    const g1 = sorted.filter((r) => r.grade === 'G1');
    const firstOff = g1.findIndex((r) => r.schedule.length === 0);
    expect(g1.slice(firstOff).every((r) => r.schedule.length === 0)).toBe(true);
  });

  it('육성 일정의 달로 계절을 정한다(일정 밖은 미확인 0)', () => {
    const at = (month: number) => raceSeason({ schedule: [{ year: 2, month, half: 1 }] });
    expect([3, 6, 9, 12, 1].map(at)).toEqual([1, 2, 3, 4, 4]);
    expect(raceSeason({ schedule: [] })).toBe(0);
  });
});

describe('race.raceId', () => {
  it('예전 목표(raceId 없음)는 저장 형식에 맞고, 코스 이름으로 계산된다', async () => {
    expect(goalStore.schema.safeParse({ activeId: 'g-race', goals: [raceGoal(OLD)] }).success).toBe(
      true,
    );
    const p = buildGoalProfile(raceGoal(OLD), await goalData(raceGoal(OLD)))!;
    expect(p.race.name).toBe('한신 2200m');
    expect(p.course.courseKey).toBe('10906');
    expect(nameOfTarget(await loadBase(), OLD)).toBe('한신 2200m');
  });

  it('레이스를 골랐으면 이름이 레이스명이고 계산은 같다', async () => {
    const b = await loadBase();
    const race = b.races.find((r) => r.id === TAKARAZUKA)!;
    expect(race.courseKey).toBe('10906');
    const t: GoalTarget = { ...OLD, raceId: TAKARAZUKA };
    expect(goalStore.schema.safeParse({ activeId: 'g-race', goals: [raceGoal(t)] }).success).toBe(
      true,
    );
    const withRace = buildGoalProfile(raceGoal(t), await goalData(raceGoal(t)))!;
    const without = buildGoalProfile(raceGoal(OLD), await goalData(raceGoal(OLD)))!;
    expect(withRace.race.name).toBe(race.nameKo);
    expect(nameOfTarget(await loadBase(), t)).toBe(race.nameKo);
    expect(withRace.skills.map((s) => s.skillId)).toEqual(without.skills.map((s) => s.skillId));
  });

  it('목록에 없는 raceId나 코스가 다른 raceId는 courseKey로 폴백한다', async () => {
    const b = await loadBase();
    const missing = { ...OLD, raceId: '999999' } as const;
    expect(raceOf(b, missing)).toBeNull();
    const otherCourse = { ...OLD, courseKey: '10606', raceId: TAKARAZUKA } as const;
    expect(raceOf(b, otherCourse)).toBeNull();
    const p = buildGoalProfile(raceGoal(missing), await goalData(raceGoal(missing)))!;
    expect(p.race.name).toBe('한신 2200m');
  });

  it('같은 대상 판단: 둘 다 레이스를 골랐을 때만 레이스까지 비교한다', () => {
    expect(sameTarget({ ...OLD, raceId: TAKARAZUKA }, OLD)).toBe(true);
    expect(sameTarget({ ...OLD, raceId: TAKARAZUKA }, { ...OLD, raceId: '100502' })).toBe(false);
    expect(sameTarget({ ...OLD, raceId: TAKARAZUKA }, { ...OLD, raceId: TAKARAZUKA })).toBe(true);
  });
});
