/** B19: 상·하위·진화 정규화와 예산 부족 시 완화 계획. 값은 모두 합성이고 비용만 게임 자료의 기본 비용을 따른다 */
import { describe, expect, it } from 'vitest';
import type { BalanceRule, SkillGrade, SkillValuation } from '@uma/schema/goal';
import {
  autoCost,
  effectiveSkillIds,
  optimizeBudget,
  planBudget,
  prepareCandidates,
  topTiers,
  type BudgetRow,
  type BudgetSkills,
  type PlanOptions,
} from './index.ts';

interface Skill {
  id: string;
  name: string;
  cost: number | null;
  inherited?: boolean;
  lower?: string[];
  harm?: string;
  evolvesFrom?: { skillId: string };
}

const SKILLS: Skill[] = [
  { id: 'impulse', name: '충동', cost: 320 },
  { id: 'fight', name: '투쟁 본능', cost: 180, lower: ['warlike'] },
  { id: 'warlike', name: '호전적', cost: 180 },
  { id: 'passion', name: '해방한 정념', cost: 200, lower: ['earnest'] },
  { id: 'earnest', name: '간절한 마음', cost: 200 },
  { id: 'evo-a', name: '정념의 진화 갈래 A', cost: null, evolvesFrom: { skillId: 'passion' } },
  { id: 'evo-b', name: '정념의 진화 갈래 B', cost: null, evolvesFrom: { skillId: 'passion' } },
  { id: 'x', name: '따로 사는 스킬', cost: 100 },
  { id: 'y', name: '따로 사는 스킬 둘', cost: 100 },
  { id: 'heal', name: '회복', cost: 100 },
  { id: 'dash', name: '기본 120', cost: 120 },
  { id: 'new', name: '비용을 모르는 계승', cost: null, inherited: true },
  { id: 'own', name: '비용을 모르는 고유', cost: null },
];
const find = (id: string) => SKILLS.find((s) => s.id === id);
const lower = (id: string) => find(id)?.lower ?? [];
const skills: BudgetSkills = {
  byId: find,
  lower,
  family: (id) =>
    SKILLS.filter((s) => s.id === id || lower(s.id).includes(id) || lower(id).includes(s.id)).map(
      (s) => s.id,
    ),
};

const val = (skillId: string, score: number, o: Partial<SkillValuation> = {}): SkillValuation => ({
  skillId,
  judgement: { verdict: 'ok', reason: 'static', matches: 1, unknownKeys: [] },
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  value: score,
  source: 'margins',
  confidence: 'measured',
  weight: 1,
  score,
  grade: 'nice' as SkillGrade,
  obtainable: true,
  rank: 1,
  zones: [],
  reasons: [],
  ...o,
});
const rules = (minPct: number, minCount: number): BalanceRule[] => [
  { kind: 'recovery', id: 'recovery', enabled: minPct > 0, minPct },
  { kind: 'acceleration', id: 'acceleration', enabled: minCount > 0, minCount },
];
const profileOf = (list: SkillValuation[], balance = rules(0, 0)) => ({
  skills: list,
  index: Object.fromEntries(list.map((s, i) => [s.skillId, i])),
  balance,
});
const PROFILE = profileOf([
  val('impulse', 1),
  val('fight', 1.2),
  val('warlike', 0.6),
  val('passion', 1.1),
  val('earnest', 0.5),
  val('evo-a', 1.5),
  val('evo-b', 1.4),
  val('x', 0.9),
  val('y', 0.8),
]);

const row = (skillId: string, o: Partial<BudgetRow> = {}): BudgetRow => ({
  key: skillId,
  skillId,
  name: skillId,
  hintLv: 0,
  cost: null,
  screenCost: null,
  reviewed: true,
  owned: false,
  required: false,
  ...o,
});
const must = (skillId: string, o: Partial<BudgetRow> = {}) =>
  row(skillId, { required: true, requiredByUser: true, ...o });
const plan = (rows: BudgetRow[], points: number | null, o: Partial<PlanOptions> = {}) =>
  planBudget(rows, points, { skills, profile: PROFILE, ...o });
const picked = (p: { result: ReturnType<typeof plan>['result'] }) =>
  p.result.ok ? p.result.items.map((c) => c.id).sort() : p.result.error;

