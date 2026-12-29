import { describe, expect, it } from 'vitest';
import type { SupportSkillBonus } from '@uma/schema/data';
import { skillBonusFor, type SkillBonusInput } from './skill-bonus.ts';

/** 속도 스킬 3개까지 */
const card: SupportSkillBonus = {
  supportId: 'a',
  skill: 'speed',
  maxSkills: 3,
  unlockLevel: 30,
  bonus: { kind: 'wit', perSkill: 1, max: 3 },
};
// 효과의 종류: 27 속도, 31 가속, 9 회복. gold의 하위가 s1, both(속도·회복)의 하위가 s2
const EFFECTS: Record<string, number[]> = {
  ...Object.fromEntries(['s1', 's2', 's3', 's4', 's5', 'gold', 'unique'].map((id) => [id, [27]])),
  accel: [31],
  both: [27, 9],
};
const UPPER: Record<string, string> = { s1: 'gold', s2: 'both' };
const kind = (id: string) => (id === 'unique' ? 'unique' : 'normal');
const base: SkillBonusInput = {
  cards: [card],
  index: {
    byId: (id: string) => ({ id, kind: kind(id) }),
    upper: (id: string) => (UPPER[id] ? [UPPER[id]] : []),
  } as never,
  detailOf: (id) =>
    ({ groups: [{ effects: EFFECTS[id]!.map((type) => ({ type, value: 1 })) }] }) as never,
};
const lower = (id: string) => Object.keys(UPPER).filter((x) => UPPER[x] === id);
const call = (buyable: string[], learned: string[] = [], x = base) =>
  skillBonusFor(x, buyable, new Set(learned), lower);

describe('먼저 배우면 카드가 강해지는 스킬', () => {
  it('살 수 있는 것 가운데 카드가 세는 종류만', () => {
    expect(call(['accel', 's1'], ['accel'])).toEqual({
      card,
      skillIds: ['s1'],
      learned: { count: 0, more: false },
    });
    expect(call(['accel'], ['accel'])).toBeNull();
    expect(call(['s1'], [], { ...base, cards: [] })).toBeNull();
  });
  it('최대까지 배웠으면 말하지 않고, 남은 수만큼만 권한다', () => {
    expect(call(['s4'], ['s1', 's2', 's3'])).toBeNull();
    expect(call(['s3', 's4', 's5'], ['s1', 's2'])?.skillIds).toEqual(['s3']);
  });
  it('이미 배운 스킬과 같은 계열이면 수가 늘지 않는다', () => {
    expect(call(['gold'], ['s1'])).toBeNull();
  });
  it('두 종류에 걸친 금색도 함께 배우는 하위 단계를 카드가 세면 권한다', () => {
    expect(call(['both'])?.skillIds).toEqual(['both']);
    expect(call(['both'], ['s2'])).toBeNull();
  });
  it('고유 스킬은 세지 않고 수가 더 많을 수 있다고 적는다', () => {
    expect(call(['s1'], ['s2', 'unique'])?.learned).toEqual({ count: 1, more: true });
    expect(call(['unique'])).toBeNull();
  });
  it('배운 스킬을 읽은 적이 없으면 수를 모른다', () => {
    expect(call(['s1'])?.learned).toBeNull();
  });
  it('앞 카드가 다 찼으면 다음 카드를 본다', () => {
    const more = { ...card, supportId: 'b', maxSkills: 5 };
    const got = call(['s4'], ['s1', 's2', 's3'], { ...base, cards: [card, more] });
    expect(got?.card.supportId).toBe('b');
  });
});
