import { describe, expect, it } from 'vitest';
import type { FactorCatalogFile, FactorDetail, SkillIndexItem } from '@uma/schema/data';
import type { FactorEntry } from '@uma/schema/factors';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import type { SkillJudgement } from '../conditions/index.ts';
import {
  NO_GOAL_CONTEXT,
  aptitudeFit,
  buildFactorCatalog,
  classifyFactor,
  compareIndividuals,
  describeReason,
  describeRowReason,
  evaluateIndividual,
  fillOf,
  goalScore,
  mergeFactors,
  normalizeFactorName,
  parseFactorText,
  splitStars,
  suggestFactorName,
  type FactorContext,
} from './index.ts';

const skill = (id: string, name: string, extra: Partial<SkillIndexItem> = {}): SkillIndexItem => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: 0,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [{ precondition: '', condition: 'ground_type==1' }],
  hintSupports: [],
  eventSupports: [],
  ...extra,
});

const detail = (d: Partial<FactorDetail> & { name: string; category: string }): FactorDetail => ({
  id: null,
  nameJa: null,
  kind: null,
  localized: true,
  verified: false,
  hintSkillIds: [],
  rawType: null,
  effectKind: null,
  aptitude: null,
  stat: null,
  skillId: null,
  hintSkillName: null,
  unconditional: false,
  conditionHint: null,
  note: null,
  evidence: '',
  rawEffects: [],
  ...d,
});

const skills = [
  skill('200012', '시계(우) 방향○'),
  skill('200011', '시계(우) 방향◎'),
  skill('200192', '가을 우마무스메○', {
    conditionGroups: [{ precondition: '', condition: 'season==3' }],
  }),
  skill('201101', '직선 주파', { conditionGroups: [] }),
  skill('900011', '슈팅 스타', { inherited: true, factorEligible: false }),
  skill('200999', '여름 우마무스메×'),
];
const catalogFile: Pick<FactorCatalogFile, 'items' | 'raceNames'> = {
  items: [
    { name: '연전연승', category: '히든', evidence: 'x', verified: true, unconditional: false },
    {
      name: 'URA 시나리오',
      category: '시나리오',
      evidence: 'x',
      verified: true,
      unconditional: true,
    },
  ],
  raceNames: ['아리마 기념'],
};
const details = [
  detail({ name: '잔디 유전자', category: '유전자', aptitude: '잔디', note: '효과 미검증' }),
  detail({
    name: '가을 각성',
    category: '각성',
    hintSkillIds: ['200192'],
    hintSkillName: '가을 우마무스메○',
  }),
  detail({ name: '아리마 기념', category: '경기장', hintSkillIds: ['200011'] }),
  detail({ name: '미제공', category: '스킬', localized: false }),
];
const catalog = buildFactorCatalog({ skills, details, catalog: catalogFile });

const f = (
  name: string,
  stars: 1 | 2 | 3 | null,
  more: Partial<FactorEntry> = {},
): FactorEntry => ({
  id: name,
  name,
  stars,
  reviewed: true,
  sources: ['t'],
  ...more,
});

/** 잔디 2200 우 가을, 선행. 조건식 ground_type·season만 본다 */
const ctx: FactorContext = {
  race: {
    ground: 1,
    distance: 2200,
    trackId: 10009,
    trackName: '한신',
    turn: 1,
    season: 3,
    weather: 1,
    condition: 1,
    status: 'confirmed',
  },
  style: 2,
  judge: (s) => {
    const text = JSON.stringify(s.conditionGroups);
    if (s.conditionGroups.length === 0)
      return { verdict: 'dynamic', reason: 'no-data', matches: 0, unknownKeys: [] };
    const ok = text.includes('ground_type==1') || text.includes('season==3');
    return (
      ok
        ? { verdict: 'ok', reason: 'static-match', matches: 1, unknownKeys: [] }
        : { verdict: 'ng', reason: 'mismatch', matches: 0, unknownKeys: [] }
    ) as SkillJudgement;
  },
};

