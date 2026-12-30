import { describe, expect, it } from 'vitest';
import type { Competition, Course, MarginsFile, SkillDetail } from '@uma/schema/data';
import type { Goal } from '@uma/schema/goal';
import {
  aptitudeWithFactors,
  analyzeCourse,
  analyzeEffects,
  boostFromStars,
  buildGoalProfile,
  chainValuators,
  conditionFitness,
  conditionZones,
  createHeuristicValuator,
  HEURISTIC,
  HEURISTIC_BY_DISTANCE,
  HEURISTIC_LEGACY,
  heuristicCoefficients,
  createMarginsValuator,
  defaultBalanceRules,
  displayStamina,
  effectiveStamina,
  estimateRecovery,
  evaluateBalance,
  guideReferenceStats,
  staminaCutGapPct,
  liveCondition,
  mergeSpans,
  phaseSpans,
  recoveryTiming,
  recoveryValue,
  skillCategory,
  statProfile,
  valuationOf,
  ZONE_KEYS,
  type GoalData,
  type GoalSkill,
  type ValuationContext,
} from './index.ts';

const course: Course = {
  courseKey: '10906',
  trackId: '10009',
  trackName: '한신',
  length: 2200,
  distanceCategory: 3,
  terrain: 1,
  turn: 1,
  inout: 2,
  corners: [
    { start: 520, end: 710, number: 1 },
    { start: 710, end: 900, number: 2 },
    { start: 1250, end: 1550, number: 3 },
    { start: 1550, end: 1844, number: 4 },
  ],
  straights: [
    { start: 0, end: 520, frontType: 1 },
    { start: 900, end: 1250, frontType: 2 },
    { start: 1844, end: 2200, frontType: 1 },
  ],
  slopes: [
    { start: 295, end: 420, slope: 20000 },
    { start: 1400, end: 1995, slope: -10000 },
    { start: 2000, end: 2125, slope: 20000 },
  ],
  phases: [
    { start: 0, end: 367, id: 0 },
    { start: 367, end: 1467, id: 1 },
    { start: 1467, end: 1833, id: 2 },
    { start: 1833, end: 2200, id: 3 },
  ],
  laps: [],
  positionKeepEnd: 917,
  spurtStart: { lap: 1, meters: 1467, location: ['corner'] },
  statThresholds: [1],
  noMansLand: [],
  overlaps: [],
  terrainChanges: [],
};
const flat: Course = { ...course, courseKey: '99999', slopes: [] };

const competition: Competition = {
  id: 'cm-test',
  kind: 'cm',
  name: '테스트 챔미',
  status: 'confirmed',
  dates: { krDate: '2026-11-01', krEstimated: null, jpDate: null },
  endKr: '2026-11-07',
  courseKey: '10906',
  trackId: '10009',
  trackName: '한신',
  distance: 2200,
  ground: 1,
  turn: 1,
  season: 2,
  weather: 1,
  condition: 1,
  banned: ['금지 스킬'],
  banPolicy: null,
  recommendedByStyle: { '2': ['추천 스킬'] },
  note: null,
  guideNote: null,
  source: null,
  guideUrl: null,
};

const skill = (
  id: string,
  name: string,
  condition = '',
  extra: Partial<GoalSkill> = {},
): GoalSkill => ({
  id,
  name,
  rarity: 1,
  inherited: false,
  harm: null,
  conditionGroups: [{ precondition: '', condition }],
  ...extra,
});
const detail = (
  condition: string,
  effects: { type: number; value: number }[],
  baseTime = 30000,
): Pick<SkillDetail, 'groups'> => ({
  groups: [
    {
      baseTime,
      cooldown: null,
      precondition: '',
      condition,
      effects: effects.map((e) => ({ ...e, target: 1 })),
    },
  ],
});

const goal = (patch: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  name: '테스트',
  target: { kind: 'competition', competitionId: 'cm-test' },
  pace: '2',
  runnerCardId: null,
  adjustments: { required: [], excluded: [], weights: {} },
  balance: null,
  valuator: 'auto',
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  ...patch,
});

const SKILLS: Record<string, [GoalSkill, Pick<SkillDetail, 'groups'>]> = {
  late: [skill('1', '종반 속도', 'phase>=2'), detail('phase>=2', [{ type: 27, value: 3500 }])],
  accel: [
    skill('2', '종반 가속', 'phase==2&is_finalcorner==1'),
    detail('phase==2&is_finalcorner==1', [{ type: 31, value: 4000 }], 12000),
  ],
  heal: [skill('3', '코너 회복', 'corner!=0'), detail('corner!=0', [{ type: 9, value: 550 }], 0)],
  uphill: [
    skill('4', '종반 오르막', 'phase>=2&slope==1'),
    detail('phase>=2&slope==1', [{ type: 27, value: 3500 }]),
  ],
  banned: [skill('5', '금지 스킬'), detail('', [{ type: 27, value: 3500 }])],
  dirt: [
    skill('6', '더트 속도', 'ground_type==2'),
    detail('ground_type==2', [{ type: 27, value: 3500 }]),
  ],
  guide: [skill('7', '추천 스킬', 'phase==1'), detail('phase==1', [{ type: 27, value: 500 }])],
  small: [
    skill('8', '작은 속도', 'phase==1'),
    detail('phase==1', [{ type: 27, value: 500 }], 10000),
  ],
  unique: [
    skill('10', '남의 고유', 'phase>=2', { rarity: 3 }),
    detail('phase>=2', [{ type: 27, value: 3500 }], 50000),
  ],
  lucky: [
    skill('9', '운 좋은 속도', 'phase>=2&random_lot==20'),
    detail('phase>=2&random_lot==20', [{ type: 27, value: 3500 }]),
  ],
};

const data = (patch: Partial<GoalData> = {}): GoalData => ({
  skills: Object.values(SKILLS).map(([s]) => s),
  details: new Map(Object.values(SKILLS).map(([s, d]) => [s.id, d])),
  competitions: [competition],
  course,
  margins: null,
  ...patch,
});

