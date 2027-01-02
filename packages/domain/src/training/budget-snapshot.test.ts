/** B19: 구입장이 읽는 육성 스냅숏. 이름과 비용은 게임 자료의 것, 읽은 값은 합성이다 */
import { describe, expect, it } from 'vitest';
import type { BudgetSkills } from '../budget/index.ts';
import {
  budgetSnapshotOf,
  buildSkillDictionary,
  compactLog,
  hintsForBudget,
  ptSpentIn,
  replay,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

const LIST = [
  { id: '200762', name: '외장 탱크', cost: 180 },
  { id: '203791', name: '투쟁 본능', cost: 180, lower: ['203792'] },
  { id: '203792', name: '호전적', cost: 180 },
  { id: '200461', name: '말괄량이', cost: 120 },
  { id: '201351', name: '잔머리', cost: 110 },
];
const skills = buildSkillDictionary(LIST.map(({ id, name, cost }) => ({ id, name, cost })));
const tiers: BudgetSkills = {
  byId: (id) => LIST.find((s) => s.id === id),
  lower: (id) => LIST.find((s) => s.id === id)?.lower ?? [],
  family: (id) => [id],
};

let seq = 0;
const E = (key: string, body: TrainingEntryBody, at = seq * 1000): TrainingEntry => ({
  ...body,
  key,
  seq: ++seq,
  at,
});
const hud = (skillPt: number | null, o: { dateText?: string; agree?: number; key?: string } = {}) =>
  E(o.key ?? 'h1', {
    kind: 'hud',
    dateText: o.dateText ?? '클래식급 4월 전반',
    turnsLeft: 12,
    stats: [300, 200, 250, 150, 220],
    skillPt,
    moodText: null,
    energy: 80,
    agree: { stats: [2, 2, 2, 2, 2], skillPt: o.agree ?? 2 },
  });
const line = (
  key: string,
  name: string,
  hintLv: number | null,
  cost: number | null,
  acquired?: boolean,
) => E(key, { kind: 'skill-seen', name, hintLv, cost, ...(acquired ? { acquired } : {}) });
const snap = (log: TrainingEntry[], ptSpent = false) =>
  budgetSnapshotOf({ state: replay(log, { skills, tiers }), log, skills, tiers, ptSpent });

describe('스킬 Pt 상태', () => {
  it('연 육성이 없음 · 아직 못 읽음 · 읽음(정말 0 포함)을 가른다', () => {
    expect(budgetSnapshotOf({ state: null, log: [], skills, tiers, ptSpent: false })).toMatchObject(
      {
        ptState: 'unlinked',
        points: null,
      },
    );
    expect(snap([])).toMatchObject({ ptState: 'pending', points: null, turn: null });
    expect(snap([hud(null)])).toMatchObject({ ptState: 'pending', points: null });
    expect(snap([hud(0)])).toMatchObject({ ptState: 'confirmed', points: 0 });
    expect(snap([hud(305)])).toMatchObject({ ptState: 'confirmed', points: 305, turn: 31 });
  });

  it('앞 턴의 값 · 배운 뒤의 값 · 끝낸 육성의 값은 늦은 값이다', () => {
    const later = hud(305, { dateText: '클래식급 4월 후반', agree: 0, key: 'h2' });
    expect(snap([hud(305), later])).toMatchObject({ ptState: 'stale', points: 305, turn: 32 });
    expect(snap([hud(305)], true)).toMatchObject({ ptState: 'stale', points: 305 });
    expect(snap([hud(305), E('end', { kind: 'end' })])).toMatchObject({ ptState: 'stale' });
  });
});

describe('후보', () => {
  it('읽은 것이 없음 · 일부 · 다 확인함을 가른다', () => {
    expect(snap([hud(305)]).candidatesState).toBe('unread');
    // 직접 적은 힌트만 있고 스킬 화면은 못 봤다
    const set = E('m:1', { kind: 'set-hint', skillId: '200762', hintLv: 2 });
    expect(snap([set]).candidatesState).toBe('partial');
    expect(snap([line('k:0', '외장 탱크', 3, 126)]).candidatesState).toBe('ready');
    // 이름을 못 맞춘 줄이 남았다
    expect(
      snap([line('k:0', '외장 탱크', 3, 126), line('k:1', '말괄랑', 2, 999)]).candidatesState,
    ).toBe('partial');
  });

  it('힌트와, 힌트 없이 화면에 보인 Lv0 스킬을 비용과 함께 낸다', () => {
    const s = snap([line('k:0', '투쟁 본능', 3, 252), line('k:1', '말괄량이', 0, 120)]);
    expect(s.hints).toEqual([
      { skillId: '200461', hintLv: 0, screenCost: 120 },
      { skillId: '203791', hintLv: 3, screenCost: 252 },
    ]);
    expect(s.owned).toEqual([]);
  });

  it('확인하지 않은 힌트는 넣지 않는다', () => {
    const log = [line('k:0', '말괄랑이', 2, null), line('k:1', '외장 탱크', 1, 162)];
    const state = replay(log, { skills, tiers });
    expect(state.hints['200461']?.uncertain).toBe(true);
    expect(hintsForBudget(state, tiers).map((h) => h.skillId)).toEqual(['200762']);
    expect(snap(log)).toMatchObject({
      hints: [{ skillId: '200762' }],
      candidatesState: 'partial',
    });
  });

  it('화면에서 본 뒤 힌트 Lv이 달라졌으면 그 비용은 지금 값이 아니다', () => {
    const log = [
      line('k:0', '외장 탱크', 1, 162),
      E('m:2', { kind: 'set-hint', skillId: '200762', hintLv: 3 }),
    ];
    expect(snap(log).hints).toEqual([{ skillId: '200762', hintLv: 3, screenCost: null }]);
  });

  it('사용자가 표에서 뺀 스킬은 화면에서 봤어도 넣지 않는다', () => {
    const log = [
      line('k:0', '외장 탱크', 1, 162),
      E('m:2', { kind: 'set-hint', skillId: '200762', hintLv: 0 }),
    ];
    expect(snap(log).hints).toEqual([]);
  });

  it('배운 스킬은 하위까지 모두 알리고 후보에서 뺀다', () => {
    const log = [
      line('k:0', '호전적', 2, 144),
      line('k:1', '투쟁 본능', null, null, true),
      line('k:2', '외장 탱크', 1, 162),
    ];
    const s = snap(log);
    expect(s.owned).toEqual(['203791', '203792']);
    expect(s.hints.map((h) => h.skillId)).toEqual(['200762']);
  });

  it('두 줄이 같은 상태 할인을 가리키면 근거로 낸다', () => {
    // 수완가 10%: 120 × 90%, 110 × 90%
    const s = snap([line('k:0', '말괄량이', 0, 108), line('k:1', '잔머리', 0, 99)]);
    expect(s.discount).toBe(10);
    expect(snap([line('k:0', '말괄량이', 0, 108)]).discount).toBeNull();
  });
});

describe('배운 뒤 Pt를 다시 읽었는지 기록에서 안다(B19 1차 검수)', () => {
  const learned = () => line('c1:learned1:0', '외장 탱크', null, null, true);
  const spent = (...log: TrainingEntry[]) => {
    const kept = compactLog(log);
    return ptSpentIn(kept, replay(kept, { skills, tiers }).turns.at(-1) ?? null);
  };

  it('배운 뒤로 읽지 못했으면 늦은 값, 읽었으면 지금 값', () => {
    expect(spent(hud(305))).toBe(false);
    expect(spent(hud(305), learned())).toBe(true);
    expect(spent(hud(305), learned(), hud(145))).toBe(false);
    expect(spent(hud(305), learned(), hud(145), learned())).toBe(true);
    // 배운 것을 잘못 알았다: 그 값이 그대로 다시 보였다
    expect(spent(hud(305), learned(), hud(305))).toBe(false);
    // 스킬 목록에서 '획득'으로 보인 줄은 방금 산 것이 아니다
    expect(spent(hud(305), line('c1:s:0', '외장 탱크', null, null, true))).toBe(false);
  });

  it('배운 뒤의 화면이 가려져 앞의 값을 그대로 냈으면 읽은 것이 아니다', () => {
    expect(spent(hud(305), learned(), hud(305, { agree: 0 }))).toBe(true);
    const next = { dateText: '클래식급 4월 후반', key: 'h2' };
    expect(spent(hud(305), learned(), hud(305, { ...next, agree: 0 }))).toBe(true);
    expect(spent(hud(305), learned(), hud(145, next))).toBe(false);
  });

  it('직접 고친 Pt도 지금 값이다', () => {
    const fix = E('m:9', { kind: 'set-turn', turn: 31, skillPt: 145 });
    const [h, l] = [hud(305), learned()];
    const later = { ...fix, at: l.at + 1000, seq: l.seq + 1 };
    expect(spent(h, l, later)).toBe(false);
    // 옛 턴을 고친 것은 지금 값이 아니다
    expect(spent(h, l, { ...later, turn: 20 } as TrainingEntry)).toBe(true);
  });
});