describe('사전', () => {
  it('정규화: NFKC·공백·가운뎃점·◯', () => {
    expect(normalizeFactorName(' 시계(우)  방향◯ ')).toBe('시계(우)방향○');
    expect(normalizeFactorName('당신을・뒤쫓아서')).toBe('당신을뒤쫓아서');
  });
  it('스킬·도감·분류 사전·레이스명·청적 인자를 합친다', () => {
    expect(catalog.get('시계(우) 방향◎')?.category).toBe('skill');
    expect(catalog.get('슈팅 스타')?.category).toBe('unique');
    expect(catalog.get('연전연승')?.category).toBe('hidden');
    expect(catalog.get('아리마 기념')).toMatchObject({
      category: 'race',
      hintSkillIds: ['200011'],
    });
    expect(catalog.get('스피드')).toMatchObject({ category: 'stat', unconditional: true });
    expect(catalog.get('추입')).toMatchObject({ category: 'aptitude', verified: true });
    expect(catalog.get('여름 우마무스메×')).toBeUndefined();
    expect(catalog.get('미제공')).toBeUndefined();
  });
  it('○ 없는 이름은 ○ 항목이 하나뿐일 때만 연결', () => {
    expect(catalog.get('가을 우마무스메')?.name).toBe('가을 우마무스메○');
    // 시계(우) 방향은 ○·◎ 둘이지만 ○는 하나 → 연결
    expect(catalog.get('시계(우) 방향')?.name).toBe('시계(우) 방향○');
    expect(catalog.names()).toContain('스피드');
  });
});

describe('텍스트·병합', () => {
  it('별 표기 형식', () => {
    expect(splitStars('가을 우마무스메○ 2')).toEqual({ name: '가을 우마무스메○', stars: 2 });
    expect(splitStars('터다지기 ★★★')).toEqual({ name: '터다지기', stars: 3 });
    expect(splitStars('스피드 3성')).toEqual({ name: '스피드', stars: 3 });
    expect(splitStars('파워★1')).toEqual({ name: '파워', stars: 1 });
    expect(splitStars('근성 2★')).toEqual({ name: '근성', stars: 2 });
    expect(splitStars('지능')).toEqual({ name: '지능', stars: null });
  });
  it('이름에 바로 붙은 별 수는 사전을 줄 때만 읽는다(D381)', () => {
    const read = (t: string) => parseFactorText(t, { catalog }).map((r) => [r.name, r.stars]);
    expect(read('풀 스로틀2\n중거리 직선○2\nS2000\n스피드3성')).toEqual([
      ['풀 스로틀', 2],
      ['중거리 직선○', 2],
      ['S2000', null],
      ['스피드', 3],
    ]);
    // 사진에서 읽은 글자의 끝 숫자는 잡음일 수 있다
    expect(splitStars('풀 스로틀2')).toEqual({ name: '풀 스로틀2', stars: null });
  });
  it('parseFactorText: 빈 줄 무시, 확인 전', () => {
    const rows = parseFactorText('스피드 3\n\n  \n잔디 ★★', { source: '수동' });
    expect(rows.map((r) => [r.name, r.stars, r.reviewed])).toEqual([
      ['스피드', 3, false],
      ['잔디', 2, false],
    ]);
  });
  it('이름 보정 후보: 정확 / 말미 기호', () => {
    expect(suggestFactorName({ name: '스피드', reviewed: true }, catalog)).toMatchObject({
      nameMethod: 'exact',
      reviewed: false,
    });
    expect(suggestFactorName({ name: '시계(우) 방향◎;', reviewed: false }, catalog)).toMatchObject({
      name: '시계(우) 방향◎',
      nameMethod: 'trimmed',
    });
    expect(suggestFactorName({ name: '없는인자', reviewed: false }, catalog).name).toBe('없는인자');
    expect(suggestFactorName({ name: '시계(우) 방향()', reviewed: false }, catalog).name).toBe(
      '시계(우) 방향○',
    );
    expect(suggestFactorName({ name: '시계(우) 방향 @', reviewed: false }, catalog).name).toBe(
      '시계(우) 방향◎',
    );
    expect(suggestFactorName({ name: '가을 우마무스메(_', reviewed: false }, catalog).name).toBe(
      '가을 우마무스메○',
    );
    expect(suggestFactorName({ name: '가을 우마므스메○', reviewed: false }, catalog)).toMatchObject(
      {
        name: '가을 우마무스메○',
        nameMethod: 'fuzzy',
      },
    );
    // 끝의 ○와 글자 하나를 함께 놓침(D168)
    expect(suggestFactorName({ name: '가을 우미무스메', reviewed: false }, catalog)).toMatchObject({
      name: '가을 우마무스메○',
      nameMethod: 'fuzzy',
    });
    expect(
      suggestFactorName({ name: '전혀 다른 글자', reviewed: false }, catalog).nameMethod,
    ).toBeUndefined();
  });
  it('mergeFactors: 같은 별은 합치고, 다른 별은 충돌', () => {
    const same = mergeFactors([f('스피드', 3), f('스피드 ', 3, { sources: ['u'] })], catalog);
    expect(same.duplicates).toBe(1);
    expect(same.factors[0]).toMatchObject({ stars: 3, reviewed: true, sources: ['t', 'u'] });
    const diff = mergeFactors([f('스피드', 3), f('스피드', 2)], catalog);
    expect(diff.factors[0]).toMatchObject({
      stars: null,
      conflict: true,
      reviewed: false,
      variants: [3, 2],
    });
    expect(
      mergeFactors([f('스피드', 3), f('스피드', 3, { reviewed: false })], catalog).factors[0]!
        .reviewed,
    ).toBe(false);
  });
});

