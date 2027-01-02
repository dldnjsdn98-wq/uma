/** B19: 육성 스냅숏 ↔ 사용자가 고친 값. 이름은 합성이다 */
import { describe, expect, it } from 'vitest';
import type { TrainingBudgetSnapshot } from '@uma/schema';
import {
  addSkill,
  applyImport,
  parseBackup,
  removeRow,
  resetState,
  toBackupJson,
} from './model.ts';
import { chooseSkill, mergeReads, type SkillInfo } from './model.ts';
import { budgetStore, type BudgetState } from './store.ts';
import {
  applySnapshot,
  editRow,
  effectiveDiscount,
  inRun,
  pointsInfo,
  setPoints,
} from './sync-model.ts';

const S: Record<string, SkillInfo> = {
  '10': { id: '10', name: '직선 가속', cost: 160, rarity: 1, inherited: false },
  '11': { id: '11', name: '금색 스킬', cost: 240, rarity: 2, inherited: false },
  '12': { id: '12', name: '계승 고유', cost: 200, rarity: 1, inherited: true },
  '13': { id: '13', name: '본체 고유', cost: null, rarity: 3, inherited: false },
  '14': {
    id: '14',
    name: '진화 스킬',
    cost: null,
    rarity: 6,
    inherited: false,
    evolvesFrom: { skillId: '11' },
  },
};
const lookup = (id: string) => S[id];
const empty = (): BudgetState => budgetStore.defaults();
const hint = (skillId: string, hintLv: number, screenCost: number | null = null) => ({
  skillId,
  hintLv,
  screenCost,
});
const snap = (o: Partial<TrainingBudgetSnapshot> = {}): TrainingBudgetSnapshot => ({
  version: 1,
  activeId: 'run-1',
  generation: 1,
  revision: 1,
  turn: 31,
  observedAt: 1000,
  ptState: 'confirmed',
  points: 500,
  candidatesState: 'ready',
  hints: [hint('10', 3)],
  owned: [],
  discount: null,
  ...o,
});
const apply = (s: BudgetState, o: Partial<TrainingBudgetSnapshot> = {}) =>
  applySnapshot(s, snap(o), lookup);
const rowOf = (s: BudgetState, id: string) => s.rows.find((r) => r.skillId === id);