describe('필수 세 스킬(APK 487에서 본 비용)', () => {
  /** 충동 Lv3 224 + 투쟁 본능 Lv3 252(호전적 126 포함) + 해방한 정념 Lv3 280(간절한 마음 140 포함) */
  const three = [
    must('impulse', { hintLv: 3 }),
    must('fight', { hintLv: 3 }),
    row('warlike', { hintLv: 3 }),
    must('passion', { hintLv: 3 }),
    row('earnest', { hintLv: 3 }),
  ];

  it('756 Pt면 딱 맞게 사고 0 Pt가 남는다', () => {
    const p = plan(three, 756);
    expect(picked(p)).toEqual(['fight', 'impulse', 'passion']);
    expect(p.result).toMatchObject({ ok: true, cost: 756, remaining: 0 });
  });

  it('755 Pt면 1 Pt 모자라고, 살 수 있는 필수를 따로 알린다', () => {
    const p = plan(three, 755);
    expect(p.result).toMatchObject({
      ok: false,
      error: { code: 'required-over', required: 756, points: 755, short: 1 },
    });
    expect(p.relaxed).toMatchObject({ kind: 'partial' });
    // 가치가 큰 둘(252 + 280)을 먼저 확보하고 충동은 다음으로 미룬다
    expect(p.relaxed?.result.items.map((c) => c.id).sort()).toEqual(['fight', 'passion']);
    expect(p.relaxed?.result.remaining).toBe(755 - 532);
    expect(p.relaxed?.dropped.map((c) => c.id)).toEqual(['impulse']);
  });

  it('호전적을 이미 배웠으면 630 Pt', () => {
    const rows = three.map((r) => (r.skillId === 'warlike' ? { ...r, owned: true } : r));
    expect(plan(rows, 630).result).toMatchObject({ ok: true, cost: 630, remaining: 0 });
  });

  it('간절한 마음을 넣지 않아도 화면에서 읽은 280 Pt로 계산한다', () => {
    const rows = three
      .filter((r) => r.skillId !== 'earnest')
      .map((r) => (r.skillId === 'passion' ? { ...r, screenCost: 280 } : r));
    expect(plan(rows, 756).result).toMatchObject({ ok: true, cost: 756, remaining: 0 });
  });

  it('화면 비용이 지금 힌트로 나올 수 없으면 쓰지 않는다', () => {
    const [c] = prepareCandidates([row('passion', { hintLv: 4, screenCost: 280 })], {
      skills,
      profile: PROFILE,
    });
    expect(c).toMatchObject({ cost: 130 + 200, costStatus: 'mismatch' });
  });
});

/** 합성 목록: 낱개 36개와 상·하위 다섯 쌍 */
const LIST_46: readonly (readonly [id: string, cost: number, value: number])[] = [
  ['s0', 200, 2.07],
  ['s1', 104, 1.45],
  ['s2', 140, 1.08],
  ['s3', 126, 1.54],
  ['s4', 140, 1.05],
  ['s5', 160, 0.59],
  ['s6', 162, 1.95],
  ['s7', 130, 1.71],
  ['s8', 240, 3.18],
  ['s9', 120, 1.33],
  ['s10', 130, 0.58],
  ['s11', 240, 1.75],
  ['s12', 128, 1.14],
  ['s13', 216, 2.26],
  ['s14', 99, 0.54],
  ['s15', 112, 0.38],
  ['s16', 112, 0.4],
  ['s17', 112, 0.38],
  ['s18', 180, 1.75],
  ['s19', 140, 1.11],
  ['s20', 170, 0.53],
  ['s21', 126, 1.29],
  ['s22', 180, 1.61],
  ['s23', 192, 1.7],
  ['s24', 144, 1.2],
  ['s25', 84, 0.66],
  ['s26', 170, 0.63],
  ['s27', 192, 2.69],
  ['s28', 180, 0.95],
  ['s29', 180, 2.18],
  ['s30', 180, 2.12],
  ['s31', 99, 0.64],
  ['s32', 170, 1.47],
  ['s33', 120, 1.59],
  ['s34', 240, 2.05],
  ['s35', 146, 0.84],
  ['f0-low', 78, 1.04],
  ['f0-top', 186, 2.03],
  ['f1-low', 71, 0.59],
  ['f1-top', 188, 2.06],
  ['f2-low', 136, 0.53],
  ['f2-top', 272, 3.69],
  ['f3-low', 88, 0.64],
  ['f3-top', 205, 1.62],
  ['f4-low', 102, 1.43],
  ['f4-top', 180, 2.38],
];

