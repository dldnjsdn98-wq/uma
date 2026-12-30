import { describe, expect, it } from 'vitest';
import type { Competition } from '@uma/schema/data';
import type { BalanceRule, Goal } from '@uma/schema/goal';
import {
  addGoal,
  applySetActive,
  competitionDay,
  createGoal,
  evictedGoals,
  MAX_GOALS,
  otherUpcoming,
  runnerOptions,
  sameTarget,
  setBalanceRule,
  setSkillMark,
  setSkillRequired,
  setSkillWeight,
} from './model.ts';
import { goalStore, type GoalState } from './store.ts';

const T = '2026-12-10T00:00:00.000Z';
const cm = (id: string) => ({ kind: 'competition' as const, competitionId: id });
const empty = (): GoalState => goalStore.defaults();

describe('목표 목록', () => {
  it('createGoal: 이름 정리, 필수 중복 제거, 저장 스키마 통과', () => {
    const g = createGoal(
      { name: '  12월 챔미 ', target: cm('cm39'), pace: '2', required: ['1', '1'] },
      T,
    );
    expect(g.name).toBe('12월 챔미');
    expect(g.adjustments.required).toEqual(['1']);
    expect(goalStore.schema.safeParse({ activeId: g.id, goals: [g] }).success).toBe(true);
  });

  it('createGoal: 고른 가치 평가 방식을 저장하고, 없으면 자동', () => {
    const input = { name: 'g', target: cm('cm39'), pace: '2' as const };
    expect(createGoal({ ...input, valuator: 'heuristic' }, T).valuator).toBe('heuristic');
    expect(createGoal(input, T).valuator).toBe('auto');
  });

  it('evictedGoals: 상한으로 밀려난 목표를 알려 준다(알림용)', () => {
    let s = empty();
    for (let i = 0; i < MAX_GOALS; i++)
      s = addGoal(s, createGoal({ name: `g${i}`, target: cm(`c${i}`), pace: '2' }, T));
    const before = s.goals;
    const next = addGoal(s, createGoal({ name: 'new', target: cm('new'), pace: '2' }, T));
    const gone = evictedGoals(before, new Set(next.goals.map((g) => g.id)));
    expect(gone).toHaveLength(1);
    expect(next.goals.some((g) => g.id === gone[0]!.id)).toBe(false);
    expect(evictedGoals(next.goals, new Set(next.goals.map((g) => g.id)))).toEqual([]);
  });

  it('addGoal은 현재 목표로 만들고, 상한을 넘으면 가장 오래된 목표를 뺀다', () => {
    let s = empty();
    for (let i = 0; i < MAX_GOALS + 2; i++)
      s = addGoal(s, {
        ...createGoal({ name: `g${i}`, target: cm(`c${i}`), pace: '2' }, T),
        updatedAt: `2026-12-${String(i + 1).padStart(2, '0')}`,
      });
    expect(s.goals).toHaveLength(MAX_GOALS);
    expect(s.goals.map((g) => g.name)).not.toContain('g0');
    expect(s.activeId).toBe(s.goals.at(-1)!.id);
  });

  it('sameTarget', () => {
    expect(sameTarget(cm('a'), cm('a'))).toBe(true);
    expect(sameTarget(cm('a'), cm('b'))).toBe(false);
    expect(
      sameTarget({ kind: 'race', courseKey: '1', season: 0, weather: 0, condition: 0 }, cm('a')),
    ).toBe(false);
  });
});

