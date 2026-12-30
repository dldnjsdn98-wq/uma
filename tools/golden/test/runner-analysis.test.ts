import { describe, expect, it } from 'vitest';
import { evaluateBalance, simulateStamina, valuationOf } from '@uma/domain/goal';
import {
  cardOf,
  contextOf,
  GIFTED,
  goalOf,
  index,
  profileOf,
  runnerOf,
  STILL,
  SUMMIT,
  URGE,
} from './runner-data.ts';
import { analyzeRunner, normalizeOwned, type RunnerAnalysis } from '@uma/domain/runner-analysis';

const profile = profileOf(goalOf());
const ctx = contextOf(profile);
const check = (a: RunnerAnalysis, kind: RunnerAnalysis['checks'][number]['kind']) =>
  a.checks.filter((c) => c.kind === kind);
const state = (a: RunnerAnalysis, id: string) =>
  a.missing.find((s) => s.skillId === id)?.state ?? 'have';
/** 필수로 정한 목표 */
const requiring = (required: string[], patch = {}) =>
  profileOf(goalOf({ adjustments: { required, excluded: [], weights: {} }, ...patch }));
/** 목표의 핵심 스킬 몇 개(구입할 수 있는 것) */
const cores = profile.skills
  .filter((v) => v.grade === 'core' && v.skillId !== URGE)
  .map((v) => v.skillId)
  .filter((id) => index.byId(id)?.cost != null);

describe('고유·진화 발동(완료 기준 1)', () => {
  it('충동이 없으면 맨 위에 나오고, 넣으면 충족으로 바뀐다', () => {
    const without = analyzeRunner(runnerOf({ skillIds: [cores[0]!] }), ctx);
    expect(without.checks[0]).toMatchObject({
      kind: 'trigger',
      status: 'fail',
      need: { skillId: URGE, kinds: ['unique', 'evolution'], owned: false },
    });
    expect(without.missing[0]).toMatchObject({ skillId: URGE, trigger: true, state: 'absent' });

    const withUrge = analyzeRunner(runnerOf({ skillIds: [cores[0]!, URGE] }), ctx);
    expect(check(withUrge, 'trigger')[0]?.status).toBe('pass');
    expect(state(withUrge, URGE)).toBe('have');
  });

  it('요구하는 스킬은 목표 프로필이 정한 것과 같다', () => {
    const fromProfile = profile.skills
      .filter((v) => v.reasons.some((r) => r.code === 'runner-trigger'))
      .map((v) => v.skillId);
    const a = analyzeRunner(runnerOf(), ctx);
    expect(a.checks.flatMap((c) => (c.kind === 'trigger' ? [c.need.skillId] : []))).toEqual(
      fromProfile,
    );
  });

  it('목표의 주자가 달라도 넣은 주자 기준으로 본다', () => {
    const other = profileOf(goalOf({ runnerCardId: '100101' }));
    const a = analyzeRunner(runnerOf({ skillIds: [cores[0]!] }), contextOf(other));
    expect(a.checks[0]).toMatchObject({ kind: 'trigger', need: { skillId: URGE } });
    // 반대로 목표 주자(스틸 인 러브)만 필요한 스킬은 다른 주자에게 요구하지 않는다
    const b = analyzeRunner(
      runnerOf({ cardId: '100101', skillIds: [cores[0]!] }),
      contextOf(profile, '100101'),
    );
    expect(check(b, 'trigger')).toEqual([]);
    const targets = b.missing.map((s) => s.skillId);
    expect(targets).not.toContain(URGE);
    const { unique, evolution } = cardOf(STILL).skills;
    for (const id of [...unique, ...evolution]) expect(targets).not.toContain(id);
  });

  it('목표에서 제외한 스킬은 요구하지 않는다', () => {
    const p = profileOf(goalOf({ adjustments: { required: [], excluded: [URGE], weights: {} } }));
    expect(check(analyzeRunner(runnerOf(), contextOf(p)), 'trigger')).toEqual([]);
  });

  it('요구 스킬이 없는 고유·진화에는 막힌 이유를 붙인다', () => {
    const [evolved] = cardOf(STILL).skills.evolution;
    const find = (ids: string[]) =>
      Object.values(analyzeRunner(runnerOf({ skillIds: ids }), ctx).skills.groups)
        .flat()
        .find((s) => s.skillId === evolved);
    expect(find([evolved!])?.blockedBy).toEqual([URGE]);
    expect(find([evolved!, URGE])?.blockedBy).toEqual([]);
  });
});