describe('후보 46개, 표시 합계 7070 Pt', () => {
  const rows = LIST_46.map(([id, cost, value]) => ({
    id,
    group: id.split('-')[0]!,
    cost,
    value,
    reason: null,
    required: false,
    unvaluedRequired: false,
  }));

  it('6430 Pt에서 6425 Pt를 쓰고 5 Pt가 남는다(따로 짠 계산과 같다)', () => {
    expect(rows).toHaveLength(46);
    expect(rows.reduce((n, r) => n + r.cost, 0)).toBe(7070);
    // 독립 기준: 계열마다 하나만 사는 배낭을 Pt별 최대 가치로 푼다
    let best = new Array<number>(6431).fill(0);
    for (const group of new Set(rows.map((r) => r.group))) {
      const next = [...best];
      for (const r of rows.filter((x) => x.group === group))
        for (let p = r.cost; p <= 6430; p++)
          next[p] = Math.max(next[p]!, best[p - r.cost]! + r.value);
      best = next;
    }
    const used = best.findIndex((v) => v >= best[6430]! - 1e-9);
    expect(used).toBe(6425);
    const got = optimizeBudget(rows, 6430);
    expect(got).toMatchObject({ ok: true, cost: used, remaining: 5 });
    expect(got.ok && got.value).toBeCloseTo(best[6430]!, 6);
  });
});

describe('하위 단계', () => {
  it('확인하지 않은 하위 힌트로 상위 비용을 깎지 않는다', () => {
    const rows = [row('fight', { hintLv: 3 }), row('warlike', { hintLv: 3, reviewed: false })];
    expect(autoCost(rows[0]!, rows, skills)).toBe(126 + 180);
    // 비용을 확실히 모르는 부족은 따로 표시한다
    const p = plan([must('fight', { hintLv: 3 }), rows[1]!], 260);
    expect(p.result).toMatchObject({ error: { code: 'required-over', short: 46, unsure: true } });
    const sure = plan([must('fight', { hintLv: 3 }), row('warlike', { hintLv: 3 })], 200);
    expect(sure.result).toMatchObject({ error: { code: 'required-over', unsure: false } });
  });

  it('상위를 이미 배웠으면 하위를 다시 권하지 않고, 우선 구매여도 오류가 아니다', () => {
    const p = plan([row('fight', { owned: true }), must('warlike'), row('x')], 1000);
    expect(p.candidates.find((c) => c.id === 'warlike')).toMatchObject({
      reason: 'owned-upper',
      required: false,
    });
    expect(picked(p)).toEqual(['x']);
  });

  it('하위와 상위를 함께 우선 구매로 두면 상위 하나로 둘 다 확보한다', () => {
    const rows = [must('fight', { hintLv: 3 }), must('warlike', { hintLv: 3 })];
    expect(plan(rows, 252).result).toMatchObject({ ok: true, cost: 252 });
    const short = plan(rows, 251);
    expect(short.result).toMatchObject({
      error: { code: 'required-over', required: 252, short: 1 },
    });
    // 상위는 못 사도 하위는 확보한다
    expect(short.relaxed?.result.items.map((c) => c.id)).toEqual(['warlike']);
  });

  it('하위만 우선 구매면 남는 Pt로 상위까지 산다', () => {
    const rows = [row('fight', { hintLv: 3 }), must('warlike', { hintLv: 3 })];
    const p = plan(rows, 252);
    expect(picked(p)).toEqual(['fight']);
    expect(p.result.ok && p.result.why).toEqual({ fight: 'required' });
    expect(picked(plan(rows, 251))).toEqual(['warlike']);
  });
});