describe('goal.setActive({ race })', () => {
  const defaults = { name: '새 목표', pace: '2' as const };

  it('같은 대상이 없으면 새로 만들고 전환', () => {
    const s = applySetActive(empty(), { race: cm('cm40'), required: ['10'] }, defaults, T);
    expect(s.goals).toHaveLength(1);
    expect(s.goals[0]).toMatchObject({ name: '새 목표', pace: '2', target: cm('cm40') });
    expect(s.goals[0]!.adjustments.required).toEqual(['10']);
    expect(s.activeId).toBe(s.goals[0]!.id);
  });

  it('같은 대상이 있으면 전환하고 공략 필수 스킬을 더한다(제외에서 빠짐)', () => {
    let s = applySetActive(empty(), { race: cm('cm40') }, defaults, T);
    const id = s.goals[0]!.id;
    s = {
      ...s,
      goals: [{ ...s.goals[0]!, adjustments: { required: ['1'], excluded: ['2'], weights: {} } }],
    };
    s = addGoal(s, createGoal({ name: 'other', target: cm('x'), pace: '2' }, T));
    s = applySetActive(s, { race: cm('cm40'), required: ['2', '1'] }, defaults, T);
    expect(s.activeId).toBe(id);
    expect(s.goals).toHaveLength(2);
    expect(s.goals[0]!.adjustments).toMatchObject({ required: ['1', '2'], excluded: [] });
  });

  it('각질을 주면 각질까지 같은 목표만 재사용', () => {
    let s = applySetActive(empty(), { race: cm('cm40'), pace: '2' }, defaults, T);
    s = applySetActive(s, { race: cm('cm40'), pace: '4' }, defaults, T);
    expect(s.goals.map((g) => g.pace)).toEqual(['2', '4']);
  });

  it('주자를 주면 새 목표에 주자를 넣는다', () => {
    const s = applySetActive(empty(), { race: cm('cm40'), runnerCardId: '100101' }, defaults, T);
    expect(s.goals[0]!.runnerCardId).toBe('100101');
  });

  it('주자: 같은 주자 목표 → 주자 미정 목표(주자를 채움) 순, 다른 주자 목표만 있으면 새로 만든다', () => {
    let s = applySetActive(empty(), { race: cm('cm40'), pace: '2' }, defaults, T);
    const open = s.goals[0]!.id;
    s = applySetActive(s, { race: cm('cm40'), pace: '2', runnerCardId: 'a1' }, defaults, T);
    expect(s.goals).toHaveLength(1);
    expect(s.activeId).toBe(open);
    expect(s.goals[0]!.runnerCardId).toBe('a1');
    s = applySetActive(s, { race: cm('cm40'), pace: '2', runnerCardId: 'b2' }, defaults, T);
    expect(s.goals.map((g) => g.runnerCardId)).toEqual(['a1', 'b2']);
    const b = s.activeId;
    s = applySetActive(s, { race: cm('cm40'), pace: '2', runnerCardId: 'a1' }, defaults, T);
    expect(s.activeId).toBe(open);
    s = applySetActive(s, { race: cm('cm40'), pace: '2', runnerCardId: 'b2' }, defaults, T);
    expect(s.activeId).toBe(b);
    expect(s.goals).toHaveLength(2);
  });

  it('공략을 주면 새 목표와 있던 목표 모두 그 공략을 쓰고, 안 주면 고른 공략을 남긴다', () => {
    let s = applySetActive(empty(), { race: cm('cm40'), guideKey: 'cm40/a' }, defaults, T);
    expect(s.goals[0]!.guideKey).toBe('cm40/a');
    s = applySetActive(s, { race: cm('cm40'), guideKey: 'cm40/b' }, defaults, T);
    expect(s.goals.map((g) => g.guideKey)).toEqual(['cm40/b']);
    s = applySetActive(s, { race: cm('cm40') }, defaults, T);
    expect(s.goals.map((g) => g.guideKey)).toEqual(['cm40/b']);
  });

  it('주자를 주지 않으면 주자와 상관없이 같은 대상 목표를 쓰고 주자를 바꾸지 않는다', () => {
    let s = applySetActive(empty(), { race: cm('cm40'), runnerCardId: 'a1' }, defaults, T);
    s = applySetActive(s, { race: cm('cm40') }, defaults, T);
    expect(s.goals).toHaveLength(1);
    expect(s.goals[0]!.runnerCardId).toBe('a1');
  });
});

describe('스킬 조정·균형 규칙', () => {
  const g: Goal = createGoal({ name: 'a', target: cm('a'), pace: '2' }, T);

  it('필수·제외는 서로 배타', () => {
    const r = setSkillMark(g, '5', 'required');
    expect(r.adjustments).toMatchObject({ required: ['5'], excluded: [] });
    const e = setSkillMark(r, '5', 'excluded');
    expect(e.adjustments).toMatchObject({ required: [], excluded: ['5'] });
    expect(setSkillMark(e, '5', null).adjustments).toMatchObject({ required: [], excluded: [] });
  });

  it('가중치: 1은 지우고 0~3으로 자른다', () => {
    expect(setSkillWeight(g, '5', 2).adjustments.weights).toEqual({ '5': 2 });
    expect(setSkillWeight(setSkillWeight(g, '5', 2), '5', 1).adjustments.weights).toEqual({});
    expect(setSkillWeight(g, '5', 9).adjustments.weights['5']).toBe(3);
  });

  it('균형 규칙을 고치면 프리셋을 복사해 저장', () => {
    const recovery: BalanceRule = { kind: 'recovery', id: 'recovery', enabled: true, minPct: 3 };
    const accel: BalanceRule = {
      kind: 'acceleration',
      id: 'acceleration',
      enabled: true,
      minCount: 1,
    };
    const next = setBalanceRule(g, [recovery, accel], { ...recovery, minPct: 6 });
    expect(next.balance).toEqual([{ ...recovery, minPct: 6 }, accel]);
  });
});

