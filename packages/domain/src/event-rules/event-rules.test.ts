import { describe, expect, it } from 'vitest';
import type { BanPolicy } from '@uma/schema/data';
import {
  banPolicyForbidsDebuff,
  classifyHarm,
  eventRules,
  isBanned,
  normalizeRuleName,
  NO_RULES,
} from './index.ts';

const policy: BanPolicy = {
  name: '디버프 없음',
  source: null,
  checkedAt: null,
  inheritedOnly: ['최상이어라'],
  exemptOriginalUniqueAndEvolution: true,
  notice: null,
};
const rules = eventRules({
  banned: ['도주 견제', '최상이어라', '당신을・뒤쫓아서'],
  banPolicy: policy,
});
const skill = (
  name: string,
  o: Partial<{ rarity: number; inherited: boolean; harm: 'debuff' | 'penalty' | null }> = {},
) => ({
  name,
  rarity: 1,
  inherited: false,
  harm: null,
  ...o,
});
const eff = (type: number, value: number, target: number | null = null) => ({
  type,
  value,
  target,
});
const detail = (...effects: ReturnType<typeof eff>[]) => ({
  groups: [{ baseTime: 0, cooldown: null, precondition: '', condition: '', effects }],
});

describe('event-rules', () => {
  it('이름 정규화: 공백·가운뎃점·대소문자 무시', () => {
    expect(normalizeRuleName('당신을・뒤쫓아서')).toBe(normalizeRuleName('당신을 뒤쫓아서'));
    expect(normalizeRuleName('Drain for Rose')).toBe('drainforrose');
  });

  it('금지 목록 일치', () => {
    expect(isBanned(skill('도주 견제'), rules)).toBe(true);
    expect(isBanned(skill('도주 견제'), NO_RULES)).toBe(false);
  });

  it('계승 버전만 금지 / 본체 고유·진화 면제', () => {
    expect(isBanned(skill('최상이어라', { inherited: true }), rules)).toBe(true);
    expect(isBanned(skill('최상이어라', { rarity: 5 }), rules)).toBe(false);
    expect(isBanned(skill('당신을 뒤쫓아서', { rarity: 6 }), rules)).toBe(false);
  });

  it('디버프 금지 정책: 목록에 없는 디버프도 금지(디버프가 적합으로 나오던 버그)', () => {
    expect(isBanned(skill('도망 금지령', { rarity: 2, harm: 'debuff' }), rules)).toBe(true);
    expect(isBanned(skill('고유 디버프', { rarity: 6, harm: 'debuff' }), rules)).toBe(false);
    expect(isBanned(skill('코너 회복×', { harm: 'penalty' }), rules)).toBe(false);
    const listOnly = eventRules({
      banned: ['도주 견제'],
      banPolicy: { ...policy, name: '기타 규칙' },
    });
    expect(isBanned(skill('도망 금지령', { rarity: 2, harm: 'debuff' }), listOnly)).toBe(false);
  });

  it('디버프 금지 정책 판정은 한 함수(스키마 플래그 전 임시)', () => {
    expect(banPolicyForbidsDebuff(policy)).toBe(true);
    expect(banPolicyForbidsDebuff({ ...policy, name: '없음' })).toBe(false);
    expect(banPolicyForbidsDebuff(null)).toBe(false);
  });

  it('디버프 금지 플래그가 있으면 이름보다 플래그를 따른다', () => {
    expect(banPolicyForbidsDebuff({ ...policy, name: '없음', forbidsDebuff: true })).toBe(true);
    expect(banPolicyForbidsDebuff({ ...policy, forbidsDebuff: false })).toBe(false);
    expect(banPolicyForbidsDebuff({ ...policy, forbidsDebuff: undefined })).toBe(true); // 이름으로
    const flagged = eventRules({
      banned: [],
      banPolicy: { ...policy, name: '기타 규칙', forbidsDebuff: true },
    });
    expect(isBanned(skill('도망 금지령', { rarity: 2, harm: 'debuff' }), flagged)).toBe(true);
  });

  it('해로운 효과 분류', () => {
    expect(classifyHarm(detail(eff(9, -100, 18)))).toBe('debuff'); // 견제
    expect(classifyHarm(detail(eff(13, 50000, 21)))).toBe('debuff'); // 심리전(흥분 유발)
    expect(classifyHarm(detail(eff(1, -400000)))).toBe('penalty'); // 여름 우마무스메×
    expect(classifyHarm(detail(eff(14, 850), eff(5, -400000)))).toBe('penalty'); // 출발 지연 + 지능 감소
    expect(classifyHarm(detail(eff(27, 4500), eff(9, -200)))).toBeNull(); // 대가 있는 가속
    expect(classifyHarm(detail(eff(27, 2500, 22)))).toBeNull(); // 아군 버프
    expect(classifyHarm(detail(eff(1, 400000)))).toBeNull();
    // 출발 지연 배율(1/10000배): 1배보다 크면 불리하다
    expect(classifyHarm(detail(eff(10, 15000)))).toBe('penalty'); // 게이트 난동
    expect(classifyHarm(detail(eff(10, 9000)))).toBeNull(); // 집중력
    expect(classifyHarm(detail(eff(10, 10000)))).toBeNull();
    expect(classifyHarm(detail(eff(10, 15000), eff(31, 2000)))).toBeNull(); // 대가 있는 가속
    expect(classifyHarm({ groups: [] })).toBeNull();
  });
});