describe('코스 분석', () => {
  it('구간 경계는 1/6, 2/3, 5/6', () => {
    expect(phaseSpans(2400).map((p) => [p.start, p.end])).toEqual([
      [0, 400],
      [400, 1600],
      [1600, 2000],
      [2000, 2400],
    ]);
  });

  it('코스 데이터로 오르막·마지막 코너·마지막 직선을 뽑는다', () => {
    const c = analyzeCourse(course, {
      distance: 2200,
      ground: 1,
      turn: 1,
      trackId: '10009',
      trackName: '한신',
    });
    expect(c.uphills).toEqual([
      { start: 295, end: 420 },
      { start: 2000, end: 2125 },
    ]);
    expect(c.downhills).toHaveLength(1);
    expect(c.finalCorner).toEqual({ start: 1550, end: 1844 });
    expect(c.lastStraight).toEqual({ start: 1844, end: 2200 });
    expect(c.spurtStart).toBe(1467);
    expect(c.bonusStats).toEqual(['speed']);
    expect(c.distanceType).toBe('middle');
    expect(c.estimated).toBe(false);
  });

  it('코스 데이터가 없으면 거리 비율로 추정한다', () => {
    const c = analyzeCourse(null, {
      distance: 3000,
      ground: 1,
      turn: null,
      trackId: null,
      trackName: null,
    });
    expect(c.estimated).toBe(true);
    expect(c.distanceType).toBe('long');
    expect(c.spurtStart).toBe(2000);
    expect(c.corners).toEqual([]);
  });

  it('스탯 비중: 장거리는 스태미나, 단거리는 스피드·파워가 크다(합 1)', () => {
    const long = statProfile(
      analyzeCourse(null, {
        distance: 3200,
        ground: 1,
        turn: null,
        trackId: null,
        trackName: null,
      }),
      2,
    );
    const short = statProfile(
      analyzeCourse(null, {
        distance: 1200,
        ground: 1,
        turn: null,
        trackId: null,
        trackName: null,
      }),
      2,
    );
    expect(long.weights.stamina).toBeGreaterThan(short.weights.stamina);
    expect(short.weights.speed).toBeGreaterThan(long.weights.speed);
    for (const p of [long, short])
      expect(Object.values(p.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
    expect(short.order[0]).toBe('speed');
  });
});

describe('필요 회복량', () => {
  it('장거리일수록 크고, 단거리 선입은 극한 모드에서 0', () => {
    const short = estimateRecovery(1200, 2).requiredPct;
    const mid = estimateRecovery(2200, 2).requiredPct;
    const long = estimateRecovery(3200, 2).requiredPct;
    expect(estimateRecovery(1200, 3, undefined, 'extreme').requiredPct).toBe(0);
    expect(mid).toBeGreaterThan(short);
    expect(long).toBeGreaterThan(mid);
    expect(long).toBeGreaterThan(8); // 금 회복(5.5%) 2개 수준
  });

  it('같은 스태미나면 거리에 따라 단조 증가, 스태미나가 높으면 줄어든다', () => {
    const stats = { stamina: 800, guts: 450 };
    const xs = [1600, 2000, 2400, 3000, 3600].map((d) => estimateRecovery(d, 2, stats).requiredPct);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1]!);
    expect(estimateRecovery(3000, 2, { stamina: 1200, guts: 450 }).requiredPct).toBeLessThan(
      estimateRecovery(3000, 2, stats).requiredPct,
    );
  });

  it('온존 기준은 스퍼트 기준보다 엄격하고, 판정 구간은 진행 10/24~15/24(비공식 도구 기준)', () => {
    for (const d of [2000, 2400, 3200]) {
      const r = estimateRecovery(d, 2);
      expect(r.requiredPct).toBe(r.conservePct);
      expect(r.conservePct).toBeGreaterThan(r.spurtPct);
    }
    expect(estimateRecovery(2400, 2).conserveWindow).toEqual({ start: 1000, end: 1500 });
  });

  it('평소 모드는 안전율 ×1.05만큼 극한 모드보다 엄격하다', () => {
    for (const d of [1600, 2200, 3200]) {
      const normal = estimateRecovery(d, 2);
      const extreme = estimateRecovery(d, 2, undefined, 'extreme');
      expect(normal.conserveMode).toBe('normal');
      expect(extreme.conserveMode).toBe('extreme');
      expect(normal.conservePct).toBeGreaterThan(extreme.conservePct);
      expect(normal.staminaWithoutRecovery).toBeGreaterThan(extreme.staminaWithoutRecovery);
      expect(normal.spurtPct).toBe(extreme.spurtPct); // 스퍼트 기준은 여유와 무관
    }
  });

  it('표시 스태미나 1200 초과분은 1/2로 본다', () => {
    expect(effectiveStamina(1000)).toBe(1000);
    expect(effectiveStamina(1500)).toBe(1350);
    expect(effectiveStamina(3000)).toBe(1850); // 상한 2500
    expect(displayStamina(1350)).toBe(1500);
    // 1200을 넘으면 같은 표시 차이도 HP 차이가 반
    const a = estimateRecovery(3200, 2, { stamina: 1100, guts: 500 }).requiredPct;
    const b = estimateRecovery(3200, 2, { stamina: 1200, guts: 500 }).requiredPct;
    const c = estimateRecovery(3200, 2, { stamina: 1300, guts: 500 }).requiredPct;
    expect(a - b).toBeGreaterThan(b - c);
  });

  it('스태미나 승부는 2101m부터', () => {
    expect(estimateRecovery(2100, 2).staminaDuel.eligible).toBe(false);
    expect(estimateRecovery(2200, 2).staminaDuel).toEqual({
      eligible: true,
      threshold: 1200,
      coefficient: 0.5,
    });
    expect(
      [2000, 2200, 2400, 2500, 3200].map((d) => estimateRecovery(d, 2).staminaDuel.coefficient),
    ).toEqual([0, 0.5, 1, 1.5, 1.8]);
  });

  it('발동 시점: 온존 판정 구간 전·안·뒤', () => {
    const r = estimateRecovery(2400, 2); // 1099~1500m
    expect(recoveryTiming([{ start: 400, end: 1000 }], r)).toBe('before');
    expect(recoveryTiming([{ start: 1000, end: 1200 }], r)).toBe('inside');
    expect(recoveryTiming([{ start: 0, end: 2400 }], r)).toBe('inside');
    expect(recoveryTiming([{ start: 1600, end: 2400 }], r)).toBe('after');
    expect(recoveryTiming([], r)).toBeNull();
  });

  it('회복 없이 완주하는 스태미나를 돌려준다', () => {
    const r = estimateRecovery(2400, 2);
    expect(
      estimateRecovery(2400, 2, { stamina: r.staminaWithoutRecovery, guts: r.referenceGuts })
        .requiredPct,
    ).toBe(0);
  });
});