describe('applySnapshot', () => {
  it('힌트·Lv0 후보·습득을 넣고, 모르는 것과 본체 고유는 넣지 않는다', () => {
    const s = apply(empty(), {
      hints: [hint('10', 0, 160), hint('11', 2), hint('99', 1)],
      owned: ['12', '13', '14'],
    });
    expect(s.rows.map((r) => [r.skillId, r.hintLv, r.screenCost, r.owned, r.required])).toEqual([
      ['10', 0, 160, false, false],
      ['11', 2, null, false, true],
      ['12', null, null, true, false],
      // 진화는 살 수 없지만 진화 전 스킬을 다시 권하지 않는 데 필요하다
      ['14', null, null, true, false],
    ]);
    expect(budgetStore.schema.safeParse(s).success).toBe(true);
  });

  it('힌트 Lv이 내려가고 습득이 풀린 것, 사라진 힌트를 따라간다', () => {
    const a = apply(empty(), { hints: [hint('10', 3), hint('11', 1)], owned: ['12'] });
    const b = apply(a, { hints: [hint('10', 1), hint('12', 2)], owned: [] });
    expect(b.rows.map((r) => [r.skillId, r.hintLv, r.owned])).toEqual([
      ['10', 1, false],
      ['12', 2, false],
    ]);
    // 같은 답이면 저장할 것이 없다
    expect(apply(b, { hints: [hint('10', 1), hint('12', 2)], owned: [] })).toBe(b);
  });

  it('Pt가 줄어든 것만으로 샀다고 보지 않는다(고르는 중의 잔액)', () => {
    const a = apply(empty());
    const b = apply(a, { points: 388 });
    expect(b.points).toBe(388);
    expect(rowOf(b, '10')).toMatchObject({ owned: false });
  });

  it('직접 고친 칸만 지키고 나머지는 따라간다', () => {
    const a = apply(empty(), { hints: [hint('10', 3), hint('11', 1)] });
    const key = rowOf(a, '10')!.key;
    const b = apply(editRow(a, key, { hintLv: 5 }), { hints: [], owned: ['10'] });
    expect(rowOf(b, '10')).toMatchObject({ hintLv: 5, owned: true });
    // 직접 푼 습득은 육성이 다시 켜지 않는다
    const c = apply(editRow(b, key, { owned: false }), { hints: [], owned: ['10'] });
    expect(rowOf(c, '10')).toMatchObject({ owned: false });
    // 직접 적은 비용을 지우면 다시 계산한다
    const d = editRow(editRow(a, key, { cost: 90 }), key, { cost: null });
    expect(rowOf(d, '10')).toMatchObject({ cost: null, locked: [] });
    // 우선 구매를 직접 정한 행은 힌트가 사라져도 남는다
    const gold = editRow(a, rowOf(a, '11')!.key, { required: false, requiredByUser: true });
    expect(rowOf(apply(gold, { hints: [] }), '11')).toBeTruthy();
  });

  it('지운 후보는 다시 넣지 않는다. Lv0으로 보이는 후보와 다르다. 그 뒤에 배우면 넣는다', () => {
    const a = apply(empty(), { hints: [hint('10', 0, 160), hint('11', 1)] });
    const b = apply(removeRow(a, rowOf(a, '11')!.key), {
      hints: [hint('10', 0, 160), hint('11', 2)],
    });
    expect(b.rows.map((r) => r.skillId)).toEqual(['10']);
    expect(rowOf(apply(b, { hints: [], owned: ['11'] }), '11')).toMatchObject({ owned: true });
    // 직접 다시 넣으면 지운 것을 잊는다
    expect(addSkill(b, S['11']!)!.removed).toEqual([]);
  });

  it('확인하지 않은 사진 행은 육성의 확인된 값으로, 확인한 사진 행은 그대로', () => {
    const read = {
      skillId: '10',
      options: ['10'],
      name: '직선 가속',
      hintLv: 1,
      screenCost: 144,
      raw: '',
      line: 0,
    };
    const photo = mergeReads(empty(), [read], 'photo', lookup).state;
    expect(rowOf(apply(photo), '10')).toMatchObject({ hintLv: 3, cost: null, reviewed: true });
    const checked = editRow(photo, photo.rows[0]!.key, { reviewed: true });
    expect(rowOf(apply(checked), '10')).toMatchObject({ hintLv: 1, cost: 144 });
  });

  it('다른 스킬로 바꾼 행은 지우지 않고, 원래 스킬은 새 행으로 들어온다', () => {
    const a = apply(empty());
    const b = apply(chooseSkill(a, a.rows[0]!.key, S['12']!));
    expect(b.rows.map((r) => r.skillId)).toEqual(['12', '10']);
    expect(new Set(b.rows.map((r) => r.key)).size).toBe(2);
  });
});

