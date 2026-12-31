import { describe, expect, it } from 'vitest';
import type { BalanceRule, SkillValuation } from '@uma/schema/goal';
import {
  autoCost,
  balanceTargets,
  effectiveSkillIds,
  purchaseLower,
  costCheck,
  hintCost,
  joinOcrRows,
  normalizeSkillName,
  optimizeBudget,
  parsePurchaseScreen,
  planBudget,
  prepareCandidates,
  purchaseCost,
  type BudgetRow,
  type BudgetSkills,
  type OptimizeItem,
} from './index.ts';

// ─── 합성 스킬 사전(실제 게임 캡처 없이 만든 예시) ───────────────
const SKILLS = [
  { id: '1', name: '코너 회복○', cost: 200, family: ['1', '2'], lower: [] as string[] },
  { id: '2', name: '원기 회복', cost: 300, family: ['1', '2'], lower: ['1'] },
  { id: '3', name: '회복○', cost: 180, family: ['3'], lower: [] },
  { id: '4', name: '직선 가속', cost: 160, family: ['4'], lower: [] },
  { id: '5', name: '꼬리 잡기', cost: 120, family: ['5'], lower: [] },
  { id: '6', name: '최고의 기세', cost: null, family: ['6'], lower: [] },
  { id: '7', name: '최고의 기세', cost: 240, family: ['7'], lower: [] },
  { id: '8', name: '페이스 업', cost: 110, family: ['8'], lower: [] },
];
const skills: BudgetSkills = {
  byId: (id) => SKILLS.find((s) => s.id === id),
  family: (id) => SKILLS.find((s) => s.id === id)?.family ?? [id],
  lower: (id) => SKILLS.find((s) => s.id === id)?.lower ?? [],
};

const val = (skillId: string, o: Partial<SkillValuation>): SkillValuation => ({
  skillId,
  judgement: { verdict: 'ok', reason: 'static', matches: 1, unknownKeys: [] },
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  value: 1,
  source: 'margins',
  confidence: 'measured',
  weight: 1,
  score: 1,
  grade: 'nice',
  obtainable: true,
  rank: 1,
  zones: [],
  reasons: [],
  ...o,
});

const rules = (minPct: number, minCount: number, enabled = true): BalanceRule[] => [
  { kind: 'recovery', id: 'recovery', enabled, minPct },
  { kind: 'acceleration', id: 'acceleration', enabled, minCount },
  { kind: 'diminishing', id: 'speed-cap', enabled, category: 'speed', softCap: 4, decay: 0.7 },
];

function profileOf(list: SkillValuation[], balance: BalanceRule[] = rules(0, 0, false)) {
  const index: Record<string, number> = {};
  list.forEach((s, i) => (index[s.skillId] = i));
  return { skills: list, index, balance };
}

const PROFILE = profileOf(
  [
    val('1', { score: 0.4, value: 0.4, category: 'recovery', recoveryPct: 3.5 }),
    val('2', { score: 1.2, value: 1.2, category: 'recovery', recoveryPct: 5.5 }),
    val('3', { score: 0.3, value: 0.3, category: 'recovery', recoveryPct: 1.5 }),
    val('4', { score: 0.6, value: 0.6, category: 'acceleration', lateAccel: true }),
    val('5', { score: 2.0, value: 2.0 }),
    val('7', { score: 1.5, value: 1.5 }),
    val('8', {
      score: 0.9,
      value: 0.9,
      suitable: false,
      judgement: { verdict: 'ng', reason: 'x', matches: 0, unknownKeys: [] },
    }),
  ],
  rules(5, 1),
);

let n = 0;
const row = (skillId: string | null, o: Partial<BudgetRow> = {}): BudgetRow => ({
  key: `k${n++}`,
  skillId,
  name: skillId ? (skills.byId(skillId)?.name ?? '') : '?',
  hintLv: 0,
  cost: null,
  screenCost: null,
  reviewed: true,
  owned: false,
  required: false,
  ...o,
});