describe('진화 갈래', () => {
  it('한 스킬의 두 진화는 하나만 사고, 비용은 진화 전 스킬의 비용이다', () => {
    const rows = [
      row('evo-a'),
      row('evo-b'),
      row('passion', { hintLv: 3 }),
      row('earnest', { hintLv: 3 }),
    ];
    const p = plan(rows, 2000);
    expect(picked(p)).toEqual(['evo-a']);
    expect(p.result).toMatchObject({ cost: 280 });
  });

  it('한쪽으로 진화했으면 다른 갈래와 진화 전 스킬을 권하지 않는다', () => {
    const rows = [row('evo-a', { owned: true }), row('evo-b'), row('passion'), row('earnest')];
    const p = plan(rows, 2000);
    expect(p.candidates.map((c) => c.reason)).toEqual([
      'owned-upper',
      'owned-upper',
      'owned-upper',
    ]);
  });

  it('진화는 진화 전 스킬을 대신한다', () => {
    expect(topTiers(['passion', 'earnest', 'evo-a', 'x'], skills)).toEqual(['evo-a', 'x']);
    expect(effectiveSkillIds(['passion', 'x'], [{ id: 'evo-a' }], skills)).toEqual(['x', 'evo-a']);
  });

  it('목표가 요구하는 진화가 있으면 진화 전 스킬을 먼저 확보한다', () => {
    const P = profileOf([val('evo-a', 1, { grade: 'required' }), val('passion', 0.1), val('x', 3)]);
    const p = plan([row('passion'), row('earnest'), row('x')], 400, { profile: P });
    expect(picked(p)).toEqual(['passion']);
  });
});

describe('목표 등급과 우선 구매', () => {
  it('목표 필수는 직접 켜지 않아도 확보하고, 직접 끄면 따르지 않는다', () => {
    const P = profileOf([val('x', 0.1, { grade: 'required' }), val('y', 2)]);
    expect(picked(plan([row('x'), row('y')], 100, { profile: P }))).toEqual(['x']);
    expect(
      picked(plan([row('x', { requiredByUser: true }), row('y')], 100, { profile: P })),
    ).toEqual(['y']);
  });

  it('목표에서 뺀 스킬은 권하지 않는다. 직접 우선 구매로 정했으면 산다', () => {
    const P = profileOf([
      val('x', 3, { grade: 'none', reasons: [{ code: 'excluded' }] }),
      val('y', 1),
    ]);
    const p = plan([row('x', { required: true }), row('y')], 200, {
      profile: P,
      autoRequired: new Set(['x']),
    });
    expect(p.candidates[0]).toMatchObject({ reason: 'excluded', required: false });
    expect(picked(p)).toEqual(['y']);
    expect(picked(plan([must('x'), row('y')], 100, { profile: P }))).toEqual(['x']);
  });

  it('금색·계승 기본 우선 구매로 넘치면 직접 정한 것만 지키는 완화 계획을 함께 낸다', () => {
    const rows = [
      must('x'),
      row('impulse', { required: true }),
      row('fight', { required: true }),
      row('y'),
    ];
    const soft = new Set(['impulse', 'fight']);
    const p = plan(rows, 480, { autoRequired: soft, softRequired: soft });
    expect(p.result).toMatchObject({ error: { code: 'required-over', required: 780, short: 300 } });
    expect(p.relaxed).toMatchObject({ kind: 'soft' });
    // x(필수) 100 + 투쟁 본능 360 = 460
    expect(p.relaxed?.result.items.map((c) => c.id).sort()).toEqual(['fight', 'x']);
    expect(p.relaxed?.dropped.map((c) => c.id)).toEqual(['impulse']);
  });

  it('목표가 없어도 기본 우선 구매를 살 수 있는 만큼 낸다', () => {
    const rows = [row('impulse', { required: true }), row('x', { required: true })];
    const soft = new Set(['impulse', 'x']);
    const p = plan(rows, 330, { profile: null, autoRequired: soft, softRequired: soft });
    expect(p.relaxed?.result.items.map((c) => c.id)).toEqual(['x']);
  });
});