describe('육성마다 따로', () => {
  it('육성을 바꾸면 앞 육성의 Pt·후보·잠금을 넣어 두고, 돌아오면 꺼낸다', () => {
    const a = setPoints(apply(empty()), 777);
    const b = apply(a, { activeId: 'run-2', points: 120, hints: [hint('11', 1)] });
    expect(b).toMatchObject({ points: 120, rows: [{ skillId: '11' }] });
    expect(b.pointsLocked).toBeUndefined();
    const c = apply(b, { points: 510 });
    expect(c).toMatchObject({ points: 777, pointsLocked: true, link: { points: 510 } });
    expect(c.rows.map((r) => r.skillId)).toEqual(['10']);
    expect(Object.keys(c.plans ?? {})).toEqual(['run-2']);
  });

  it('처음 이을 때 어느 육성의 것인지 모르는 옛 Pt와 옛 힌트는 버리고 직접 넣은 후보는 둔다', () => {
    const old = applyImport(
      addSkill({ ...empty(), points: 5676 }, S['12']!)!,
      { hints: [{ skillId: '11', hintLv: 3 }] },
      lookup,
    ).state;
    const s = apply(old, { ptState: 'pending', points: null });
    expect(s.rows.map((r) => r.skillId)).toEqual(['12', '10']);
    expect(pointsInfo(s, 'run-1')).toEqual({ state: 'pending', points: null });
  });

  it('연 육성이 없으면 보던 계획을 그대로 둔다', () => {
    const a = apply(empty());
    expect(apply(a, { activeId: null, ptState: 'unlinked', points: null, hints: [] })).toBe(a);
  });

  it('넣어 두는 계획은 여덟 개까지', () => {
    let s = empty();
    for (let i = 0; i < 12; i++) s = apply(s, { activeId: `r${i}` });
    expect(Object.keys(s.plans!)).toEqual(['r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10']);
  });
});

describe('보유 Pt의 다섯 상태', () => {
  it('미연동 · 대기 · 늦음 · 확인(0 포함) · 직접', () => {
    expect(pointsInfo(empty(), null)).toEqual({ state: 'unlinked', points: null });
    const of = (o: Partial<TrainingBudgetSnapshot>, live: string | null = 'run-1') =>
      pointsInfo(apply(empty(), o), live);
    expect(of({ ptState: 'pending', points: null })).toEqual({ state: 'pending', points: null });
    expect(of({ ptState: 'stale', points: 305 })).toEqual({ state: 'stale', points: 305 });
    expect(of({ points: 0 })).toEqual({ state: 'confirmed', points: 0 });
    // 저장된 값은 이번에 다시 읽기 전까지 늦은 값이다
    expect(of({ points: 0 }, null)).toEqual({ state: 'stale', points: 0 });
    const typed = setPoints(apply(empty()), 0);
    expect(pointsInfo(typed, 'run-1')).toEqual({ state: 'manual', points: 0 });
    expect(pointsInfo(setPoints(typed, null), 'run-1')).toEqual({
      state: 'confirmed',
      points: 500,
    });
    // 잠금이 없던 옛 기록의 Pt
    expect(pointsInfo({ ...empty(), points: 900 }, null)).toEqual({ state: 'manual', points: 900 });
  });

  it('상태 할인: 직접 고른 것이 먼저, 없으면 화면 비용으로 안 것', () => {
    const s = apply(empty(), { discount: 10 });
    expect(effectiveDiscount(s)).toBe(10);
    expect(effectiveDiscount({ ...s, discountByUser: true })).toBe(0);
    expect(effectiveDiscount({ ...s, discount: 4 })).toBe(4);
  });
});

describe('기존 길과 저장', () => {
  it('importCandidates: 육성에서 온 행은 내려간 Lv도 따르고, 직접 고친 칸은 둔다', () => {
    const send = (s: BudgetState, hintLv: number, o: object = {}) =>
      applyImport(s, { hints: [{ skillId: '10', hintLv }], ...o }, lookup).state;
    const a = send(empty(), 3);
    expect(rowOf(send(a, 1), '10')).toMatchObject({ hintLv: 1 });
    const locked = editRow(a, a.rows[0]!.key, { hintLv: 4 });
    expect(rowOf(send(locked, 1), '10')).toMatchObject({ hintLv: 4 });
    // 새 육성으로 비우는데 Pt가 없으면 앞 육성의 Pt가 남지 않는다
    expect(send({ ...a, points: 5676 }, 1, { mode: 'replace' }).points).toBe(0);
    expect(send(setPoints(a, 300), 1, { points: 90 }).points).toBe(300);
  });

  it('앞 버전의 백업을 읽고, 새 칸은 백업을 거쳐도 그대로다', () => {
    const v1 = { kind: 'skill-budget-v1', version: 1, points: 900, discount: 0, balance: true };
    expect(parseBackup(JSON.stringify({ ...v1, rows: [] }), lookup)).toEqual({
      ok: true,
      state: { points: 900, discount: 0, balance: true, rows: [] },
    });
    const a = setPoints(apply(empty(), { hints: [hint('10', 2), hint('11', 1)] }), 640);
    const b = apply(removeRow(a, rowOf(a, '11')!.key), { activeId: 'run-2', discount: 10 });
    expect(parseBackup(toBackupJson(b), lookup)).toEqual({ ok: true, state: b });
    // 넣어 둔 계획의 모르는 스킬도 거른다
    const without10 = (id: string) => (id === '10' ? undefined : lookup(id));
    const only = { ...b, rows: [] };
    expect(parseBackup(toBackupJson(only), without10)).toEqual({
      ok: false,
      error: 'unknown-skill',
    });
  });

  it('초기화하면 잠금과 연동도 비우고, 다시 맞추면 육성 값이 들어온다', () => {
    const a = removeRow(setPoints(apply(empty()), 1), 'trn-10');
    const r = resetState(a);
    expect(r).toEqual({ points: 0, discount: 0, balance: true, rows: [] });
    expect(apply(r)).toMatchObject({ points: 500, rows: [{ skillId: '10' }] });
  });
});