describe('분류·판정', () => {
  it('적성 인자: 목표와 일치/비유효/미확인', () => {
    expect(aptitudeFit('잔디', ctx)).toMatchObject({ valid: true, unknown: false });
    expect(aptitudeFit('더트', ctx).valid).toBe(false);
    expect(aptitudeFit('중거리', ctx).valid).toBe(true);
    expect(aptitudeFit('선행', ctx).valid).toBe(true);
    expect(aptitudeFit('추입', ctx).valid).toBe(false);
    expect(aptitudeFit('잔디', NO_GOAL_CONTEXT)).toMatchObject({ unknown: true });
    expect(describeRowReason(aptitudeFit('더트', ctx).reason)).toBe(
      '선택 마장: 잔디 · 더트 비유효',
    );
  });
  it('확인 전·별 없음·충돌은 판정하지 않는다', () => {
    expect(classifyFactor(f('스피드', 3, { reviewed: false }), catalog, ctx).status).toBe(
      'pending',
    );
    expect(classifyFactor(f('스피드', null), catalog, ctx).status).toBe('pending');
    expect(classifyFactor(f('스피드', 3, { conflict: true }), catalog, ctx).status).toBe('pending');
  });
  it('청인자 유효, 스킬 조건 판정, 유전자, 각성 힌트, 미분류', () => {
    expect(classifyFactor(f('스피드', 3), catalog, ctx)).toMatchObject({
      category: 'stat',
      status: 'valid',
    });
    expect(classifyFactor(f('시계(우) 방향○', 1), catalog, ctx).status).toBe('valid');
    expect(classifyFactor(f('직선 주파', 1), catalog, ctx).status).toBe('pending');
    expect(classifyFactor(f('잔디 유전자', 1), catalog, ctx).status).toBe('pending');
    // 각성: 힌트 스킬 조건이 맞아도 효과 미검증이면 확인 필요(현행과 같음)
    expect(classifyFactor(f('가을 각성', 1), catalog, ctx)).toMatchObject({
      status: 'pending',
      courseFit: { valid: true },
    });
    const u = classifyFactor(f('없는 인자', 1), catalog, ctx);
    expect(u).toMatchObject({ category: 'unclassified', status: 'pending' });
    // 사용자 분류
    expect(classifyFactor(f('없는 인자', 1, { category: 'other' }), catalog, ctx).reason.code).toBe(
      'custom',
    );
    // 사진 색 후보가 사전 분류보다 우선
    expect(
      classifyFactor(f('없는 인자', 2, { colorCategory: 'aptitude' }), catalog, ctx).category,
    ).toBe('aptitude');
  });
  it('불일치 사유에 조건 항목의 현재 값을 붙인다', () => {
    const dirt: FactorContext = {
      ...ctx,
      race: { ...ctx.race!, ground: 2, season: 1 },
      judge: () => ({ verdict: 'ng', reason: 'mismatch', matches: 0, unknownKeys: [] }),
    };
    const r = classifyFactor(f('시계(우) 방향○', 1), catalog, dirt);
    expect(r.status).toBe('mismatch');
    expect(describeRowReason(r.reason)).toBe('마장 또는 각질 조건 불일치 · 선택 마장: 더트');
  });
});

