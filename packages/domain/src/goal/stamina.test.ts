import { describe, expect, it } from 'vitest';
import type { Course } from '@uma/schema/data';
import {
  correctStats,
  positionKeepDistanceCoef,
  simulateStamina,
  type StaminaCourse,
  type StaminaInput,
} from './stamina.ts';
import { staminaInputOf } from './index.ts';

const slopes = (list: [number, number, number][]) =>
  list.map(([start, end, grade]) => ({ start, end, grade }));

/** 코스 데이터에서 옮긴 형상(경사 %, 코스 보정 스탯) */
const COURSES: Record<string, StaminaCourse> = {
  tokyo2400: {
    distance: 2400,
    ground: 1,
    statThresholds: [],
    slopes: slopes([
      [0, 40, 1.5],
      [1125, 1200, 2],
      [1250, 1500, -1.5],
      [1950, 2100, 1.5],
    ]),
  },
  nakayama2500: {
    distance: 2500,
    ground: 1,
    statThresholds: [2, 4],
    slopes: slopes([
      [621, 731, 2],
      [825, 1025, 1.5],
      [1125, 1525, -1.5],
      [2325, 2435, 2],
    ]),
  },
  niigata1200: { distance: 1200, ground: 1, statThresholds: [], slopes: [] },
  hanshin1600: {
    distance: 1600,
    ground: 1,
    statThresholds: [3],
    slopes: slopes([
      [950, 1350, -1],
      [1405, 1525, 2],
    ]),
  },
  hanshin2200: {
    distance: 2200,
    ground: 1,
    statThresholds: [1],
    slopes: slopes([
      [0, 290, -1],
      [295, 420, 2],
      [1400, 1995, -1],
      [2000, 2125, 2],
    ]),
  },
};

const base = (over: Partial<StaminaInput> = {}): StaminaInput => ({
  course: COURSES.tokyo2400!,
  condition: 1,
  pace: 3,
  stats: { speed: 1600, stamina: 1000, power: 1200, guts: 800, wit: 1000 },
  aptitude: { distance: 'A', style: 'A' },
  mood: 0,
  ...over,
});

describe('correctStats', () => {
  it('1200 초과 절반·컨디션·마장·적성 보정', () => {
    const s = correctStats(
      base({
        stats: { speed: 1400, stamina: 1400, power: 1000, guts: 600, wit: 1000 },
        mood: 2,
        condition: 4,
        aptitude: { distance: 'A', style: 'B' },
        course: { ...COURSES.niigata1200!, ground: 2 },
      }),
    );
    expect(s.stamina).toBe(Math.floor(1300 * 1.04)); // 1200 + 200/2
    expect(s.speed).toBe(Math.floor(1300 * 1.04) - 50); // 불량 −50
    expect(s.power).toBe(Math.floor(1000 * 1.04) - 100); // 더트 불량 −100
    expect(s.wit).toBe(Math.floor(1000 * 1.04 * 0.85)); // 각질 적성 B
  });

  it('코스 보정 스탯은 스피드를 올린다', () => {
    const plain = correctStats(base({ course: { ...COURSES.hanshin2200!, statThresholds: [] } }));
    const bonus = correctStats(base({ course: COURSES.hanshin2200! }));
    expect(bonus.speed).toBeGreaterThan(plain.speed);
  });
});

describe('staminaInputOf', () => {
  it('코스 경사(만분율)를 %로, 각질을 계산 값으로 바꾸고 나머지는 그대로 넘긴다', () => {
    const course = {
      length: 2200,
      terrain: 1,
      statThresholds: [1],
      slopes: [
        { start: 0, end: 290, slope: -10000 },
        { start: 295, end: 420, slope: 20000 },
      ],
    } as unknown as Course;
    const { course: _, pace: __, ...values } = base();
    const input = staminaInputOf(course, { ...values, pace: '2' });
    expect(input).toEqual({
      ...values,
      pace: 2,
      course: {
        distance: 2200,
        ground: 1,
        statThresholds: [1],
        slopes: [
          { start: 0, end: 290, grade: -1 },
          { start: 295, end: 420, grade: 2 },
        ],
      },
    });
    expect(staminaInputOf(course, { ...values, pace: 'escape' }).pace).toBe('escape');
  });
});