describe('발동 구간', () => {
  const race2200 = { distance: 2200, ground: 1, turn: 1, trackId: null, trackName: null };
  const c = analyzeCourse(course, race2200);
  const noSlope = analyzeCourse(flat, {
    distance: 2200,
    ground: 1,
    turn: 1,
    trackId: null,
    trackName: null,
  });

  it('구간·코너·직선·남은 거리', () => {
    expect(conditionZones('phase>=2', c)).toEqual([{ start: 1467, end: 2200 }]);
    expect(conditionZones('phase_laterhalf_random==1', c)).toEqual([{ start: 917, end: 1467 }]);
    expect(conditionZones('corner==0', c)).toEqual([
      { start: 0, end: 520 },
      { start: 900, end: 1250 },
      { start: 1844, end: 2200 },
    ]);
    expect(conditionZones('remain_distance<=200', c)).toEqual([{ start: 2000, end: 2200 }]);
    expect(conditionZones('is_finalcorner==1&corner!=0', c)).toEqual([{ start: 1550, end: 1844 }]);
    expect(conditionZones('is_last_straight==1', c)).toEqual([{ start: 1844, end: 2200 }]);
  });

  it('구간의 앞뒤 일부와 직선(D238)', () => {
    // 무작위가 붙은 키와 같은 구간이다
    for (const part of ['firsthalf', 'laterhalf', 'firstquarter'])
      for (const id of [0, 1, 2, 3])
        expect(conditionZones(`phase_${part}==${id}`, c)).toEqual(
          conditionZones(`phase_${part}_random==${id}`, c),
        );
    expect(conditionZones('phase_firsthalf==1', c)).toEqual([{ start: 367, end: 917 }]);
    expect(conditionZones('phase_laterhalf==1', c)).toEqual([{ start: 917, end: 1467 }]);
    expect(conditionZones('phase_firstquarter==2', c)).toEqual([{ start: 1467, end: 1558.5 }]);
    // 직선과 겹치는 곳만
    expect(conditionZones('phase_straight_random==1', c)).toEqual([
      { start: 367, end: 520 },
      { start: 900, end: 1250 },
    ]);
    expect(conditionZones('phase_first_half_straight_random==1', c)).toEqual([
      { start: 367, end: 520 },
      { start: 900, end: 917 },
    ]);
    expect(conditionZones('phase_latter_half_straight_random==1', c)).toEqual([
      { start: 917, end: 1250 },
    ]);
    // 종반(1467~1833)은 모두 코너라 발동할 곳이 없다
    expect(conditionZones('phase_straight_random==2', c)).toEqual([]);
  });

  it('펄롱(출발부터 200m씩, 0부터)과 후반 오르막', () => {
    // 무이 2펄롱째, 무삼 3펄롱째, 칼스톤 라이트 오의 고유 4펄롱째
    expect(conditionZones('furlong==1', c)).toEqual([{ start: 200, end: 400 }]);
    expect(conditionZones('furlong==2', c)).toEqual([{ start: 400, end: 600 }]);
    expect(conditionZones('furlong==3', c)).toEqual([{ start: 600, end: 800 }]);
    expect(conditionZones('furlong==1&corner==0', c)).toEqual([{ start: 200, end: 400 }]);
    expect(conditionZones('furlong>=10', c)).toEqual([{ start: 2000, end: 2200 }]);
    // 오르막 295~420과 2000~2125 가운데 후반 것만
    expect(conditionZones('up_slope_random_later_half==1', c)).toEqual([
      { start: 2000, end: 2125 },
    ]);
    expect(conditionZones('up_slope_random_later_half==1', noSlope)).toEqual([]);
  });

  it('corner==0은 직선 목록에 빠진 곳도 코너가 아니면 든다(D326)', () => {
    // 1200m 코스 10501처럼 출발 직후의 직선이 목록에 없는 코스
    const c1 = analyzeCourse({ ...course, straights: course.straights.slice(1) }, race2200);
    expect(conditionZones('corner==0', c1)).toEqual(conditionZones('corner==0', c));
    expect(conditionZones('phase==0&corner==0', c1)).toEqual([{ start: 0, end: 367 }]);
    // 직선을 고르는 조건은 직선 목록을 그대로 쓴다
    expect(conditionZones('straight_random==1', c1)).toEqual([
      { start: 900, end: 1250 },
      { start: 1844, end: 2200 },
    ]);
    expect(conditionZones('corner==0', analyzeCourse(null, race2200))).toEqual([
      { start: 0, end: 2200 },
    ]);
  });

  it('코너가 없는 코스: 코너가 필요한 스킬은 발동하지 않는다(D257)', () => {
    const race = { distance: 1000, ground: 1, turn: 4, trackId: null, trackName: null };
    const whole = [{ start: 0, end: 1000 }];
    const line = analyzeCourse(
      {
        ...course,
        length: 1000,
        corners: [],
        slopes: [],
        phases: [],
        straights: [{ start: 0, end: 1000, frontType: 1 }],
      },
      race,
    );
    for (const cond of [
      'is_finalcorner==1',
      'is_finalcorner==1&corner!=0',
      'is_finalcorner_random==1',
      'is_finalcorner_laterhalf==1',
    ])
      expect(conditionZones(cond, line), cond).toEqual([]);
    expect(conditionZones('is_finalcorner==0', line)).toEqual(whole);
    // 최종 코너 뒤 직선은 발동한다(실측 마신차에 값이 있다). 다른 갈래의 corner==0은 상관없다
    expect(conditionZones('is_finalcorner==1&corner==0', line)).toEqual(whole);
    expect(conditionZones('is_finalcorner==1&corner==0&phase>=2', line)).toEqual([
      { start: 667, end: 1000 },
    ]);
    expect(conditionZones('is_finalcorner==1@phase==0&corner==0', line)).toEqual([
      { start: 0, end: 167 },
    ]);
    // 추정 코스는 코너를 모르므로 좁히지 않는다
    const est = analyzeCourse(null, race);
    for (const cond of ['is_finalcorner==1', 'is_finalcorner_random==1'])
      expect(conditionZones(cond, est), cond).toEqual(whole);
  });

  it('추정 코스는 직선을 몰라 구간까지만 좁힌다', () => {
    const est = analyzeCourse(null, {
      distance: 2400,
      ground: 1,
      turn: 1,
      trackId: null,
      trackName: null,
    });
    expect(conditionZones('phase_straight_random==1', est)).toEqual([{ start: 400, end: 1600 }]);
    expect(conditionZones('phase_first_half_straight_random==1', est)).toEqual([
      { start: 400, end: 1000 },
    ]);
    expect(conditionZones('phase_latter_half_straight_random==1', est)).toEqual([
      { start: 1000, end: 1600 },
    ]);
  });

  it('ZONE_KEYS의 키는 모두 구간으로 바뀐다', () => {
    const all = JSON.stringify([{ start: 0, end: 2200 }]);
    for (const key of ZONE_KEYS)
      expect(JSON.stringify(conditionZones(`${key}==1`, c)), key).not.toBe(all);
  });

  it('분기는 합집합, 위치와 무관한 조건은 구간을 줄이지 않는다', () => {
    expect(conditionZones('phase==0@phase==3', c)).toEqual([
      { start: 0, end: 367 },
      { start: 1833, end: 2200 },
    ]);
    expect(conditionZones('order_rate<=50', c)).toEqual([{ start: 0, end: 2200 }]);
  });

  it('오르막 없는 코스에서 오르막 스킬은 발동 구간이 없다', () => {
    expect(conditionZones('phase>=2&slope==1', c)).toEqual([{ start: 2000, end: 2125 }]);
    expect(conditionZones('phase>=2&slope==1', noSlope)).toEqual([]);
  });

  it('mergeSpans', () => {
    expect(
      mergeSpans([
        { start: 5, end: 8 },
        { start: 0, end: 3 },
        { start: 2, end: 6 },
      ]),
    ).toEqual([{ start: 0, end: 8 }]);
  });
});