describe('개체 판정', () => {
  const criteria = { minSkills: 1, minHidden: 0, required: [] };
  it('모두 유효·완료면 통과', () => {
    const e = evaluateIndividual(
      {
        id: 'a',
        name: 'A',
        complete: true,
        factors: [f('스피드', 3), f('잔디', 2), f('시계(우) 방향○', 2)],
      },
      { catalog, ctx, criteria },
    );
    expect(e.status).toBe('pass');
    expect(e.summary.stat).toEqual({ types: 1, stars: 3, unknownStars: 0 });
    expect(e.reasons.map(describeReason)).toEqual(['저장한 기준을 모두 채웠어요']);
  });
  it('미완료·확인 필요·예상 조건·목표 없음은 확인 필요', () => {
    const base = { id: 'a', name: 'A', factors: [f('스피드', 3), f('시계(우) 방향○', 2)] };
    expect(
      evaluateIndividual({ ...base, complete: false }, { catalog, ctx, criteria }).status,
    ).toBe('pending');
    const est = { ...ctx, race: { ...ctx.race!, status: 'estimated' as const } };
    expect(
      evaluateIndividual({ ...base, complete: true }, { catalog, ctx: est, criteria }).status,
    ).toBe('pending');
    const none = evaluateIndividual(
      { ...base, complete: true },
      { catalog, ctx: NO_GOAL_CONTEXT, criteria },
    );
    expect(none.status).toBe('pending');
    expect(none.reasons.some((r) => r.code === 'no-goal')).toBe(true);
    const empty = evaluateIndividual(
      { ...base, complete: true, factors: [] },
      { catalog, ctx, criteria },
    );
    expect(empty.reasons.map((r) => r.code)).toContain('empty');
  });
  it('사용자가 확인할 인자와, 확인했지만 유효한지 알 수 없는 인자를 나눠 적는다(D505)', () => {
    const say = (factors: FactorEntry[], over: Partial<typeof criteria> = {}, complete = true) =>
      evaluateIndividual(
        { id: 'a', name: 'A', complete, factors },
        { catalog, ctx, criteria: { ...criteria, minSkills: 0, ...over } },
      );
    // 이름과 별을 모두 확인했다: 발동 조건(직선 주파)과 효과(잔디 유전자)를 모를 뿐이다
    const settled = [f('스피드', 3), f('직선 주파', 2), f('잔디 유전자', 1)];
    const done = say(settled);
    expect(done).toMatchObject({ status: 'pending', counts: { valid: 1, pending: 2 } });
    expect(done.reasons.map(describeReason)).toEqual([
      '유효한지 미리 알 수 없는 인자가 2종 있어요',
    ]);
    // 확인 전, 별 모름, 엇갈림, 미분류는 그대로 확인할 인자다
    const todo = [
      f('파워', 1, { reviewed: false }),
      f('근성', null),
      f('지능', 2, { conflict: true }),
      f('없는 인자', 1),
    ];
    expect(say(todo).reasons.map(describeReason)).toEqual(['확인할 인자가 4종 있어요']);
    expect(say([...settled, ...todo]).reasons.map(describeReason)).toEqual([
      '확인할 인자가 4종 있어요. 유효한지 미리 알 수 없는 인자도 2종 있어요',
    ]);
    // 최소 유효 스킬의 덧붙임도 같은 기준이다
    const min = (factors: FactorEntry[], complete = true) =>
      describeReason(say(factors, { minSkills: 1 }, complete).reasons[0]!);
    expect(min(settled)).toBe(
      '유효 스킬 0종, 기준은 1종이에요. 유효한지 미리 알 수 없는 인자가 있어요',
    );
    expect(min([f('직선 주파', 2, { reviewed: false })])).toBe(
      '유효 스킬 0종, 기준은 1종이에요. 확인할 인자가 있어요',
    );
    // 줄은 다 확인했고 전체 목록만 확인 전이면, 없는 '확인할 인자'를 찾게 하지 않는다
    expect(min([f('스피드', 3)], false)).toBe(
      '유효 스킬 0종, 기준은 1종이에요. 빠진 인자가 있을 수 있어요',
    );
  });
  it('적인자로 잘못 분류한 스킬은 확인했어도 고칠 인자로 센다. 판정과 사유는 그대로다(D505)', () => {
    const e = evaluateIndividual(
      {
        id: 'a',
        name: 'A',
        complete: true,
        factors: [f('직선 주파', 2, { category: 'aptitude' })],
      },
      { catalog, ctx, criteria: { ...criteria, minSkills: 0 } },
    );
    expect(e.rows[0]).toMatchObject({
      status: 'pending',
      reason: { code: 'skill' },
      courseFit: { reason: { code: 'aptitude-name' } },
    });
    expect(e.reasons.map(describeReason)).toEqual(['확인할 인자가 1종 있어요']);
  });
  it('최소 스킬 미달·조건 인자', () => {
    const e = evaluateIndividual(
      { id: 'a', name: 'A', complete: true, factors: [f('스피드', 3), f('잔디', 1)] },
      {
        catalog,
        ctx,
        criteria: { minSkills: 2, minHidden: 0, required: [{ name: '잔디', stars: 2 }] },
      },
    );
    expect(e.status).toBe('fail');
    expect(e.reasons.map(describeReason)).toEqual([
      '유효 스킬 0종, 기준은 2종이에요',
      '조건 인자 잔디: 별이 모자라요',
    ]);
    const missing = evaluateIndividual(
      { id: 'a', name: 'A', complete: true, factors: [f('스피드', 3)] },
      {
        catalog,
        ctx,
        criteria: { minSkills: 0, minHidden: 0, required: [{ name: '연전연승', stars: 1 }] },
      },
    );
    expect(describeReason(missing.reasons[0]!)).toBe('조건 인자 연전연승 1★ 이상이 없어요');
  });
  it('비교: 모두 공통 → 일부 → 단독', () => {
    const ev = (id: string, names: string[]) =>
      evaluateIndividual(
        { id, name: id, complete: true, factors: names.map((n) => f(n, 1)) },
        { catalog, ctx, criteria },
      );
    const rows = compareIndividuals([
      ev('a', ['스피드', '잔디', '파워']),
      ev('b', ['스피드', '잔디']),
      ev('c', ['스피드', '근성']),
    ]);
    expect(rows.map((r) => [r.name, r.group])).toEqual([
      ['스피드', 'all'],
      ['잔디', 'some'],
      ['근성', 'single'],
      ['파워', 'single'],
    ]);
    expect(rows[0]!.values.b!.stars).toBe(1);
  });
});