describe('normalizeSkillName', () => {
  it('공백·가운뎃점 제거, ◯ → ○, NFKC·소문자', () => {
    expect(normalizeSkillName(' 코너 회복◯ ')).toBe('코너회복○');
    expect(normalizeSkillName('ＡＢ·c')).toBe('abc');
  });
});

describe('parsePurchaseScreen', () => {
  it('이름 + 힌트 Lv + 비용(같은 줄)', () => {
    const [r] = parsePurchaseScreen('코너 회복○ Lv3 140', SKILLS);
    expect(r).toMatchObject({ skillId: '1', hintLv: 3, screenCost: 140, line: 0 });
  });

  it('긴 이름이 이긴다(코너 회복○ > 회복○)', () => {
    const reads = parsePurchaseScreen('코너 회복○ 200', SKILLS);
    expect(reads.map((r) => r.skillId)).toEqual(['1']);
  });

  it('비용·힌트가 아래 줄에 있으면 다음 스킬 이름 전까지 읽는다', () => {
    const reads = parsePurchaseScreen(
      ['직선 가속', '힌트 Lv 2', '128', '꼬리 잡기', '120'],
      SKILLS,
    );
    expect(reads).toMatchObject([
      { skillId: '4', hintLv: 2, screenCost: 128 },
      { skillId: '5', hintLv: null, screenCost: 120 },
    ]);
  });

  it('한 줄에 스킬 2개(2열 배치)를 모두 잡는다', () => {
    const reads = parsePurchaseScreen('직선 가속 Lv1 144   꼬리 잡기 Lv2 96', SKILLS);
    expect(reads).toMatchObject([
      { skillId: '4', hintLv: 1, screenCost: 144 },
      { skillId: '5', hintLv: 2, screenCost: 96 },
    ]);
  });

  it('한 줄에 2개, 숫자는 아래 줄에 순서대로', () => {
    const reads = parsePurchaseScreen(['직선 가속    꼬리 잡기', 'Lv1  Lv3', '144   84'], SKILLS);
    expect(reads).toMatchObject([
      { skillId: '4', hintLv: 1, screenCost: 144 },
      { skillId: '5', hintLv: 3, screenCost: 84 },
    ]);
  });

  it('같은 이름이 여럿이면 구입 가능한 쪽, 그래도 여럿이면 null + options', () => {
    expect(parsePurchaseScreen('최고의 기세 240', SKILLS)[0]).toMatchObject({
      skillId: '7',
      options: ['7'],
    });
    const twins = [
      { id: 'a', name: '같은 이름', cost: 100 },
      { id: 'b', name: '같은 이름', cost: 120 },
    ];
    expect(parsePurchaseScreen('같은 이름', twins)[0]).toMatchObject({
      skillId: null,
      options: ['a', 'b'],
    });
  });

  it('스킬 이름이 없는 줄은 건너뛴다', () => {
    expect(parsePurchaseScreen('스킬 Pt 1234\n습득', SKILLS)).toEqual([]);
  });
});

describe('비용', () => {
  it('hintCost: 힌트 할인 + 상태 할인, 내림', () => {
    expect(hintCost(200, 0)).toBe(200);
    expect(hintCost(200, 3)).toBe(140);
    expect(hintCost(170, 5, 10)).toBe(85);
    expect(hintCost(153, 1, 4)).toBe(131);
    expect(hintCost(200, 6)).toBeNull();
    expect(hintCost(200, null)).toBeNull();
    expect(hintCost(200, 1, 5)).toBeNull();
  });

  it('purchaseCost: 하위 단계 합산, 습득한 하위는 0, 모르는 하위 힌트는 Lv0', () => {
    expect(purchaseCost({ base: 300, hintLv: 1 }, [{ base: 200, hintLv: 2 }])).toBe(270 + 160);
    expect(purchaseCost({ base: 300, hintLv: 1 }, [{ base: 200, hintLv: null }])).toBe(470);
    expect(purchaseCost({ base: 300, hintLv: 1 }, [{ base: 200, hintLv: 0, owned: true }])).toBe(
      270,
    );
    expect(purchaseCost({ base: 300, hintLv: null }, [])).toBeNull();
  });

  it('costCheck', () => {
    expect(costCheck(140, 140).status).toBe('match');
    expect(costCheck(140, 150)).toMatchObject({ status: 'mismatch', conflict: true });
    expect(costCheck(140, null).status).toBe('hint-only');
    expect(costCheck(null, 140).status).toBe('unknown');
  });
});