describe('평가기', () => {
  const c = analyzeCourse(course, {
    distance: 2200,
    ground: 1,
    turn: 1,
    trackId: null,
    trackName: null,
  });
  const ctx = (
    d: Pick<SkillDetail, 'groups'>,
    pace: ValuationContext['pace'] = 2,
  ): ValuationContext => ({
    course: c,
    pace,
    recovery: estimateRecovery(2200, pace),
    judgement: { verdict: 'ok', reason: 'static-match', matches: 0, unknownKeys: [] },
    zones: [{ start: 0, end: 2200 }],
    effects: analyzeEffects(d, 2200),
  });
  const margins: MarginsFile = {
    schemaVersion: 1,
    meta: { sources: [] },
    courseKey: '10906',
    scope: '',
    assumptions: {},
    coverage: [],
    items: [
      { skillId: '1', style: '1', lengths: 1.2, basePointCost: null, lowerSkills: [] },
      { skillId: '1', style: '2', lengths: 0.8, basePointCost: null, lowerSkills: [] },
    ],
  };

  it('수집 데이터: 같은 코스·각질 행만, 대도주는 도주 행', () => {
    const v = createMarginsValuator(margins);
    const [s, d] = SKILLS.late!;
    const input = { ...s, detail: d };
    expect(v.value(input, ctx(d))).toEqual({ value: 0.8, confidence: 'measured' });
    expect(v.value(input, ctx(d, 'escape'))?.value).toBe(1.2);
    expect(v.value(input, ctx(d, 3))).toBeNull();
    expect(v.value(input, { ...ctx(d), course: { ...c, courseKey: '1' } })).toBeNull();
  });

  it('휴리스틱: 효과량·지속에 비례, 구간이 없으면 0', () => {
    const h = createHeuristicValuator();
    const [s, d] = SKILLS.late!;
    const big = h.value({ ...s, detail: d }, ctx(d))!.value;
    const [s2, d2] = SKILLS.small!;
    const small = h.value({ ...s2, detail: d2 }, ctx(d2))!.value;
    expect(big).toBeGreaterThan(small * 5);
    // 0.35 m/s × 3초 × 2.2 × 중거리 speed 계수(거리별 0.4435, 처음 0.45) ≈ 1.02~1.04마신
    expect(big).toBeCloseTo(0.35 * 3 * 2.2 * heuristicCoefficients('middle').speed, 2);
    expect(h.value({ ...s, detail: d }, { ...ctx(d), zones: [] })!.value).toBe(0);
    expect(h.value({ ...s, detail: null }, ctx(d))).toBeNull();
  });

  it.each(['by-distance', 'legacy'] as const)('휴리스틱 계수 스위치 %s', (profile) => {
    const h = createHeuristicValuator({ profile });
    const [s, d] = SKILLS.late!;
    const at = (distanceType: 'short' | 'mile' | 'middle' | 'long') =>
      h.value({ ...s, detail: d }, { ...ctx(d), course: { ...c, distanceType } })!.value;
    for (const dt of ['short', 'mile', 'middle', 'long'] as const)
      expect(at(dt), dt).toBeCloseTo(0.35 * 3 * 2.2 * heuristicCoefficients(dt, profile).speed, 2);
    if (profile === 'legacy') {
      // 처음 단일 계수: 거리와 무관하게 같은 값
      expect(at('short')).toBe(at('long'));
      expect(heuristicCoefficients('mile', profile)).toBe(HEURISTIC_LEGACY);
    } else {
      expect(at('mile')).toBeLessThan(at('middle'));
      // 단·마일은 가속 계수가 중·장거리보다 크다(실측 37코스 적합)
      expect(HEURISTIC_BY_DISTANCE.short.accel).toBeGreaterThan(HEURISTIC_BY_DISTANCE.long.accel);
    }
  });

  it('처음 계수는 T06 단일 계수 그대로이고 분야 판정 계수(HEURISTIC)와 같다', () => {
    expect(HEURISTIC_LEGACY).toEqual({
      speed: 0.45,
      current: 0.5,
      accel: 0.55,
      stat: 0.0075,
      minorStat: 0.0015,
    });
    for (const k of Object.keys(HEURISTIC_LEGACY) as (keyof typeof HEURISTIC_LEGACY)[])
      expect(HEURISTIC[k]).toBe(HEURISTIC_LEGACY[k]);
  });

  it('회복에 다른 효과가 붙은 스킬: 회복이 주된 효과면 회복(D361)', () => {
    const cat = (baseTime: number, ...effects: [number, number][]) => {
      const groups = [
        {
          baseTime,
          cooldown: null,
          precondition: '',
          condition: 'phase==1',
          effects: effects.map(([type, value]) => ({ type, value, target: null })),
        },
      ];
      const all = [1000, 2000, 3600].map((d) => skillCategory(analyzeEffects({ groups }, d)));
      // 코스 거리가 달라도 분야는 같다
      expect(new Set(all).size).toBe(1);
      return all[0];
    };
    // 강철 같은 의지: 회복 + 레인 이동
    expect(cat(20000, [9, 550], [28, 350])).toBe('recovery');
    // 지구력을 회복하고 속도가 상승 / 다소 상승
    expect(cat(18000, [9, 550], [27, 3500])).toBe('recovery');
    expect(cat(50000, [9, 550], [27, 2500])).toBe('recovery');
    expect(cat(30000, [9, 150], [31, 1000])).toBe('recovery');
    // 약간 회복하고 상승, 다소 회복하고 많이 상승: 속도가 더 세다
    expect(cat(30000, [9, 150], [27, 3500])).toBe('speed');
    expect(cat(40000, [9, 350], [27, 4500])).toBe('speed');
    // 속도가 상승하며 지구력을 회복: 속도가 먼저다
    expect(cat(40000, [27, 2500], [9, 350])).toBe('speed');
    expect(cat(30000, [31, 4000], [9, 550])).toBe('acceleration');
  });

  it('회복하면서 다른 주자를 느리게 하면 회복, 다른 주자가 먼저면 디버프(D361)', () => {
    const cat = (...effects: { type: number; value: number; target: number | null }[]) =>
      skillCategory(
        analyzeEffects(
          {
            groups: [
              { baseTime: 30000, cooldown: null, precondition: '', condition: 'phase==0', effects },
            ],
          },
          1600,
        ),
        'debuff',
      );
    const heal = { type: 9, value: 550, target: null };
    const slow = { type: 21, value: -2000, target: 9 };
    expect(cat(heal, slow)).toBe('recovery'); // 혜안
    expect(cat(slow)).toBe('debuff');
    expect(cat({ type: 9, value: -100, target: 9 }, { ...heal, value: 350 })).toBe('debuff');
  });

  it('모든 기초 능력(32)과 느려지는 효과(21)도 센다', () => {
    const one = (type: number, value: number, baseTime = -1) =>
      analyzeEffects(
        {
          groups: [
            {
              baseTime,
              cooldown: null,
              precondition: '',
              condition: 'always==1',
              effects: [
                { type, value, target: null },
                { type: 9, value: 750, target: null },
              ],
            },
          ],
        },
        2000,
      );
    // 다섯 능력이 20씩: 스피드·파워 40, 스태미나·근성·지능 60
    expect(one(32, 200000)).toMatchObject({ stat: 40, minorStat: 60 });
    // 회복하면서 느려지는 스킬(마이페이스): 초당 -0.15m, 1.2초 × 2
    expect(one(21, -1500, 12000).current).toBeCloseTo(-0.36);
  });

  it('조건 적합도: 확률·순위 조건', () => {
    expect(conditionFitness([{ condition: 'random_lot==20' }], 2)).toBeCloseTo(0.2);
    expect(conditionFitness([{ condition: 'order_rate<=50' }], 1)).toBe(1);
    expect(conditionFitness([{ condition: 'order_rate<=50' }], 4)).toBeLessThan(0.2);
    expect(conditionFitness([{ condition: 'order_rate<=50@order_rate>50' }], 4)).toBe(1);
  });

  it('조건 적합도: 같음·다름 순위 조건', () => {
    expect(conditionFitness([{ condition: 'order!=1' }], 'escape')).toBeCloseTo(0.3);
    expect(conditionFitness([{ condition: 'order!=1' }], 4)).toBe(1);
    expect(conditionFitness([{ condition: 'order==1' }], 1)).toBe(1);
  });

  it('회복 가치: 필요량까지 크고, 온존 구간 전 > 안 > 뒤', () => {
    const none = { conservePct: 0, spurtPct: 0 };
    const need = { conservePct: 10, spurtPct: 4 };
    expect(recoveryValue(5.5, none, 'before')).toBeLessThan(0.2);
    expect(recoveryValue(5.5, need, 'before')).toBeGreaterThan(1);
    expect(recoveryValue(5.5, need, 'inside')).toBeCloseTo(
      recoveryValue(5.5, need, 'before') * 0.6,
    );
    // 구간 뒤 회복은 온존을 못 막고 스퍼트 부족분(4%)만 필요분으로 본다
    expect(recoveryValue(5.5, need, 'after')).toBeCloseTo((4 * 0.25 + 1.5 * 0.02) * 0.5);
    expect(recoveryValue(5.5, need, 'after')).toBeLessThan(recoveryValue(5.5, need, 'inside'));
  });

  it('chainValuators: 수집값 우선, 없으면 추정', () => {
    const chain = chainValuators(createMarginsValuator(margins), createHeuristicValuator());
    const [s, d] = SKILLS.late!;
    const [s2, d2] = SKILLS.small!;
    expect(chain.valueWithSource({ ...s, detail: d }, ctx(d))?.source).toBe('margins');
    expect(chain.valueWithSource({ ...s2, detail: d2 }, ctx(d2))?.source).toBe('heuristic');
    expect(chain.id).toBe('margins+heuristic');
  });
});