describe('목표 적합 점수', () => {
  const val = (
    skillId: string,
    score: number,
    category: SkillValuation['category'] = 'speed',
  ): SkillValuation =>
    ({
      skillId,
      judgement: { verdict: 'ok', reason: 'static-match', matches: 1, unknownKeys: [] },
      suitable: true,
      category,
      lateAccel: false,
      recoveryPct: 0,
      value: score,
      source: 'h',
      confidence: 'estimated',
      weight: 1,
      score,
      grade: 'core',
      obtainable: true,
      rank: 1,
      zones: [],
      reasons: [],
    }) as SkillValuation;
  const vals = [
    val('200011', 1.0),
    val('200012', 0.6),
    val('200192', 0.8, 'acceleration'),
    val('900011', 1.2),
  ];
  const profile = {
    skills: vals,
    index: Object.fromEntries(vals.map((v, i) => [v.skillId, i])),
    balance: [
      {
        kind: 'diminishing',
        id: 'speed',
        enabled: true,
        category: 'speed',
        softCap: 1,
        decay: 0.5,
      },
    ],
    statProfile: {
      weights: { speed: 0.4, stamina: 0.2, power: 0.2, guts: 0.1, wit: 0.1 },
      order: ['speed', 'stamina', 'power', 'guts', 'wit'],
    },
    race: { ground: 1 },
    course: { distanceType: 'middle' },
    goal: { pace: '2' },
  } as unknown as GoalProfile;
  const rows = (fs: FactorEntry[]) => fs.map((x) => classifyFactor(x, catalog, ctx));

  it('fill: 기준에서 90%, 0이면 0', () => {
    expect(fillOf(3, 3)).toBeCloseTo(0.9, 6);
    expect(fillOf(0, 3)).toBe(0);
    expect(fillOf(3, 0)).toBe(0);
  });
  it('분야별 점수와 기여, 빠진 적성', () => {
    const s = goalScore(
      rows([
        f('스피드', 3),
        f('잔디', 3),
        f('시계(우) 방향◎', 3),
        f('슈팅 스타', 3),
        f('URA 시나리오', 2),
      ]),
      profile,
      catalog,
    );
    expect(s.parts.stats.raw).toBe(3);
    expect(s.parts.aptitude.raw).toBe(3);
    expect(s.parts.skills.raw).toBe(1);
    expect(s.parts.unique.raw).toBeGreaterThan(1.2);
    expect(s.missingAptitudes).toEqual(['distance', 'style']);
    expect(s.score).toBeGreaterThan(0);
    expect(s.score).toBeLessThanOrEqual(100);
    expect(s.contributions.find((c) => c.factor === '시계(우) 방향◎')?.skillId).toBe('200011');
  });
  it('별 없음·충돌은 넣지 않고, 같은 분야 스킬은 체감', () => {
    expect(goalScore(rows([f('스피드', null)]), profile, catalog).score).toBe(0);
    const two = goalScore(rows([f('시계(우) 방향◎', 3), f('시계(우) 방향○', 3)]), profile, catalog);
    expect(two.parts.skills.raw).toBeCloseTo(1 + 0.6 * 0.5, 6);
  });
  it('고르게 갖춘 개체가 한 분야만 높은 개체보다 높다', () => {
    const lopsided = goalScore(
      rows([
        f('시계(우) 방향◎', 3),
        f('시계(우) 방향○', 3),
        f('가을 우마무스메○', 3),
        f('아리마 기념', 3),
      ]),
      profile,
      catalog,
    );
    const balanced = goalScore(
      rows([f('시계(우) 방향◎', 2), f('스피드', 2), f('잔디', 2), f('슈팅 스타', 2)]),
      profile,
      catalog,
    );
    expect(balanced.score).toBeGreaterThan(lopsided.score);
  });
});

describe('도감 정보 문장', () => {
  it('효과 종류별 문장, 힌트 스킬, 없으면 빈 문자열', async () => {
    const { describeFactorEffect } = await import('./index.ts');
    expect(describeFactorEffect(catalog.get('잔디 유전자'))).toBe('효과 미검증');
    expect(
      describeFactorEffect({ category: 'gene', effectKind: 'aptitude', aptitude: '잔디' }),
    ).toBe('잔디 적성 상승 · 한섭 발동 확률 미검증');
    expect(describeFactorEffect({ category: 'hidden', effectKind: 'randomStats' })).toMatch(
      /무작위/,
    );
    expect(describeFactorEffect(catalog.get('가을 각성'))).toBe('가을 우마무스메○ 스킬 힌트');
    expect(describeFactorEffect(catalog.get('스피드'))).toBe('');
    expect(describeFactorEffect(undefined)).toBe('');
  });
});