describe('simulateStamina', () => {
  it('같은 입력이면 같은 결과(기대값 포함)', () => {
    const i = base({ positionKeep: 'expected', downhill: 'expected', temptation: 'expected' });
    expect(simulateStamina(i)).toEqual(simulateStamina(i));
  });

  it('스태미나가 많을수록 여유가 커지고 판정이 오른다', () => {
    const low = simulateStamina(base({ stats: { ...base().stats, stamina: 600 } }));
    const high = simulateStamina(base({ stats: { ...base().stats, stamina: 1400 } }));
    expect(high.marginHp).toBeGreaterThan(low.marginHp);
    expect(low.verdict).toBe('short');
    expect(['ample', 'avoid']).toContain(high.verdict);
    expect(high.reachPct).toBeGreaterThan(100);
    expect(low.finishLinePct).toBeLessThan(100);
  });

  it('회복은 최대 HP 비율만큼 더하고, 넘친 분은 버린다', () => {
    const none = simulateStamina(base());
    const one = simulateStamina(base({ recoveries: { '5.5': 1 } }));
    expect(one.recoveryHp).toBe(Math.round((none.maxHp * 5.5) / 100));
    expect(one.usableHp - none.usableHp).toBeCloseTo(one.recoveryHp, -1);
    const lots = simulateStamina(base({ recoveries: { '9.5': 10 } }));
    expect(lots.wastedRecoveryHp).toBeGreaterThan(0);
    expect(lots.usableHp).toBeLessThanOrEqual(lots.maxHp);
  });

  it('디버프는 판정 전 HP를 줄인다', () => {
    const none = simulateStamina(base());
    const hit = simulateStamina(base({ debuffs: { '3': 1 } }));
    expect(hit.debuffHp).toBe(Math.round((none.maxHp * 3) / 100));
    expect(none.usableHp - hit.usableHp).toBeCloseTo(hit.debuffHp, -1);
  });

  it('극한 모드는 안전율 없이 라인이 1.05배만큼 낮다', () => {
    const n = simulateStamina(base());
    const x = simulateStamina(base({ mode: 'extreme' }));
    expect(n.safety).toBe(1.05);
    expect(x.safety).toBe(1);
    expect(x.conserveLineHp).toBeLessThan(n.conserveLineHp);
    expect(n.conserveLineHp / x.conserveLineHp).toBeCloseTo(1.05, 2);
  });

  it('스태미나 승부: 2101m 이상·1200 초과에서만, 거리 계수로 보너스', () => {
    const stats = { speed: 1600, stamina: 1300, power: 1200, guts: 800, wit: 1000 };
    const long = simulateStamina(base({ stats }));
    expect(long.staminaDuel.eligible).toBe(true);
    expect(long.staminaDuel.coefficient).toBe(1);
    expect(long.staminaDuel.speedBonus).toBeCloseTo(Math.sqrt(100) * 0.0085, 3);
    const short = simulateStamina(base({ stats, course: COURSES.hanshin1600! }));
    expect(short.staminaDuel.eligible).toBe(false);
  });

  it('흥분·위치 잡기는 HP를 더 쓴다', () => {
    const plain = simulateStamina(base());
    expect(simulateStamina(base({ temptation: 'expected' })).marginHp).toBeLessThan(plain.marginHp);
    const pk = simulateStamina(base({ positionKeep: 'expected' }));
    expect(pk.marginHp).toBeLessThan(plain.marginHp);
    // 온존이 걸리면 위치 잡기 조정은 멈춘다(여유는 끝까지 하는 경우로 본다)
    expect(pk.positionAdjustments).toBe(0);
    const rich = base({ stats: { ...base().stats, stamina: 1500 }, positionKeep: 'expected' });
    expect(simulateStamina(rich).positionAdjustments).toBeGreaterThan(2);
  });

  it('추입은 리드 확보가 없다', () => {
    expect(simulateStamina(base({ pace: 4, positionKeep: 'expected' })).secureLeads).toBe(0);
  });

  it('위치 잡기 비용 거리 계수', () => {
    expect([1800, 2000, 2200, 2400, 2600, 3200].map(positionKeepDistanceCoef)).toEqual([
      0.3, 0.5, 0.8, 1, 1.1, 1.2,
    ]);
  });
});