describe('1차 검수', () => {
  it('앞 버전에서 확인한 행은 몇 번을 맞춰도 육성 값으로 덮지 않는다', () => {
    const v1 = (o: object) => ({
      ...addSkill(empty(), S['10']!)!.rows[0]!,
      source: 'photo' as const,
      hintLv: 1,
      cost: 144,
      ...o,
    });
    const old = { ...empty(), rows: [v1({})] };
    const once = apply(old, { revision: 1 });
    const twice = apply(once, { revision: 2, hints: [hint('10', 4, 112)] });
    expect(rowOf(twice, '10')).toMatchObject({ hintLv: 1, cost: 144, reviewed: true });
    expect(rowOf(apply(twice, { revision: 3 }), '10')).toMatchObject({ hintLv: 1, cost: 144 });
    // 습득이라고 적은 것도 지킨다. 안 배웠다고 적은 적은 없으니 그 뒤에 배운 것은 따라간다
    const owned = apply(apply({ ...empty(), rows: [v1({ owned: true })] }));
    expect(rowOf(owned, '10')).toMatchObject({ owned: true });
    expect(rowOf(apply(twice, { hints: [], owned: ['10'] }), '10')).toMatchObject({ owned: true });
    // 확인하지 않은 행은 전처럼 육성의 값이 된다
    const raw = apply(apply({ ...empty(), rows: [v1({ reviewed: false })] }));
    expect(rowOf(raw, '10')).toMatchObject({ hintLv: 3, cost: null });
  });

  it('importCandidates도 지운 후보를 되살리지 않는다. 그 뒤에 배웠으면 넣는다', () => {
    const a = apply(empty(), { hints: [hint('10', 1), hint('11', 1)] });
    const b = removeRow(a, rowOf(a, '11')!.key);
    const send = (o: object) =>
      applyImport(b, { hints: [{ skillId: '11', hintLv: 2 }], ...o }, lookup);
    expect(send({})).toMatchObject({ result: { added: 0 } });
    expect(rowOf(send({}).state, '11')).toBeUndefined();
    expect(rowOf(send({ mode: 'replace' }).state, '11')).toBeUndefined();
    expect(rowOf(send({ hints: [], owned: ['11'] }).state, '11')).toMatchObject({ owned: true });
  });

  it('기록을 여는 중이면 앞서 저장한 값도, 미연동도 아니고 대기다', () => {
    expect(pointsInfo(empty(), null, true)).toEqual({ state: 'pending', points: null });
    expect(pointsInfo(apply(empty()), null, true)).toEqual({ state: 'pending', points: null });
    expect(pointsInfo(setPoints(apply(empty()), 90), null, true)).toMatchObject({ points: 90 });
  });
});