describe('상·하위 단계(완료 기준 2)', () => {
  it('상위를 가지면 하위는 모자란 것이 아니다', () => {
    const c = contextOf(requiring([SUMMIT]));
    expect(state(analyzeRunner(runnerOf({ skillIds: [GIFTED] }), c), SUMMIT)).toBe('have');
    expect(state(analyzeRunner(runnerOf({ skillIds: [URGE] }), c), SUMMIT)).toBe('absent');
  });

  it('하위만 가지면 상위 스킬 없음이다', () => {
    const c = contextOf(requiring([GIFTED]));
    const a = analyzeRunner(runnerOf({ skillIds: [SUMMIT] }), c);
    expect(a.missing.find((s) => s.skillId === GIFTED)).toMatchObject({
      state: 'lower-only',
      lowerId: SUMMIT,
      grade: 'required',
    });
    expect(check(a, 'required')[0]).toMatchObject({ status: 'fail', have: 0, total: 1 });
  });

  it('둘 다 없으면 상위만 적는다', () => {
    const a = analyzeRunner(runnerOf({ skillIds: [URGE] }), contextOf(requiring([GIFTED, SUMMIT])));
    const ids = a.missing.map((s) => s.skillId);
    expect(ids).toContain(GIFTED);
    expect(ids).not.toContain(SUMMIT);
    // 판정의 분모도 목록과 같이 하나로 센다(D402)
    expect(a.coverage.required).toEqual({ have: 0, total: 1 });
  });

  it('상위를 가진 하위와 중복은 한 번만 센다', () => {
    expect(normalizeOwned([SUMMIT, GIFTED, GIFTED, URGE], index)).toEqual([GIFTED, URGE]);
  });

  it('◎를 원하는데 ○만 있으면 상위 없음, ×만 있으면 없음이다', () => {
    const chain = index.all.find((s) => {
      const names = [s.id, ...index.lower(s.id)].map((id) => index.byId(id)!.name);
      return s.name.endsWith('◎') && names.some((n) => n.endsWith('○')) && names.length >= 3;
    })!;
    const lower = index.lower(chain.id).map((id) => index.byId(id)!);
    const circle = lower.find((s) => s.name.endsWith('○'))!;
    const cross = lower.find((s) => s.harm === 'penalty')!;
    const p = {
      ...profile,
      skills: profile.skills.map((v) =>
        v.skillId === chain.id ? { ...v, grade: 'required' as const } : v,
      ),
    };
    const of = (id: string) =>
      state(analyzeRunner(runnerOf({ skillIds: [id] }), contextOf(p)), chain.id);
    expect(of(circle.id)).toBe('lower-only');
    expect(of(cross.id)).toBe('absent');
    expect(of(chain.id)).toBe('have');
  });
});

describe('진화와 고유', () => {
  // 붉은 태동 ← 투쟁 본능(금색) > 호전적. 누구에게도 알리지 않은 맹세·깨어난 염원 ← 해방한 정념
  const [red, vow, wish] = ['109701111', '109701211', '109701221'];
  const [fight, belligerent, passion] = ['203791', '203792', '203801'];

  it('진화 스킬을 가지면 원래 스킬과 그 하위가 있는 것으로 본다', () => {
    const c = contextOf(requiring([fight, belligerent]));
    const a = analyzeRunner(runnerOf({ skillIds: [red, URGE] }), c);
    expect(state(a, fight)).toBe('have');
    expect(check(a, 'required')[0]).toMatchObject({ status: 'pass', have: 1, total: 1 });
    expect(state(analyzeRunner(runnerOf({ skillIds: [URGE] }), c), fight)).toBe('absent');
  });

  it('갈래가 둘인 진화는 하나만 있으면 된다. 원래 스킬도 없으면 원래 스킬만 적는다', () => {
    const c = contextOf(requiring([vow, wish, passion]));
    const listed = (skillIds: string[]) =>
      analyzeRunner(runnerOf({ skillIds }), c)
        .missing.filter((s) => s.grade === 'required')
        .map((s) => s.skillId);
    expect(listed([vow])).toEqual([]);
    expect(listed([passion])).toHaveLength(1);
    expect([vow, wish]).toContain(listed([passion])[0]);
    expect(listed([URGE])).toEqual([passion]);
  });

  it('본체 고유는 넣지 않아도 모자란 것이 아니고, 같은 스킬의 계승도 요구하지 않는다', () => {
    const [unique] = cardOf(STILL).skills.unique;
    const inherited = index.all.find((s) => s.inherited && s.parents.includes(unique!))!;
    const a = analyzeRunner(runnerOf(), contextOf(requiring([unique!, inherited.id])));
    expect(state(a, unique!)).toBe('have');
    expect(state(a, inherited.id)).toBe('have');
  });
});