describe('prepareCandidates', () => {
  it('제외 사유', () => {
    const c = prepareCandidates(
      [
        row(null),
        row('5', { reviewed: false }),
        row('5', { hintLv: null }),
        row('8'),
        row('4'),
        row('4'),
      ],
      { skills, profile: PROFILE },
    );
    expect(c.map((x) => x.reason)).toEqual([
      'unresolved',
      'unreviewed',
      'duplicate',
      'unsuitable',
      null,
      'duplicate',
    ]);
  });

  it('힌트 Lv로 자동 비용, 상위 단계는 하위 비용 합산', () => {
    const rows = [row('1', { hintLv: 2 }), row('2', { hintLv: 1 })];
    const [lower, upper] = prepareCandidates(rows, { skills, profile: PROFILE });
    expect(lower).toMatchObject({ cost: 160, autoCost: true });
    expect(upper).toMatchObject({ cost: 270 + 160, autoCost: true });
    // 상태 할인 10%
    const [, upper10] = prepareCandidates(rows, { skills, profile: PROFILE, discount: 10 });
    expect(upper10!.cost).toBe(240 + 140);
  });

  it('습득한 하위 단계: 상위 비용에서 빠지고 가치는 증분', () => {
    const rows = [row('1', { owned: true }), row('2', { hintLv: 0 })];
    const c = prepareCandidates(rows, { skills, profile: PROFILE });
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: '2', cost: 300, reason: null });
    expect(c[0]!.value).toBeCloseTo(1.2 - 0.4);
  });

  it('같은 하위 단계가 두 줄이면 어느 순서든 습득한 줄을 따른다(D424)', () => {
    const open = row('1', { key: 'a', hintLv: 0 });
    const done = row('1', { key: 'b', owned: true });
    const upper = row('2', { hintLv: 0 });
    for (const rows of [
      [open, done, upper],
      [done, open, upper],
    ]) {
      expect(autoCost(upper, rows, skills)).toBe(300);
      const c = prepareCandidates(rows, { skills, profile: PROFILE });
      expect(c.find((x) => x.id === '2')).toMatchObject({ cost: 300, reason: null });
    }
  });

  it('확인하지 않은 습득 행은 비용에서도 배운 것으로 치지 않는다(D424)', () => {
    const unread = row('1', { key: 'a', owned: true, reviewed: false });
    const upper = row('2', { hintLv: 0, required: true });
    expect(autoCost(upper, [unread, upper], skills)).toBe(300 + 200);
    expect(autoCost(upper, [unread, row('1', { key: 'b', hintLv: 2 })], skills)).toBe(300 + 160);
    // 목표가 없으면 우선 구매의 비용만 잡아 두므로, 모자라게 잡으면 살 수 없는 것을 권한다
    const [c] = prepareCandidates([unread, upper], { skills, profile: null });
    expect(c).toMatchObject({ id: '2', cost: 500, reason: null });
  });

  it('확인 안 된 습득 행이 같은 계열에 있으면 제외', () => {
    const c = prepareCandidates([row('1', { owned: true, reviewed: false }), row('2')], {
      skills,
      profile: PROFILE,
    });
    expect(c[0]!.reason).toBe('owned-family-unreviewed');
  });

  it('목표가 없으면 필수만 비용 확보', () => {
    const c = prepareCandidates([row('5'), row('7', { required: true })], {
      skills,
      profile: null,
    });
    expect(c.map((x) => [x.reason, x.unvaluedRequired])).toEqual([
      ['no-goal', false],
      [null, true],
    ]);
  });

  it('값·비율에 NaN이 없다', () => {
    const c = prepareCandidates([row('5', { cost: 0 }), row('4')], { skills, profile: PROFILE });
    for (const x of c) {
      expect(Number.isNaN(x.value)).toBe(false);
      expect(x.ratio === null || Number.isFinite(x.ratio)).toBe(true);
    }
    expect(c[0]!.ratio).toBeNull();
  });
});