describe('상위로 바꾸면서 잃는 기여', () => {
  it('하위의 종반 가속이 사라지면 가속 충족으로 세지 않는다(추천과 최종 평가가 같다)', () => {
    const P = profileOf(
      [
        val('warlike', 0.6, { lateAccel: true }),
        val('fight', 1.2),
        val('x', 0.1, { lateAccel: true }),
      ],
      rules(0, 1),
    );
    const owned = row('warlike', { owned: true });
    const keep = plan([owned, row('fight')], 180, { profile: P });
    expect(picked(keep)).toEqual([]);
    expect(keep.result).toMatchObject({ balanceMet: true });
    expect(keep.report?.ok).toBe(true);
    // 다른 가속을 살 수 있으면 상위로 바꿔도 된다
    const both = plan([owned, row('fight'), row('x')], 280, { profile: P });
    expect(picked(both)).toEqual(['fight', 'x']);
    expect(both.report?.ok).toBe(true);
    // 필수라서 바꿔야 하면 부족으로 알린다
    const forced = plan([owned, must('fight')], 180, { profile: P });
    expect(forced.result).toMatchObject({ balanceMet: false });
    expect(forced.report?.ok).toBe(false);
  });

  it('회복을 잃는 상위도 같다', () => {
    const P = profileOf(
      [
        val('warlike', 0.2, { recoveryPct: 3.5 }),
        val('fight', 2, { recoveryPct: 5.5, recoveryTiming: 'after' }),
        val('heal', 0.1, { recoveryPct: 3.5 }),
      ],
      rules(3.5, 0),
    );
    const p = plan([row('warlike', { owned: true }), row('fight')], 500, { profile: P });
    expect(picked(p)).toEqual([]);
    const q = plan([row('warlike', { owned: true }), row('fight'), row('heal')], 500, {
      profile: P,
    });
    expect(picked(q)).toEqual(['fight', 'heal']);
    expect(q.result).toMatchObject({ balanceMet: true });
    expect(q.report?.ok).toBe(true);
  });

  it('지금보다 나아지지 않는 상위에는 Pt를 쓰지 않는다', () => {
    const P = profileOf([val('warlike', 1), val('fight', 0.8)]);
    const p = plan([row('warlike', { owned: true }), row('fight')], 500, {
      profile: P,
      priority: ['fight'],
    });
    expect(picked(p)).toEqual([]);
    expect(p.skips.fight).toEqual({ code: 'worthless' });
  });
});

describe('계산하지 못한 때', () => {
  it('보유 Pt를 모르면 0 Pt로 치지 않는다', () => {
    const p = plan([must('x'), row('y')], null);
    expect(p.result).toEqual({
      ok: false,
      error: { code: 'points-unknown', required: 100, least: 100 },
    });
    expect(p.report).toBeNull();
    expect(plan([must('x')], 0).result).toMatchObject({
      error: { code: 'required-over', short: 100 },
    });
  });

  it('고르지 않은 까닭: 상위에 포함 · Pt 부족', () => {
    const p = plan([row('fight'), row('warlike'), row('x'), row('impulse')], 480);
    expect(picked(p)).toEqual(['fight', 'x']);
    expect(p.skips).toMatchObject({
      warlike: { code: 'covered', by: 'fight' },
      impulse: { code: 'short', short: 300 },
    });
  });

  it('직접 고른 두 진화 갈래가 부딪히면 예산보다 먼저 알린다', () => {
    const p = plan([must('evo-a'), must('evo-b')], 10);
    expect(p.result).toMatchObject({ error: { code: 'required-same-family' } });
  });

  it('계산 한도를 넘으면 필수만 확보하고 그 사실을 알린다', () => {
    const items = Array.from({ length: 8 }, (_, i) => ({
      id: `s${i}`,
      group: `g${i}`,
      cost: 100 + i,
      value: 1,
      reason: null,
      required: i === 0,
      unvaluedRequired: false,
    }));
    const r = optimizeBudget(items, 500, null, [], { maxSteps: 10 });
    expect(r).toMatchObject({ ok: true, limited: true, cost: 100, remaining: 400 });
    expect(optimizeBudget(items, 500)).not.toHaveProperty('limited');
  });
});

