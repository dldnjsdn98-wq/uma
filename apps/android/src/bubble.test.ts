import { describe, expect, it } from 'vitest';
import { badgeText } from './bubble.ts';

describe('badgeText', () => {
  it('보유 발견 수가 먼저, 없으면 이벤트 표시, 둘 다 없으면 지운다', () => {
    expect(badgeText({ found: 12, event: true })).toBe('12');
    expect(badgeText({ found: 0, event: true })).toBe('!');
    expect(badgeText({ found: 0, event: false })).toBeNull();
  });
});