describe('optimizeBudget', () => {
  const item = (
    id: string,
    group: string,
    cost: number,
    value: number,
    o: Partial<OptimizeItem> = {},
  ): OptimizeItem => ({
    id,
    group,
    cost,
    value,
    reason: null,
    required: false,
    unvaluedRequired: false,
    ...o,
  });

  it('계열에서 하나만, 가치 합 최대(탐욕법과 다름)', () => {
    const res = optimizeBudget(
      [
        item('a', 'g1', 60, 1),
        item('b', 'g2', 50, 0.9),
        item('c', 'g3', 50, 0.9),
        item('d', 'g2', 100, 1.5),
      ],
      100,
    );
    expect(res.ok && res.items.map((x) => x.id).sort()).toEqual(['b', 'c']);
  });

  it('필수는 가치가 없어도 비용을 먼저 확보', () => {
    const res = optimizeBudget(
      [
        item('r', 'g1', 80, NaN, { value: null, required: true, unvaluedRequired: true }),
        item('a', 'g2', 50, 2),
      ],
      100,
    );
    expect(res.ok && res.items.map((x) => x.id)).toEqual(['r']);
    expect(res.ok && res.why).toEqual({ r: 'required' });
  });

  it('오류 코드', () => {
    expect(optimizeBudget([], 20001)).toMatchObject({ error: { code: 'invalid-points' } });
    expect(
      optimizeBudget([item('a', 'g', 10, 1, { required: true, reason: 'unsuitable' })], 100),
    ).toMatchObject({
      error: { code: 'required-invalid', id: 'a' },
    });
    expect(optimizeBudget([item('a', 'g', 150, 1, { required: true })], 100)).toMatchObject({
      error: { code: 'required-over', required: 150, short: 50 },
    });
    expect(
      optimizeBudget(
        [item('a', 'g', 10, 1, { required: true }), item('b', 'g', 10, 1, { required: true })],
        100,
      ),
    ).toMatchObject({ error: { code: 'required-same-family' } });
  });

  it('균형: 회복 목표를 채우는 조합 중 가치 최대', () => {
    const rows = [
      item('speed', 'g1', 100, 3),
      item('speed2', 'g2', 100, 2.5),
      item('heal', 'g3', 100, 0.5, { recoveryPct: 5.5 }),
    ];
    const off = optimizeBudget(rows, 200);
    expect(off.ok && off.items.map((x) => x.id).sort()).toEqual(['speed', 'speed2']);
    const on = optimizeBudget(rows, 200, { recovery: { minPct: 5, ownedPct: 0 } });
    expect(on.ok && on.items.map((x) => x.id).sort()).toEqual(['heal', 'speed']);
    expect(on.ok && on.why).toEqual({ speed: 'value', heal: 'recovery' });
    expect(on.ok && on.balanceMet).toBe(true);
  });

  it('균형: 습득 스킬로 이미 채웠으면 가치만 본다', () => {
    const rows = [item('speed', 'g1', 100, 3), item('heal', 'g3', 100, 0.5, { recoveryPct: 5.5 })];
    const on = optimizeBudget(rows, 100, { recovery: { minPct: 5, ownedPct: 5.5 } });
    expect(on.ok && on.items.map((x) => x.id)).toEqual(['speed']);
    expect(on.ok && on.balance).toEqual([
      { kind: 'recovery', required: 5, actual: 5.5, met: true },
    ]);
  });

  it('균형: 가속 최소 개수', () => {
    const rows = [item('speed', 'g1', 100, 3), item('acc', 'g2', 100, 0.4, { lateAccel: true })];
    const on = optimizeBudget(rows, 100, { acceleration: { minCount: 1, ownedCount: 0 } });
    expect(on.ok && on.items.map((x) => x.id)).toEqual(['acc']);
    expect(on.ok && on.why).toEqual({ acc: 'acceleration' });
  });

  it('균형을 채울 수 없으면 가치 최대 조합 + 미충족 표시', () => {
    const rows = [item('speed', 'g1', 100, 3), item('heal', 'g3', 300, 0.5, { recoveryPct: 3.5 })];
    const on = optimizeBudget(rows, 200, { recovery: { minPct: 5, ownedPct: 0 } });
    expect(on.ok && on.items.map((x) => x.id)).toEqual(['speed']);
    expect(on.ok && on.balanceMet).toBe(false);
    expect(on.ok && on.balance[0]).toEqual({
      kind: 'recovery',
      required: 5,
      actual: 0,
      met: false,
    });
  });
});