describe('sameTarget(필드 비교)', () => {
  it('직접 입력: 키 순서·금지 목록 순서와 무관', () => {
    const a = {
      kind: 'custom' as const,
      ground: 1,
      distance: 2000,
      trackId: 0,
      turn: 0,
      season: 0,
      weather: 0,
      condition: 0,
      banned: ['x', 'y'],
    };
    const b = {
      banned: ['y', 'x'],
      condition: 0,
      weather: 0,
      season: 0,
      turn: 0,
      trackId: 0,
      distance: 2000,
      ground: 1,
      kind: 'custom' as const,
    };
    expect(sameTarget(a, b)).toBe(true);
    expect(sameTarget(a, { ...b, distance: 2400 })).toBe(false);
  });
});

describe('runnerOptions(최종 주자 후보)', () => {
  const card = (id: string, label: string, released = true) => ({
    id,
    nameJa: `${label}JA`,
    titleJa: 't',
    display: { label },
    released,
  });
  const cards = [
    card('100101', '나', true),
    card('100201', '가', true),
    card('100301', '다', false),
  ];
  const catalog = {
    visibleCards: ({ includeUpcoming }: { includeUpcoming: boolean }) =>
      cards.filter((c) => includeUpcoming || c.released) as never[],
    card: (id: string | number) => cards.find((c) => c.id === String(id)) as never,
  };

  it('보유 먼저, 그다음 이름순', () => {
    const r = runnerOptions(catalog, (id) => id === '100101', false, null);
    expect(r.map((o) => [o.id, o.owned])).toEqual([
      ['100101', true],
      ['100201', false],
    ]);
    expect(r[0]!.keywords).toContain('나JA');
  });

  it('미출시는 설정을 따르되, 이미 고른 카드는 목록에 둔다', () => {
    expect(runnerOptions(catalog, () => false, true, null).map((o) => o.id)).toContain('100301');
    expect(runnerOptions(catalog, () => false, false, '100301').map((o) => o.id)).toContain(
      '100301',
    );
  });
});

describe('setSkillRequired(intent goal.setSkillRequired, SKL-03)', () => {
  const base = createGoal(
    { name: '목표', target: { kind: 'competition', competitionId: 'cm39' }, pace: '2' },
    '2026-12-11T00:00:00.000Z',
  );
  const g = { ...base, adjustments: { required: ['1'], excluded: ['2'], weights: { '2': 2 } } };

  it('켜면 필수에 넣고 제외에서 뺀다', () => {
    const r = setSkillRequired(g, '2', true);
    expect(r.adjustments.required).toEqual(['1', '2']);
    expect(r.adjustments.excluded).toEqual([]);
    // 같은 요청을 두 번 보내도 그대로(토글이 아니다)
    expect(setSkillRequired(r, '2', true).adjustments.required).toEqual(['1', '2']);
  });

  it('끄면 필수에서만 뺀다(제외·가중치 그대로)', () => {
    const r = setSkillRequired(g, '1', false);
    expect(r.adjustments).toEqual({ required: [], excluded: ['2'], weights: { '2': 2 } });
    expect(setSkillRequired(g, '3', false)).toBe(g);
  });
});

describe('새 목표에서 고를 대회', () => {
  const cmp = (id: string, start: string, end: string) =>
    ({ id, dates: { krDate: start, krEstimated: null, jpDate: null }, endKr: end }) as Competition;
  const past = cmp('past', '2026-11-13', '2026-11-19');
  const now = cmp('now', '2026-12-28', '2026-12-30');
  const jan = cmp('jan', '2027-01-11', '2027-01-17');
  const feb = cmp('feb', '2027-02-11', '2027-02-17');
  const today = '2026-12-30';

  it('고른 대회와 끝난 대회를 빼고 가까운 것부터 보인다. 마지막 날은 아직 진행 중이다', () => {
    const list = [feb, past, jan, now];
    expect(otherUpcoming(list, today, 'jan').map((c) => c.id)).toEqual(['now', 'feb']);
    expect(otherUpcoming(list, '2026-12-31', undefined).map((c) => c.id)).toEqual(['jan', 'feb']);
  });

  it('날짜를 뜻으로 바꾼다', () => {
    expect(competitionDay(past, today)).toEqual({ kind: 'ended' });
    expect(competitionDay(now, today)).toEqual({ kind: 'until', date: '2026-12-30' });
    expect(competitionDay(jan, today)).toEqual({ kind: 'from', date: '2027-01-11' });
  });
});