describe('buildGoalProfile', () => {
  it('판정·구간·가치로 등급을 매긴다', () => {
    const p = buildGoalProfile(goal(), data())!;
    expect(p.schemaVersion).toBe(1);
    expect(p.race.name).toBe('테스트 챔미');
    const g = (id: string) => valuationOf(p, id)!;
    expect(g('5').grade).toBe('none');
    expect(g('5').reasons).toContainEqual({ code: 'banned' });
    expect(g('6').reasons).toContainEqual({ code: 'mismatch' });
    expect(g('1').grade).toBe('core');
    expect(g('2').lateAccel).toBe(true);
    expect(g('3').category).toBe('recovery');
    expect(g('3').recoveryPct).toBe(5.5);
    // 대회 추천은 적합하면 최소 핵심
    expect(g('7').grade).toBe('core');
    expect(g('7').reasons).toContainEqual({ code: 'guide' });
    // 확률 20%는 같은 효과의 무조건 스킬보다 낮다
    expect(g('9').value).toBeLessThan(g('1').value);
    // 적합한 스킬이 앞, 순위는 1부터
    expect(p.skills[0]!.rank).toBe(1);
    expect(p.skills.findIndex((s) => !s.suitable)).toBeGreaterThan(
      p.skills.findLastIndex((s) => s.suitable),
    );
  });

  it('본체 고유는 값이 커도 순위·등급에서 빠지고, 직접 필수로 지정하면 필수', () => {
    const p = buildGoalProfile(goal(), data())!;
    const u = valuationOf(p, '10')!;
    expect(u.obtainable).toBe(false);
    expect(u.value).toBeGreaterThan(valuationOf(p, '1')!.value);
    expect(u).toMatchObject({ grade: 'none', rank: null });
    expect(u.reasons).toContainEqual({ code: 'unique' });
    const r = buildGoalProfile(
      goal({ adjustments: { required: ['10'], excluded: [], weights: {} } }),
      data(),
    )!;
    expect(valuationOf(r, '10')).toMatchObject({ grade: 'required', rank: 1 });
  });

  it('불가능한 조건 묶음은 구간·효과 계산에서 뺀다(각질이 다른 묶음)', () => {
    const multi = skill('12', '각질별', 'running_style==1&phase==0@running_style==4&phase==2');
    const d: Pick<SkillDetail, 'groups'> = {
      groups: [
        {
          baseTime: 50000,
          cooldown: null,
          precondition: '',
          condition: 'running_style==1&phase==0',
          effects: [{ type: 27, value: 5500, target: 1 }],
        },
        {
          baseTime: 30000,
          cooldown: null,
          precondition: '',
          condition: 'running_style==4&phase==2',
          effects: [{ type: 27, value: 1500, target: 1 }],
        },
      ],
    };
    const base = data();
    const p = buildGoalProfile(goal({ pace: '4' }), {
      ...base,
      skills: [...base.skills, multi],
      details: new Map([...base.details, ['12', d]]),
    })!;
    const v = valuationOf(p, '12')!;
    expect(v.zones).toEqual([{ start: 1467, end: 1833 }]);
    expect(v.value).toBeCloseTo(0.15 * 3 * 2.2 * heuristicCoefficients('middle').speed, 3);
    expect(
      liveCondition('distance_type==2&phase==1@distance_type==3&phase==2', { distance_type: 3 }),
    ).toBe('distance_type==3&phase==2');
    expect(liveCondition('distance_type==2', { distance_type: 3 })).toBeNull();
  });

  it('목표 주자의 고유 스킬은 얻을 수 있는 스킬로 본다', () => {
    const p = buildGoalProfile(goal({ runnerCardId: '100101' }), data({ runnerSkillIds: ['10'] }))!;
    const u = valuationOf(p, '10')!;
    expect(u).toMatchObject({ obtainable: true });
    expect(u.rank).not.toBeNull();
    expect(u.grade).not.toBe('none');
    expect(u.reasons).toContainEqual({ code: 'runner' });
    expect(u.reasons).not.toContainEqual({ code: 'unique' });
  });

  it('시나리오 전용(비용 없음·인자 불가)도 얻을 수 없는 스킬로 본다', () => {
    const scen = skill('11', '시나리오 스킬', '', { cost: null, factorEligible: false });
    const p = buildGoalProfile(goal(), data({ skills: [...data().skills, scen] }))!;
    expect(valuationOf(p, '11')).toMatchObject({ obtainable: false, grade: 'none', rank: null });
    expect(valuationOf(p, '11')!.reasons).toContainEqual({ code: 'scenario' });
    expect(valuationOf(p, '1')!.obtainable).toBe(true);
  });

  it('오르막 없는 코스면 오르막 스킬은 불필요(발동 구간 없음)', () => {
    const p = buildGoalProfile(
      goal({ target: { kind: 'race', courseKey: '99999', season: 0, weather: 0, condition: 0 } }),
      data({ course: flat }),
    )!;
    expect(valuationOf(p, '4')!.grade).toBe('none');
    expect(valuationOf(p, '4')!.reasons).toContainEqual({ code: 'no-zone' });
    expect(p.race.name).toBe('한신 2200m');
  });

  it('사용자 조정: 필수·제외·가중치', () => {
    const p = buildGoalProfile(
      goal({ adjustments: { required: ['8'], excluded: ['1'], weights: { '2': 3 } } }),
      data(),
    )!;
    expect(valuationOf(p, '8')!.grade).toBe('required');
    expect(p.skills[0]!.skillId).toBe('8'); // 필수가 맨 앞
    expect(valuationOf(p, '1')!.grade).toBe('none');
    expect(valuationOf(p, '1')!.rank).toBeNull();
    expect(valuationOf(p, '2')!.score).toBeCloseTo(valuationOf(p, '2')!.value * 3);
    expect(valuationOf(p, '2')!.reasons).toContainEqual({ code: 'weight', weight: 3 });
  });

  it('직접 입력은 금지 정책을 물려받지 않고, 없는 대회는 null', () => {
    const p = buildGoalProfile(
      goal({
        target: {
          kind: 'custom',
          ground: 2,
          distance: 1600,
          trackId: 0,
          turn: 0,
          season: 0,
          weather: 0,
          condition: 0,
          banned: [],
        },
      }),
      data({ course: null }),
    )!;
    expect(p.course.estimated).toBe(true);
    expect(p.race.banPolicy).toBeNull();
    expect(valuationOf(p, '6')!.suitable).toBe(true); // 더트 스킬
    expect(valuationOf(p, '5')!.judgement.verdict).not.toBe('banned');
    expect(
      buildGoalProfile(goal({ target: { kind: 'competition', competitionId: 'nope' } }), data()),
    ).toBeNull();
  });

  it('평가기 고정: heuristic이면 수집 데이터가 있어도 추정만', () => {
    const margins: MarginsFile = {
      schemaVersion: 1,
      meta: { sources: [] },
      courseKey: '10906',
      scope: '',
      assumptions: {},
      coverage: [],
      items: [{ skillId: '8', style: '2', lengths: 9, basePointCost: null, lowerSkills: [] }],
    };
    expect(valuationOf(buildGoalProfile(goal(), data({ margins }))!, '8')!.source).toBe('margins');
    const h = buildGoalProfile(goal({ valuator: 'heuristic' }), data({ margins }))!;
    expect(valuationOf(h, '8')!.source).toBe('heuristic');
    expect(h.valuator.measured).toBe(false);
  });
});