describe('planBudget · 균형 경고', () => {
  it('balanceTargets: 켜진 회복·가속 규칙과 습득분', () => {
    expect(balanceTargets(PROFILE, ['3'])).toEqual({
      recovery: { minPct: 5, ownedPct: 1.5 },
      acceleration: { minCount: 1, ownedCount: 0 },
    });
    expect(balanceTargets(profileOf([], rules(5, 1, false)), [])).toEqual({});
  });

  it('회복·가속을 채운 추천과 이유', () => {
    const rows = [row('5'), row('7'), row('1'), row('4'), row('3')];
    const plan = planBudget(rows, 700, { skills, profile: PROFILE });
    expect(plan.result.ok).toBe(true);
    if (!plan.result.ok) return;
    // 균형 없이: 꼬리 잡기 + 최고의 기세 + 직선 가속(가치 4.1) — 회복 0%
    // 균형: 코너 회복○ 3.5% + 회복○ 1.5% = 5%, 직선 가속 1개, 남은 Pt로 꼬리 잡기
    expect(plan.result.items.map((x) => x.id).sort()).toEqual(['1', '3', '4', '5']);
    expect(plan.result.why).toMatchObject({
      [rows[0]!.key]: 'value',
      [rows[2]!.key]: 'recovery',
      [rows[3]!.key]: 'acceleration',
    });
    expect(plan.result.balanceMet).toBe(true);
    expect(plan.report?.ok).toBe(true);
  });

  it('포인트가 모자라면 균형 경고(회복 부족)', () => {
    const rows = [row('5'), row('1'), row('4')];
    const plan = planBudget(rows, 290, { skills, profile: PROFILE });
    expect(plan.result.ok).toBe(true);
    if (!plan.result.ok) return;
    expect(plan.result.balanceMet).toBe(false);
    const rec = plan.result.balance.find((b) => b.kind === 'recovery')!;
    expect(rec.met).toBe(false);
    // evaluateBalance도 같은 실패를 알린다
    expect(plan.report?.rules.find((r) => r.ruleId === 'recovery')?.status).toBe('fail');
  });

  it('균형을 끄면 경고 없이 가치 최대', () => {
    const rows = [row('5'), row('1'), row('4')];
    const plan = planBudget(rows, 290, { skills, profile: PROFILE, balance: false });
    expect(plan.result.ok && plan.result.balance).toEqual([]);
    expect(plan.result.ok && plan.result.items.map((x) => x.id).sort()).toEqual(['4', '5']);
  });
});

describe('joinOcrRows', () => {
  const f = (text: string, x0: number, y0: number, h = 20) => ({
    text,
    bbox: { x0, y0, x1: x0 + 100, y1: y0 + h },
  });
  it('같은 높이의 2열 조각을 왼쪽부터 한 줄로 묶어 파서가 둘 다 읽는다', () => {
    const rows = joinOcrRows([
      f('꼬리 잡기', 400, 102),
      f('직선 가속', 10, 100),
      f('Lv1', 10, 130),
      f('Lv2', 400, 131),
      f('144', 10, 160),
      f('96', 400, 158),
    ]);
    expect(rows).toEqual(['직선 가속   꼬리 잡기', 'Lv1   Lv2', '144   96']);
    expect(parsePurchaseScreen(rows, SKILLS)).toMatchObject([
      { skillId: '4', hintLv: 1, screenCost: 144 },
      { skillId: '5', hintLv: 2, screenCost: 96 },
    ]);
  });
});