describe('2차 검수', () => {
  const send = (s: BudgetState, o: object) => applyImport(s, { hints: [], ...o }, lookup).state;
  const lv = (hintLv: number) => ({ hints: [{ skillId: '10', hintLv }] });

  it('추천 받기로 들어온 Lv과 습득은 직접 고친 것이 아니어서 그 뒤를 따라간다', () => {
    const manual = addSkill(empty(), S['10']!)!;
    const a = apply(send(manual, lv(3)), { hints: [hint('10', 3)] });
    expect(rowOf(a, '10')).toMatchObject({ hintLv: 3 });
    expect(rowOf(apply(a, { hints: [hint('10', 4)] }), '10')).toMatchObject({ hintLv: 4 });
    // 스냅숏 없이 추천 받기만 거듭해도 같다
    expect(rowOf(send(send(manual, lv(3)), lv(4)), '10')).toMatchObject({ hintLv: 4 });
    const learned = apply(send(manual, { owned: ['10'] }), { hints: [], owned: ['10'] });
    expect(rowOf(apply(learned, { hints: [hint('10', 1)] }), '10')).toMatchObject({ owned: false });
    // 직접 고른 Lv은 지킨다
    const mine = editRow(manual, manual.rows[0]!.key, { hintLv: 2 });
    expect(rowOf(apply(send(mine, lv(3))), '10')).toMatchObject({ hintLv: 2 });
  });

  it('직접 푼 확인은 힌트 Lv이 바뀌거나 배워도 다시 켜지 않는다', () => {
    const a = apply(empty(), { hints: [hint('10', 1)] });
    const off = editRow(a, rowOf(a, '10')!.key, { reviewed: false });
    expect(rowOf(send(off, lv(2)), '10')).toMatchObject({ hintLv: 2, reviewed: false });
    expect(rowOf(apply(off, { hints: [hint('10', 2)] }), '10')).toMatchObject({
      hintLv: 2,
      reviewed: false,
    });
    expect(rowOf(send(off, { owned: ['10'] }), '10')).toMatchObject({ reviewed: false });
    expect(rowOf(apply(off, { hints: [], owned: ['10'] }), '10')).toMatchObject({
      reviewed: false,
    });
    // 직접 적은 비용도 남는다
    const priced = editRow(off, rowOf(a, '10')!.key, { cost: 99 });
    expect(rowOf(send(priced, lv(2)), '10')).toMatchObject({ cost: 99 });
  });

  it('잇기 전에 지운 후보는 처음 이어도 돌아오지 않는다', () => {
    const before = send(empty(), { hints: [{ skillId: '10', hintLv: 1 }] });
    const gone = removeRow(before, before.rows[0]!.key);
    const linked = apply(gone, { hints: [hint('10', 2), hint('11', 1)] });
    expect(linked.rows.map((r) => r.skillId)).toEqual(['11']);
    expect(linked.removed).toEqual([{ skillId: '10', owned: false }]);
    // 다른 육성의 계획에는 옮기지 않는다
    expect(rowOf(apply(linked, { activeId: 'run-2', generation: 2 }), '10')).toBeTruthy();
  });
});

