import { describe, expect, it } from 'vitest';
import { headline, type HeadlineInput } from './headline.ts';

const say = (p: Partial<HeadlineInput>) =>
  headline({ runner: '크로노 제네시스', search: null, plan: null, empty: 6, ...p });
const plan = { targets: 12, covered: 2, affinity: 188 };
const done = { running: false, end: 'fast' } as const;

describe('가계도의 문장 제목', () => {
  it('할 일을 말한다: 주자 → 부모 → 빈칸', () => {
    expect(say({ runner: null })).toBe('최종 주자를 정하면 부모를 찾아 드려요');
    expect(say({})).toBe('크로노 제네시스의 부모를 정할 차례예요');
    expect(say({ empty: 2 })).toBe('부모와 조부모 2칸이 비어 있어요');
    expect(say({ empty: 0 })).toBe('크로노 제네시스의 가계도를 다 채웠어요');
  });

  it('찾는 동안에는 찾는 중이라고 한다', () => {
    const search = { running: true, end: null };
    expect(say({ search })).toBe('부모와 조부모를 찾고 있어요');
    expect(say({ search, plan })).toBe('더 좋은 부모를 찾고 있어요');
  });

  it('찾은 결과를 말한다. 이어받을 목표 스킬이 없으면 상성으로 말한다', () => {
    expect(say({ search: done, plan })).toBe('목표 스킬 12개 중 2개를 이어받을 수 있어요');
    expect(say({ search: done, plan: { ...plan, covered: 0 } })).toBe(
      '상성 188점인 부모를 찾았어요',
    );
    expect(say({ search: done })).toBe('조건에 맞는 부모를 찾지 못했어요');
  });

  it('결과가 나오기 전에 멈추면 찾지 못했다고 하지 않는다', () => {
    for (const end of ['cancelled', 'error'] as const)
      expect(say({ search: { running: false, end } })).toBe('결과가 나오기 전에 멈췄어요');
  });

  it('입력이 바뀌어 버린 결과는 말하지 않는다', () => {
    expect(say({ search: { running: false, end: 'changed' }, plan, empty: 0 })).toBe(
      '크로노 제네시스의 가계도를 다 채웠어요',
    );
  });
});