/**
 * 비공식 스태미나 계산기(gorillagame, 2026-12-11 확인)와 대조. 같은 입력에서
 * 온존 라인과의 차이(HP)가 라인의 1% 안, 도달도가 1%p 안, 판정이 같다.
 */
describe('스태미나 계산기 대조', () => {
  const cases: {
    name: string;
    input: StaminaInput;
    expect: { margin: number; reach: number; verdict: string; maxSpurt: number };
  }[] = [
    {
      name: 'A 도쿄 2400 선입, 위치 잡기·내리막 기대값',
      input: base({
        stats: { speed: 2150, stamina: 1700, power: 1700, guts: 1200, wit: 1600 },
        bonus: { stamina: 40 },
        mood: 2,
        positionKeep: 'expected',
        downhill: 'expected',
      }),
      expect: { margin: 130, reach: 105.1, verdict: 'ample', maxSpurt: 1 },
    },
    {
      name: 'B 나카야마 2500 선행, 회복 3.5·5.5',
      input: base({
        course: COURSES.nakayama2500!,
        pace: 2,
        recoveries: { '3.5': 1, '5.5': 1 },
      }),
      expect: { margin: -57, reach: 97.7, verdict: 'finish', maxSpurt: 1 },
    },
    {
      name: 'C 니이가타 1200 도주',
      input: base({
        course: COURSES.niigata1200!,
        pace: 1,
        mood: 1,
        stats: { speed: 1500, stamina: 500, power: 1100, guts: 500, wit: 900 },
      }),
      expect: { margin: -7, reach: 99.4, verdict: 'finish', maxSpurt: 1 },
    },
    {
      name: 'D 한신 1600 선행, 다습, 회복 5.5·디버프 1',
      input: base({
        course: COURSES.hanshin1600!,
        pace: 2,
        condition: 2,
        stats: { speed: 1700, stamina: 700, power: 1300, guts: 700, wit: 1100 },
        recoveries: { '5.5': 1 },
        debuffs: { '1': 1 },
        positionKeep: 'expected',
      }),
      expect: { margin: -43, reach: 97.3, verdict: 'finish', maxSpurt: 1 },
    },
    {
      name: 'E 도쿄 2400 추입, 불량, 거리 B, 극한, 흥분',
      input: base({
        pace: 4,
        condition: 4,
        stats: { speed: 1800, stamina: 1300, power: 1400, guts: 900, wit: 1000 },
        aptitude: { distance: 'B', style: 'A' },
        recoveries: { '3.5': 1 },
        positionKeep: 'expected',
        temptation: 'expected',
        mode: 'extreme',
      }),
      expect: { margin: 27, reach: 101.1, verdict: 'avoid', maxSpurt: 1 },
    },
    {
      name: 'F 한신 2200 선행, 스태미나 부족',
      input: base({
        course: COURSES.hanshin2200!,
        pace: 2,
        mood: 2,
        stats: { speed: 1900, stamina: 800, power: 1300, guts: 600, wit: 1200 },
        positionKeep: 'expected',
        downhill: 'expected',
      }),
      expect: { margin: -433, reach: 82.3, verdict: 'short', maxSpurt: 0.824 },
    },
  ];
  for (const c of cases)
    it(c.name, () => {
      const r = simulateStamina(c.input);
      expect(Math.abs(r.marginHp - c.expect.margin)).toBeLessThanOrEqual(r.conserveLineHp * 0.01);
      expect(Math.abs(r.reachPct - c.expect.reach)).toBeLessThanOrEqual(1);
      expect(r.verdict).toBe(c.expect.verdict);
      expect(Math.abs(r.lastSpurt.maxSpeedRate - c.expect.maxSpurt)).toBeLessThanOrEqual(0.05);
    });
});