describe('3차 검수', () => {
  const run2 = { activeId: 'run-2', generation: 2 };

  it('보던 육성이 바뀌었으면 고친 것은 넣어 둔 그 육성의 계획에 들어간다', () => {
    const a = apply(empty());
    const b = apply(a, run2);
    const edit = (s: BudgetState) => editRow(s, 'trn-10', { hintLv: 5 });
    const edited = inRun(b, 'run-1', edit);
    expect({ ...edited, plans: undefined }).toEqual({ ...b, plans: undefined });
    expect(edited.plans!['run-1']!.rows[0]).toMatchObject({ hintLv: 5, locked: ['hintLv'] });
    // 돌아오면 고친 값이 있다
    expect(rowOf(apply(edited, { generation: 3 }), '10')).toMatchObject({ hintLv: 5 });
    const gone = inRun(b, 'run-1', (s) => removeRow(s, 'trn-10'));
    expect(rowOf(gone, '10')).toBeTruthy();
    expect(gone.plans!['run-1']).toMatchObject({ rows: [], removed: [{ skillId: '10' }] });
    // 그대로면 지금 계획을 고친다
    expect(rowOf(inRun(b, 'run-2', edit), '10')).toMatchObject({ hintLv: 5 });
  });

  it('고칠 계획이 없어졌으면 다른 육성을 고치지 않고 알린다', () => {
    const b = { ...apply(empty(), run2), plans: {} };
    expect(() => inRun(b, 'run-1', (s) => setPoints(s, 9))).toThrow();
    // 잇기 전과 뒤도 다른 계획이다(4차 검수)
    expect(() => inRun(b, null, (s) => setPoints(s, 9))).toThrow();
    expect(() => inRun(empty(), 'run-1', (s) => setPoints(s, 9))).toThrow();
    expect(inRun(empty(), null, (s) => setPoints(s, 9))).toMatchObject({ points: 9 });
  });

  it('스냅숏 없이 받은 Pt도 계산에 쓴다', () => {
    const a = apply(empty());
    const got = applyImport(a, { hints: [], points: 999 }, lookup).state;
    expect(pointsInfo(got, null)).toEqual({ state: 'stale', points: 999 });
    // 언제 읽은 값인지는 모른다
    expect(got.link).toMatchObject({ turn: null, observedAt: null });
    expect(applyImport(a, { hints: [], points: 500 }, lookup).state.link).toEqual(a.link);
    // 직접 적은 Pt는 그대로고, 되돌릴 육성 값만 새것이다
    const mine = applyImport(setPoints(a, 70), { hints: [], points: 999 }, lookup).state;
    expect(pointsInfo(mine, null)).toEqual({ state: 'manual', points: 70 });
    expect(setPoints(mine, null).points).toBe(999);
  });

  it('비우고 받는데 Pt가 없으면 앞의 Pt로 계산하지 않는다(4차 검수)', () => {
    const a = apply(empty());
    const got = applyImport(a, { hints: [], mode: 'replace' }, lookup).state;
    expect(got.points).toBe(0);
    expect(got.link).toMatchObject({
      activeId: 'run-1',
      points: null,
      turn: null,
      observedAt: null,
    });
    expect(pointsInfo(got, 'run-1')).toEqual({ state: 'pending', points: null });
    // 더하는 것이면 가진 Pt를 둔다
    const merged = applyImport(a, { hints: [], mode: 'merge' }, lookup).state;
    expect(merged.link).toEqual(a.link);
    // 직접 적은 Pt는 그대로다
    const mine = applyImport(setPoints(a, 70), { hints: [], mode: 'replace' }, lookup).state;
    expect(pointsInfo(mine, 'run-1')).toEqual({ state: 'manual', points: 70 });
  });
});

describe('5차 검수', () => {
  it('앞 버전에서 확인한 행은 잇기 전에 획득 완료를 읽어도 확인한 값이 잠긴 채다', () => {
    const v1 = {
      ...addSkill(empty(), S['10']!)!.rows[0]!,
      source: 'photo' as const,
      hintLv: 1,
      cost: 144,
    };
    const read = {
      skillId: '10',
      name: '직선 가속',
      options: ['10'],
      hintLv: null,
      screenCost: null,
      owned: true,
      raw: '',
      line: 0,
    };
    const got = mergeReads({ ...empty(), rows: [v1] }, [read], 'photo', lookup).state;
    expect([...rowOf(got, '10')!.locked!].sort()).toEqual(['cost', 'hintLv', 'owned', 'reviewed']);
    const mine = { hintLv: 1, cost: 144, owned: true, reviewed: true };
    const once = apply(got, { hints: [hint('10', 4, 112)] });
    expect(rowOf(once, '10')).toMatchObject(mine);
    expect(rowOf(apply(once, { revision: 2, hints: [hint('10', 5)] }), '10')).toMatchObject(mine);
  });
});