describe('화면 비용을 믿을 때(B19 1차 검수)', () => {
  const one = (o: Partial<BudgetRow> & { skillId: string }, discount = 0) =>
    prepareCandidates([row(o.skillId, o)], {
      skills,
      profile: profileOf([val('dash', 1), val('new', 1), val('own', 1)]),
      discount,
    })[0]!;

  it('할인이 0이면 기본 120 Lv0의 화면 108을 쓰지 않고, 할인 10%면 쓴다', () => {
    const seen = { skillId: 'dash', hintLv: 0, screenCost: 108 };
    expect(one(seen)).toMatchObject({ cost: 120, costStatus: 'mismatch' });
    expect(one(seen, 10)).toMatchObject({ cost: 108, costStatus: 'match' });
  });

  it('기본 비용이 없는 계승 스킬은 확인한 화면 비용으로 계산한다', () => {
    const seen = { skillId: 'new', hintLv: 1, screenCost: 180 };
    expect(one(seen)).toMatchObject({ cost: 180, costLow: 180, reason: null });
    // 확인 전이거나, 비용일 수 없는 숫자거나, 계승이 아니면 쓰지 않는다
    expect(one({ ...seen, reviewed: false }).cost).toBeNull();
    expect(one({ ...seen, screenCost: 7 })).toMatchObject({ cost: null, reason: 'no-cost' });
    expect(one({ ...seen, skillId: 'own' })).toMatchObject({ cost: null, reason: 'no-cost' });
  });
});

describe('공략 우선순위와 가치', () => {
  it('더 나아지지 않는 공략 우선 스킬에는 Pt를 쓰지 않는다', () => {
    const P = profileOf([val('x', 0), val('y', 0.8)]);
    const p = plan([row('x'), row('y')], 100, { profile: P, priority: ['x'] });
    expect(picked(p)).toEqual(['y']);
    expect(p.skips.x).toEqual({ code: 'worthless' });
    expect(picked(plan([row('x')], 100, { profile: P, priority: ['x'] }))).toEqual([]);
    // 가치가 있으면 전처럼 앞세운다
    const Q = profileOf([val('x', 0.1), val('y', 0.8)]);
    expect(picked(plan([row('x'), row('y')], 100, { profile: Q, priority: ['x'] }))).toEqual(['x']);
  });
});

describe('하위 힌트를 몰라 확실하지 않은 부족(B19 2차 검수)', () => {
  /** 해방한 정념 Lv3: 140 + 간절한 마음(힌트 모름) 120~200 = 260~340 */
  const passion = (o: Partial<BudgetRow> = {}) => must('passion', { hintLv: 3, ...o });
  const ids = (list: { id: string }[] | undefined) => list?.map((c) => c.id);

  it('살 수 있을지 모르는 우선 구매를 못 산다고 하지 않는다', () => {
    const p = plan([passion()], 300);
    expect(p.result).toMatchObject({ error: { code: 'required-over', short: 40, unsure: true } });
    expect(ids(p.relaxed?.dropped)).toEqual([]);
    expect(ids(p.relaxed?.maybe)).toEqual(['passion']);
    expect(p.skips.passion).toEqual({ code: 'short', short: 40, least: -40, unsure: true });
  });

  it('가장 싸게 잡아도 모자라면 못 사는 것이다', () => {
    const p = plan([passion()], 259);
    expect(p.result).toMatchObject({ error: { unsure: false } });
    expect(ids(p.relaxed?.dropped)).toEqual(['passion']);
    expect(ids(p.relaxed?.maybe)).toEqual([]);
    // 비용이 260~340이라 1~81 모자란다(3차 검수)
    expect(p.result).toMatchObject({ error: { short: 81, least: 1 } });
    expect(p.skips.passion).toEqual({ code: 'short', short: 81, least: 1, unsure: false });
    expect(plan([passion()], null).result).toMatchObject({ error: { required: 340, least: 260 } });
  });

  it('함께 못 사는 것 가운데서도 하나씩 가른다', () => {
    // 합치면 가장 싸도 모자라지만, 정념만은 살 수도 있다
    const p = plan([passion(), must('impulse')], 300);
    expect(p.result).toMatchObject({ error: { unsure: false } });
    expect(ids(p.relaxed?.dropped)).toEqual(['impulse']);
    expect(ids(p.relaxed?.maybe)).toEqual(['passion']);
  });

  it('우선 구매가 아니어도 확실하지 않은 부족은 그렇게 적는다', () => {
    const p = plan([row('passion', { hintLv: 3 })], 300);
    expect(p.skips.passion).toEqual({ code: 'short', short: 40, least: -40, unsure: true });
  });
});
