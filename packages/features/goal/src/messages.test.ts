import { describe, expect, it } from 'vitest';
import { m } from './messages.ts';

const dynamic = (...keys: string[]) => m.reasons({ code: 'dynamic', keys });

describe('레이스 중 조건 문구(왜 이 등급인가)', () => {
  it('조건 키를 스킬 도감과 같은 한국어 이름으로 적고 단위는 뺀다', () => {
    expect(dynamic('is_overtake', 'phase_firstquarter')).toBe(
      '레이스 중에 정해지는 조건이 있어요(추월 중, 구간 초입)',
    );
    expect(dynamic('order_rate')).toBe('레이스 중에 정해지는 조건이 있어요(순위 비율)');
  });

  it('셋까지만 적고 더 있으면 "등"을 붙인다', () => {
    expect(dynamic('order', 'is_overtake', 'near_count', 'hp_per')).toBe(
      '레이스 중에 정해지는 조건이 있어요(순위, 추월 중, 근처 주자 수 등)',
    );
  });

  it('이름이 없는 키는 원문을 보이지 않는다', () => {
    expect(dynamic('is_goodstart', 'order')).toBe('레이스 중에 정해지는 조건이 있어요(순위 등)');
    expect(dynamic('is_goodstart', 'always')).toBe('레이스 중에 정해지는 조건이 있어요');
  });
});