describe('공략 우선순위', () => {
  const item = (
    id: string,
    group: string,
    cost: number,
    value: number,
    o: Partial<OptimizeItem> = {},
  ): OptimizeItem => ({
    id,
    group,
    cost,
    value,
    reason: null,
    required: false,
    unvaluedRequired: false,
    ...o,
  });
  const rows = [
    item('a', 'g1', 100, 3),
    item('b', 'g2', 100, 2.5),
    item('p1', 'g3', 100, 0.2),
    item('p2', 'g4', 100, 0.1),
  ];

  it('비우면 가치만(기존과 같음)', () => {
    const res = optimizeBudget(rows, 200, null, []);
    expect(res.ok && res.items.map((x) => x.id).sort()).toEqual(['a', 'b']);
  });

  it('앞 순위가 가치보다 먼저, 앞 순위 하나가 뒤 순위 전부보다 우선', () => {
    const one = optimizeBudget(rows, 100, null, ['p2', 'p1']);
    expect(one.ok && one.items.map((x) => x.id)).toEqual(['p2']);
    const two = optimizeBudget(rows, 200, null, ['p1', 'p2']);
    expect(two.ok && two.items.map((x) => x.id).sort()).toEqual(['p1', 'p2']);
    expect(two.ok && two.why).toEqual({ p1: 'guide', p2: 'guide' });
    // 우선순위를 채우고 남은 Pt는 가치로
    const three = optimizeBudget(rows, 300, null, ['p1']);
    expect(three.ok && three.items.map((x) => x.id).sort()).toEqual(['a', 'b', 'p1']);
    expect(three.ok && three.why).toEqual({ a: 'value', b: 'value', p1: 'guide' });
  });

  it('필수·균형이 우선순위보다 먼저', () => {
    const heal = item('heal', 'g5', 100, 0.1, { recoveryPct: 5.5 });
    const res = optimizeBudget([...rows, heal], 100, { recovery: { minPct: 5, ownedPct: 0 } }, [
      'p1',
    ]);
    expect(res.ok && res.items.map((x) => x.id)).toEqual(['heal']);
    const req = optimizeBudget(
      [...rows.slice(0, 3), item('r', 'g9', 100, 0, { required: true })],
      100,
      null,
      ['p1'],
    );
    expect(req.ok && req.items.map((x) => x.id)).toEqual(['r']);
  });

  it('같은 계열 안에서도 우선순위 단계를 고른다', () => {
    const fam = [item('low', 'g', 100, 1), item('high', 'g', 150, 3)];
    const res = optimizeBudget(fam, 200, null, ['low']);
    expect(res.ok && res.items.map((x) => x.id)).toEqual(['low']);
  });

  it('planBudget에 priority를 넘긴다', () => {
    const plan = planBudget([row('5'), row('4')], 160, {
      skills,
      profile: PROFILE,
      balance: false,
      priority: ['4'],
    });
    expect(plan.result.ok && plan.result.items.map((x) => x.id)).toEqual(['4']);
  });
});

describe("회복 발동 시점 'after'(온존 판정 구간 뒤)", () => {
  const P = profileOf(
    [
      val('1', { score: 0.4, category: 'recovery', recoveryPct: 3.5, recoveryTiming: 'inside' }),
      val('2', { score: 1.2, category: 'recovery', recoveryPct: 5.5, recoveryTiming: 'after' }),
      val('3', { score: 0.3, category: 'recovery', recoveryPct: 1.5, recoveryTiming: 'before' }),
      val('5', { score: 2.0 }),
    ],
    rules(5, 0),
  );

  it('후보의 회복량에 셈하지 않는다(발동 시점은 남긴다)', () => {
    const c = prepareCandidates([row('2'), row('1')], { skills, profile: P });
    expect(c[0]).toMatchObject({ recoveryPct: 0, recoveryTiming: 'after' });
    expect(c[1]).toMatchObject({ recoveryPct: 3.5, recoveryTiming: 'inside' });
  });

  it('습득한 after 회복은 이미 채운 회복량에 들지 않는다', () => {
    expect(balanceTargets(P, ['2', '3']).recovery).toEqual({ minPct: 5, ownedPct: 1.5 });
  });

  it('회복 제약은 before·inside 회복으로만 채운다', () => {
    // 2(after, 5.5%)는 가치가 커도 회복 목표를 채우지 못한다 → 1 + 3(3.5 + 1.5 = 5%)
    const plan = planBudget([row('2'), row('1'), row('3'), row('5')], 400, {
      skills,
      profile: P,
    });
    expect(plan.result.ok).toBe(true);
    if (!plan.result.ok) return;
    expect(plan.result.items.map((x) => x.id).sort()).toEqual(['1', '3']);
    expect(plan.result.balance[0]).toEqual({ kind: 'recovery', required: 5, actual: 5, met: true });
    expect(plan.report?.rules.find((r) => r.ruleId === 'recovery')?.status).toBe('pass');
  });

  it('after 회복만 있으면 회복 부족 경고', () => {
    const plan = planBudget([row('2'), row('5')], 1000, { skills, profile: P });
    expect(plan.result.ok && plan.result.balanceMet).toBe(false);
    expect(plan.report?.rules.find((r) => r.ruleId === 'recovery')?.status).toBe('fail');
  });
});

