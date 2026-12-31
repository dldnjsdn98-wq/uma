import { describe, expect, it } from 'vitest';
import { requiredSkills, runnerNeeds } from './runner-needs.ts';

const group = (condition: string, precondition = '') => ({ precondition, condition });

describe('requiredSkills(효과 하나가 요구하는 스킬)', () => {
  it('"이 스킬을 쓴 뒤" 조건의 스킬. &로 묶이면 모두', () => {
    expect(requiredSkills(group('phase>=2&is_used_skill_id==11&corner!=0'))).toEqual(['11']);
    expect(requiredSkills(group('is_used_skill_id==11&is_used_skill_id==12'))).toEqual([
      '11',
      '12',
    ]);
    expect(requiredSkills(group('is_used_skill_id_with_detail_one==11'))).toEqual(['11']);
    expect(requiredSkills(group('phase==2', 'is_used_skill_id==11'))).toEqual(['11']);
  });

  it('갈래(@)가 있으면 모든 갈래가 요구하는 것만', () => {
    expect(
      requiredSkills(group('phase==1&is_used_skill_id==11@phase==2&is_used_skill_id==11')),
    ).toEqual(['11']);
    expect(requiredSkills(group('phase==1&is_used_skill_id==11@phase==2'))).toEqual([]);
    expect(requiredSkills(group('is_used_skill_id==11@is_used_skill_id==12'))).toEqual([]);
  });

  it('다른 주자가 가져도 되는 조건이나 쓰지 않아야 하는 조건은 요구가 아니다', () => {
    expect(requiredSkills(group('is_exist_skill_id==11'))).toEqual([]);
    expect(requiredSkills(group('is_used_skill_id!=11'))).toEqual([]);
    expect(requiredSkills(group(''))).toEqual([]);
  });
});

describe('runnerNeeds', () => {
  it('필요한 스킬마다 어떤 고유·진화가 요구하는지 모은다', () => {
    const needs = runnerNeeds([
      { id: 'u', kind: 'unique', groups: [group('is_used_skill_id==11'), group('phase==2')] },
      { id: 'e', kind: 'evolution', groups: [group('is_used_skill_id==11')] },
      { id: 'f', kind: 'evolution', groups: [group('is_used_skill_id==12')] },
    ]);
    expect([...needs]).toEqual([
      ['11', { skillIds: ['u', 'e'], kinds: ['unique', 'evolution'] }],
      ['12', { skillIds: ['f'], kinds: ['evolution'] }],
    ]);
  });

  it('뒤따르는 효과만 남으면(시작하는 효과가 이 대회에서 불가) 요구하지 않는다', () => {
    const start = group('phase_random==1');
    const follow = group('is_activate_other_skill_detail==1&is_used_skill_id==11');
    const ids = (groups: ReturnType<typeof group>[]) => [
      ...runnerNeeds([{ id: 'e', kind: 'evolution', groups }]).keys(),
    ];
    expect(ids([start, follow])).toEqual(['11']);
    expect(ids([follow])).toEqual([]);
  });
});