describe('목표 공략(T08 GuideFile v3) 반영', () => {
  const guide = (
    ids: string[],
    o: Partial<Parameters<typeof buildGoalProfile>[1]['guide']> = {},
  ) => ({
    guideKey: 'cm-test/campaign',
    itemId: 'cm-test/campaign:group-a',
    prioritizedSkillIds: ids,
    prioritySource: 'guide' as const,
    accelMin: null,
    ...o,
  });

  it('공략 우선순위가 순위·핵심을 정하고, 나머지는 계산 가치 순으로 뒤에 붙는다', () => {
    const p = buildGoalProfile(goal(), data({ guide: guide(['8', '7']) }))!;
    expect(p.skills.slice(0, 2).map((s) => s.skillId)).toEqual(['8', '7']);
    expect(valuationOf(p, '8')).toMatchObject({ grade: 'core', rank: 1, guideRank: 1 });
    expect(valuationOf(p, '8')!.reasons).toContainEqual({
      code: 'guide-priority',
      rank: 1,
      of: 2,
      source: 'guide',
    });
    // 값이 큰 스킬도 공략에 없으면 핵심이 아니고 공략 스킬 뒤
    const big = valuationOf(p, '1')!;
    expect(big.grade).toBe('nice');
    expect(big.rank).toBe(3);
    // 대회 추천(recommendedByStyle) 부스트는 공략이 있으면 쓰지 않는다
    expect(valuationOf(p, '7')!.reasons).not.toContainEqual({ code: 'guide' });
    expect(p.guide).toMatchObject({ skillCount: 2, prioritySource: 'guide', accelMin: null });
  });

  it('공략이 고른 스킬은 정적 판정이 맞지 않아도 핵심(공략 작성자의 판단), 금지·제외는 빠진다', () => {
    const p = buildGoalProfile(
      goal({ adjustments: { required: [], excluded: ['8'], weights: {} } }),
      data({ guide: guide(['6', '5', '8']) }),
    )!;
    expect(valuationOf(p, '6')).toMatchObject({ grade: 'core', rank: 1 }); // 더트(불일치)
    expect(valuationOf(p, '5')).toMatchObject({ grade: 'none', rank: null }); // 대회 금지
    expect(valuationOf(p, '8')).toMatchObject({ grade: 'none', rank: null }); // 직접 제외
  });

  it('직접 필수는 공략보다 앞', () => {
    const p = buildGoalProfile(
      goal({ adjustments: { required: ['3'], excluded: [], weights: {} } }),
      data({ guide: guide(['8']) }),
    )!;
    expect(p.skills.slice(0, 2).map((s) => [s.skillId, s.grade])).toEqual([
      ['3', 'required'],
      ['8', 'core'],
    ]);
  });

  it('accelMin은 종반 가속 프리셋, 사용자 규칙이 있으면 사용자 값', () => {
    const p = buildGoalProfile(goal(), data({ guide: guide(['8'], { accelMin: 3 }) }))!;
    expect(p.balance.find((r) => r.kind === 'acceleration')).toMatchObject({ minCount: 3 });
    const user = buildGoalProfile(
      goal({ balance: [{ kind: 'acceleration', id: 'acceleration', enabled: true, minCount: 1 }] }),
      data({ guide: guide(['8'], { accelMin: 3 }) }),
    )!;
    expect(user.balance).toEqual([
      { kind: 'acceleration', id: 'acceleration', enabled: true, minCount: 1 },
    ]);
  });

  it('기준 스탯: 공략 목표 스태미나 → 온존 컷 → 프리셋', () => {
    expect(
      guideReferenceStats({ stats: { stamina: 1100, guts: 600 }, staminaCut: 900 }, 2400),
    ).toEqual({ stamina: 1100, guts: 600 });
    expect(
      guideReferenceStats({ stats: { stamina: null, guts: null }, staminaCut: 900 }, 2400),
    ).toEqual({ stamina: 900, guts: 450 });
    expect(guideReferenceStats({ stats: null, staminaCut: null }, 2400)).toBeNull();
    const base = buildGoalProfile(goal(), data())!;
    const cut = buildGoalProfile(goal(), data({ guide: guide([], { staminaCut: 1200 }) }))!;
    expect(cut.recovery.referenceStamina).toBe(1200);
    expect(cut.recovery.requiredPct).toBeLessThan(base.recovery.requiredPct);
    expect(cut.guide?.referenceStamina).toBe(1200);
    // 목표 스탯이 온존 컷보다 낮으면 그 차이만큼 회복이 필요하다
    const gap = buildGoalProfile(
      goal(),
      data({ guide: guide([], { stats: { stamina: 1500, guts: 600 }, staminaCut: 1700 }) }),
    )!;
    expect(gap.recovery.referenceStamina).toBe(1500);
    // 컷과의 차이(1200 초과분은 1/2: 1350 대 1450)와 모델 추정 중 큰 쪽
    expect(staminaCutGapPct(1500, 1700, 2200, 2)).toBeGreaterThan(2);
    expect(gap.recovery.requiredPct).toBeGreaterThanOrEqual(staminaCutGapPct(1500, 1700, 2200, 2));
    expect(staminaCutGapPct(1800, 1700, 2200, 2)).toBe(0);
    // 우선순위가 비면 공략 순위가 없다(회복 기준만 바뀌어 회복 스킬 가치만 달라진다)
    expect(cut.skills.every((s) => s.guideRank == null)).toBe(true);
    expect(valuationOf(cut, '1')!.grade).toBe(valuationOf(base, '1')!.grade);
  });
});