describe('purchaseLower: 자기 페널티 단계는 사는 단계가 아니다', () => {
  const T = [
    { id: 'a', name: '◎', cost: 110, harm: null, lower: ['b', 'c'] },
    { id: 'b', name: '○', cost: 90, harm: null, lower: ['c'] },
    { id: 'c', name: '×', cost: 50, harm: 'penalty', lower: [] },
  ];
  const sk: BudgetSkills = {
    byId: (id) => T.find((t) => t.id === id),
    family: () => ['a', 'b', 'c'],
    lower: (id) => T.find((t) => t.id === id)?.lower ?? [],
  };
  it('×를 빼고 합산한다', () => {
    expect(purchaseLower(sk, 'a')).toEqual(['b']);
    expect(autoCost({ skillId: 'b', hintLv: 0 }, [], sk)).toBe(90);
    expect(autoCost({ skillId: 'a', hintLv: 0 }, [], sk)).toBe(200);
  });
});

describe('균형 기여는 습득한 같은 계열을 뺀 증분', () => {
  // 1(흰 회복 3.5%) 습득, 2(같은 계열 금 회복 5.5%) 후보, 기준 7%
  const P = profileOf(
    [
      val('1', { score: 0.4, category: 'recovery', recoveryPct: 3.5 }),
      val('2', { score: 1.2, category: 'recovery', recoveryPct: 5.5, lateAccel: true }),
      val('3', { score: 0.3, category: 'recovery', recoveryPct: 1.5 }),
      val('5', { score: 2.0 }),
    ],
    rules(7, 0),
  );
  const owned = () => row('1', { owned: true });

  it('후보 회복량은 금 − 흰 = 2%', () => {
    const c = prepareCandidates([owned(), row('2'), row('3')], { skills, profile: P });
    expect(c.find((x) => x.id === '2')!.recoveryPct).toBe(2);
    expect(c.find((x) => x.id === '3')!.recoveryPct).toBe(1.5);
  });

  it('9%로 착각해 충족 처리하지 않고 회복을 더 산다(3.5 + 2 + 1.5 = 7%)', () => {
    const plan = planBudget([owned(), row('2'), row('3'), row('5')], 480, { skills, profile: P });
    expect(plan.result.ok).toBe(true);
    if (!plan.result.ok) return;
    expect(plan.result.items.map((x) => x.id).sort()).toEqual(['2', '3']);
    expect(plan.result.balance[0]).toEqual({ kind: 'recovery', required: 7, actual: 7, met: true });
    // 균형 평가도 습득한 흰 회복을 금이 대신한 것으로 센다(5.5 + 1.5)
    const r = plan.report!.rules.find((x) => x.ruleId === 'recovery')!;
    expect(r.actual).toBe(7);
  });

  it('effectiveSkillIds: 같은 계열 상위를 사면 습득한 하위를 뺀다', () => {
    expect(effectiveSkillIds(['1', '5'], [{ id: '2' }], skills)).toEqual(['5', '2']);
  });

  it('습득한 같은 계열이 종반 가속이면 상위의 가속은 새로 세지 않는다', () => {
    const PA = profileOf(
      [val('1', { lateAccel: true }), val('2', { lateAccel: true })],
      rules(0, 1),
    );
    const c = prepareCandidates([row('1', { owned: true }), row('2')], { skills, profile: PA });
    expect(c[0]!.lateAccel).toBe(false);
  });
});