describe('균형 규칙(완료 기준 3)', () => {
  it('같은 스킬이면 evaluateBalance와 회복·가속 판정이 같다', () => {
    const heals = profile.skills.filter((v) => v.suitable && v.recoveryPct > 0).slice(0, 2);
    const accel = profile.skills.filter((v) => v.suitable && v.lateAccel).slice(0, 2);
    for (const list of [[...heals, ...accel], heals, accel]) {
      const skillIds = normalizeOwned(
        list.map((v) => v.skillId),
        index,
      );
      const rules = evaluateBalance({ skillIds }, profile).rules;
      const a = analyzeRunner(runnerOf({ skillIds }), ctx);
      for (const kind of ['recovery', 'acceleration'] as const)
        for (const c of a.checks)
          if (c.kind === kind) expect(c.rule).toEqual(rules.find((r) => r.kind === kind));
    }
  });

  it('스킬이나 적성을 넣지 않았으면 부족이 아니라 확인 필요다', () => {
    const a = analyzeRunner(runnerOf({ aptitudes: {}, skillIds: [] }), ctx);
    expect(a.checks.filter((c) => c.status === 'fail')).toEqual([]);
    // 카드를 고르면 들어오는 본체 고유만 있어도 같다
    const unique = analyzeRunner(runnerOf({ aptitudes: {}, skillIds: ['100971'] }), ctx);
    expect(unique.checks).toEqual(a.checks);
    expect(unique.hasSkills).toBe(false);
    expect(check(a, 'aptitude').map((c) => c.status)).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('적성은 목표의 칸만 본다', () => {
    const a = analyzeRunner(
      runnerOf({ aptitudes: { turf: 7, middle: 6, long: 8, betweener: 8 } }),
      ctx,
    );
    const by = Object.fromEntries(
      a.checks.flatMap((c) => (c.kind === 'aptitude' ? [[c.key, c.status]] : [])),
    );
    expect(by).toEqual({ turf: 'pass', middle: 'fail', betweener: 'pass' });
  });
});

describe('스태미나(완료 기준 4)', () => {
  it('온존 계산 화면과 같은 입력이면 결과가 같다', () => {
    const before = profile.skills.find((v) => v.suitable && v.recoveryTiming === 'before')!;
    const runner = runnerOf({ skillIds: [before.skillId] });
    const { stamina } = analyzeRunner(runner, ctx);
    const c = ctx.course!;
    // 온존 계산 화면의 입력과 기본값을 따로 적은 것(변환 함수를 쓰지 않는다)
    const expected = simulateStamina({
      course: {
        distance: c.length,
        ground: c.terrain,
        statThresholds: c.statThresholds,
        slopes: c.slopes.map((s) => ({ start: s.start, end: s.end, grade: s.slope / 10000 })),
      },
      condition: 1,
      pace: 3,
      stats: runner.stats as Record<'speed' | 'stamina' | 'power' | 'guts' | 'wit', number>,
      bonus: { speed: 0, stamina: 0 },
      aptitude: { distance: 'S', style: 'A' },
      mood: 2,
      recoveries: { [String(before.recoveryPct)]: 1 },
      debuffs: {},
      positionKeep: 'expected',
      downhill: 'expected',
      temptation: 'off',
      mode: 'normal',
    });
    expect(stamina).toMatchObject({ kind: 'result', result: expected, best: null });
  });

  it('모자란 입력이 있으면 계산하지 않고 무엇이 없는지 알린다', () => {
    const a = analyzeRunner(
      runnerOf({
        stats: { speed: 1600, stamina: null, power: 1, guts: 1, wit: 1 },
        aptitudes: { turf: 7 },
      }),
      { ...ctx, course: null },
    );
    expect(a.stamina).toEqual({
      kind: 'missing',
      gaps: ['course', 'stats', 'distance', 'style'],
    });
    expect(check(a, 'stamina')[0]?.status).toBe('unknown');
  });

  it('판정 구간에 걸치는 회복은 확정으로 넣지 않고 따로 계산한다', () => {
    const inside = profile.skills.find((v) => v.suitable && v.recoveryTiming === 'inside')!;
    const { stamina } = analyzeRunner(runnerOf({ skillIds: [inside.skillId] }), ctx);
    if (stamina.kind !== 'result') throw new Error('결과가 없음');
    expect(stamina.heals.inside).toEqual([inside.skillId]);
    expect(stamina.result.recoveryHp).toBe(0);
    expect(stamina.best!.marginHp).toBeGreaterThan(stamina.result.marginHp);
  });
});

describe('스킬 구성과 스탯', () => {
  it('발동하지 않는 스킬은 이유와 함께 따로 모으고, 모르는 id는 구분한다', () => {
    const dirt = profile.skills.find((v) => v.judgement.reason === 'mismatch')!.skillId;
    const penalty = profile.skills.find((v) => v.judgement.reason === 'penalty')!.skillId;
    const { skills } = analyzeRunner(
      runnerOf({ skillIds: [dirt, penalty, cores[0]!, '999999999'] }),
      ctx,
    );
    expect(skills.unusable).toContainEqual({ skillId: dirt, reason: 'mismatch' });
    expect(skills.unusable).toContainEqual({ skillId: penalty, reason: 'penalty' });
    expect(skills.unknown).toEqual(['999999999']);
    const grouped = Object.entries(skills.groups).flatMap(([g, l]) => l.map((s) => [g, s.skillId]));
    expect(grouped).toHaveLength(1);
    const category = valuationOf(profile, cores[0]!)!.category;
    expect(grouped[0]![0]).toBe(
      ['speed', 'acceleration', 'recovery'].includes(category) ? category : 'other',
    );
  });

  it('공략 목표가 있으면 차이를, 없으면 비중만 낸다', () => {
    const none = analyzeRunner(runnerOf(), ctx);
    expect(none.stats.every((r) => r.target == null && r.diff == null && r.weight > 0)).toBe(true);
    expect(check(none, 'stats')).toEqual([]);

    const targets = {
      stats: { speed: 1700, stamina: null, power: 1200, guts: null, wit: null },
      staminaCut: 1100,
    };
    const a = analyzeRunner(runnerOf(), { ...ctx, targets });
    expect(a.stats.map((r) => r.diff)).toEqual([-100, -100, 0, null, null]);
    expect(check(a, 'stats')[0]).toMatchObject({ status: 'fail', short: ['speed', 'stamina'] });
  });

  it('부족 → 확인 필요 → 충족 순이다', () => {
    const order = { fail: 0, unknown: 1, pass: 2 };
    const a = analyzeRunner(runnerOf({ aptitudes: { turf: 5, middle: 7 }, skillIds: [URGE] }), ctx);
    const seq = a.checks.map((c) => order[c.status]);
    expect(seq).toEqual([...seq].sort((x, y) => x - y));
    expect(new Set(seq).size).toBe(3);
  });

  it('목표를 바꾸면 결과가 바뀐다(완료 기준 5)', () => {
    const runner = runnerOf({ skillIds: [URGE, cores[0]!] });
    const front = contextOf(profileOf(goalOf({ id: 'g2', pace: '1' })));
    expect(analyzeRunner(runner, front)).not.toEqual(analyzeRunner(runner, ctx));
  });
});