describe('균형 규칙', () => {
  const profileFor = (distance: number) => {
    const c: Competition = { ...competition, distance, courseKey: '0', banned: [] };
    return buildGoalProfile(goal(), data({ competitions: [c], course: null }))!;
  };

  it('프리셋: 장거리는 회복 규칙이 켜지고 기준이 단거리보다 크다', () => {
    const long = profileFor(3200).balance.find((r) => r.kind === 'recovery')!;
    const short = profileFor(1200).balance.find((r) => r.kind === 'recovery')!;
    expect(long.enabled).toBe(true);
    expect(long.kind === 'recovery' && long.minPct).toBeGreaterThan(8);
    expect(
      long.kind === 'recovery' && short.kind === 'recovery' && long.minPct > short.minPct,
    ).toBe(true);
    const acc = (d: number) => {
      const r = profileFor(d).balance.find((x) => x.kind === 'acceleration');
      return r?.kind === 'acceleration' ? r.minCount : -1;
    };
    expect(acc(1600)).toBe(2);
    expect(acc(2400)).toBe(1);
  });

  const withEarly = (distance: number) => {
    const early = skill('14', '초반 회복', 'phase==0');
    const late = skill('13', '종반 회복', 'phase>=2');
    const base = data();
    const c: Competition = { ...competition, distance, courseKey: '0', banned: [] };
    return buildGoalProfile(goal(), {
      ...base,
      competitions: [c],
      course: null,
      skills: [...base.skills, early, late],
      details: new Map([
        ...base.details,
        ['14', detail('phase==0', [{ type: 9, value: 550 }], 0)],
        ['13', detail('phase>=2', [{ type: 9, value: 550 }], 0)],
      ]),
    })!;
  };

  it('장거리 회복 요구: 온존 판정 전 회복 1개로는 부족', () => {
    const p = withEarly(3200);
    const one = evaluateBalance({ skillIds: ['14'] }, p);
    const rec = one.rules.find((r) => r.kind === 'recovery')!;
    expect(rec.status).toBe('fail');
    expect(rec.actual).toBe(5.5);
    expect(one.ok).toBe(false);
    const rules = p.balance.map((r) => (r.kind === 'recovery' ? { ...r, minPct: 5 } : r));
    expect(
      evaluateBalance({ skillIds: ['14', '14'] }, p, rules).rules.find(
        (r) => r.kind === 'recovery',
      )!.status,
    ).toBe('pass'); // 같은 id는 한 번
  });

  it('온존 판정 뒤에 발동하는 회복은 회복 규칙에 넣지 않는다(전·안은 넣는다)', () => {
    const p = withEarly(3200);
    expect(valuationOf(p, '14')!.recoveryTiming).toBe('before');
    expect(valuationOf(p, '13')!.recoveryTiming).toBe('after');
    expect(valuationOf(p, '3')!.recoveryTiming).toBe('inside'); // 코너 회복(코스 추정이라 전 구간)
    expect(valuationOf(p, '13')!.value).toBeLessThan(valuationOf(p, '14')!.value);
    const r = evaluateBalance({ skillIds: ['3', '13', '14'] }, p).rules.find(
      (x) => x.kind === 'recovery',
    )!;
    expect(r.actual).toBe(11);
    expect(r.skills).toEqual(['3', '14']);
  });

  it('목표의 온존 모드: 극한이면 필요 회복이 줄어든다', () => {
    const c: Competition = { ...competition, distance: 3200, courseKey: '0', banned: [] };
    const base = { ...data(), competitions: [c], course: null };
    const normal = buildGoalProfile(goal(), base)!.recovery;
    const extreme = buildGoalProfile(goal({ conserveMode: 'extreme' }), base)!.recovery;
    expect(normal.conserveMode).toBe('normal');
    expect(extreme.conserveMode).toBe('extreme');
    expect(extreme.requiredPct).toBeLessThan(normal.requiredPct);
  });

  it('공략 기준 스탯이 있으면 그것으로 필요 회복을 계산한다', () => {
    const c: Competition = { ...competition, distance: 3200, courseKey: '0', banned: [] };
    const base = { ...data(), competitions: [c], course: null };
    const preset = buildGoalProfile(goal(), base)!.recovery;
    const high = buildGoalProfile(goal(), {
      ...base,
      referenceStats: { stamina: 1300, guts: 600 },
    })!.recovery;
    expect(high.referenceStamina).toBe(1300);
    expect(high.requiredPct).toBeLessThan(preset.requiredPct);
  });

  it('종반 가속 개수', () => {
    const p = buildGoalProfile(goal(), data())!;
    const none = evaluateBalance({ skillIds: ['1'] }, p).rules.find(
      (r) => r.kind === 'acceleration',
    )!;
    const one = evaluateBalance({ skillIds: ['1', '2'] }, p).rules.find(
      (r) => r.kind === 'acceleration',
    )!;
    expect(none.status).toBe('fail');
    expect(one.status).toBe('pass');
    expect(one.skills).toEqual(['2']);
  });

  it('체감: softCap을 넘는 같은 분야 스킬은 가치가 줄어든다', () => {
    const p = buildGoalProfile(goal(), data())!;
    const ids = ['1', '7', '8', '9'];
    const rules = p.balance.map((r) =>
      r.kind === 'diminishing' && r.category === 'speed' ? { ...r, softCap: 2, decay: 0.5 } : r,
    );
    const r = evaluateBalance({ skillIds: ids }, p, rules);
    expect(r.value).toBeLessThan(r.rawValue);
    const off = evaluateBalance(
      { skillIds: ids },
      p,
      rules.map((x) => ({ ...x, enabled: false })),
    );
    expect(off.value).toBeCloseTo(off.rawValue, 4);
    expect(off.rules.every((x) => x.status === 'skip')).toBe(true);
  });

  it('적성: 인자 별로 A까지 올릴 수 있는지(DOM-02)', () => {
    expect(boostFromStars(0)).toBe(0);
    expect(boostFromStars(4)).toBe(2);
    expect(boostFromStars(10)).toBe(4);
    expect(aptitudeWithFactors(5, 4)).toBe(7); // C + 2 = A
    expect(aptitudeWithFactors(3, 10)).toBe(7); // E + 4 = A(상한)
    expect(aptitudeWithFactors(8, 0)).toBe(8); // S 유지
    const p = buildGoalProfile(goal(), data())!;
    const r = evaluateBalance(
      { aptitudes: { distance: 5, ground: 7 }, factorStars: { distance: 3 } },
      p,
    );
    const dist = r.rules.find((x) => x.ruleId === 'aptitude-distance')!;
    expect(dist).toMatchObject({ status: 'fail', actual: 6 });
    expect(r.rules.find((x) => x.ruleId === 'aptitude-ground')!.status).toBe('pass');
    expect(r.rules.find((x) => x.ruleId === 'aptitude-style')!.status).toBe('skip');
    // 스킬을 안 주면 스킬 규칙은 판단하지 않는다
    expect(r.rules.find((x) => x.kind === 'recovery')!.status).toBe('skip');
  });

  it('defaultBalanceRules: 회복 기준은 0.5% 단위로 올린다', () => {
    const rules = defaultBalanceRules({ distanceType: 'long' }, 2, { requiredPct: 7.2 });
    expect(rules.find((r) => r.kind === 'recovery')).toMatchObject({ enabled: true, minPct: 7.5 });
  });
});