describe('습득한 스킬끼리의 상·하위(D250)', () => {
  // '2'(금색 5.5%)는 '1'(흰색 3.5%)의 상위 단계다. 육성 도우미는 둘 다 습득으로 보낸다
  const owned = [row('1', { owned: true }), row('2', { owned: true })];

  it('하위의 회복량을 더하지 않아 모자란 만큼 더 추천한다', () => {
    const P = profileOf(PROFILE.skills as SkillValuation[], rules(7, 0));
    const plan = planBudget([...owned, row('3')], 500, { skills, profile: P });
    expect(plan.result.ok && plan.result.items.map((c) => c.id)).toEqual(['3']);
    expect(plan.result.ok && plan.result.balance).toEqual([
      { kind: 'recovery', required: 7, actual: 7, met: true },
    ]);
    const alone = planBudget(owned, 500, { skills, profile: P });
    expect(alone.result.ok && alone.result.balance[0]).toMatchObject({ actual: 5.5, met: false });
    expect(alone.report?.rules.find((r) => r.kind === 'recovery')).toMatchObject({
      actual: 5.5,
      status: 'fail',
    });
  });

  it('같은 계열의 종반 가속은 하나로 센다', () => {
    const P = profileOf(
      [val('1', { lateAccel: true }), val('2', { lateAccel: true }), val('4', { lateAccel: true })],
      rules(0, 2),
    );
    const plan = planBudget([...owned, row('4')], 500, { skills, profile: P });
    expect(plan.result.ok && plan.result.balance).toEqual([
      { kind: 'acceleration', required: 2, actual: 2, met: true },
    ]);
    const alone = planBudget(owned, 500, { skills, profile: P });
    expect(alone.result.ok && alone.result.balanceMet).toBe(false);
  });
});

describe('회복량은 0.1% 단위로 본다(외부 리뷰 2-B1)', () => {
  const item = (id: string, recoveryPct: number, value = 1): OptimizeItem => ({
    id,
    group: id,
    cost: 100,
    value,
    reason: null,
    required: false,
    unvaluedRequired: false,
    recoveryPct,
  });
  const need = (minPct: number) => ({ recovery: { minPct, ownedPct: 0 } });

  it('5.3%가 필요한데 5%면 충족이 아니다', () => {
    const r = optimizeBudget([item('a', 3.5), item('b', 1.5)], 1000, need(5.3));
    expect(r.ok && r.balance).toEqual([{ kind: 'recovery', required: 5.3, actual: 5, met: false }]);
  });

  it('0.4%짜리도 모아서 센다', () => {
    const rows = [item('a', 0.4, 0.1), item('b', 0.4, 0.1), item('c', 3.5, 0.1), item('d', 0, 5)];
    const r = optimizeBudget(rows, 300, need(4.3));
    expect(r.ok && r.items.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(r.ok && r.balanceMet).toBe(true);
  });
});

it('보유 Pt가 커도 후보를 다 사는 값부터는 결과가 같고 오래 걸리지 않는다(D254)', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({
    id: `s${i}`,
    group: `g${i >> 1}`,
    cost: 90 + ((i * 37) % 200),
    value: ((i * 53) % 97) / 30,
    reason: null,
    required: false,
    unvaluedRequired: false,
    recoveryPct: i % 5 ? 0 : 1.5,
    lateAccel: i % 7 === 0,
  }));
  const balance = {
    recovery: { minPct: 11, ownedPct: 0 },
    acceleration: { minCount: 2, ownedCount: 0 },
  };
  const start = performance.now();
  const big = optimizeBudget(rows, 20000, balance);
  expect(performance.now() - start).toBeLessThan(2000);
  expect(big.ok && { ...big, remaining: 0 }).toEqual({
    ...optimizeBudget(rows, 12000, balance),
    remaining: 0,
  });
});
