import { describe, expect, it } from 'vitest';
import { applyOverrides, setPath } from '../src/steps/overrides';

describe('한국판 오버라이드', () => {
  it('점 경로로 값을 덮어쓴다', () => {
    const cards = [
      {
        id: '100101',
        name: 'a',
        dates: { krDate: null as string | null, krEstimated: '2027-01-01' as string | null },
      },
    ];
    const log: string[] = [];
    const n = applyOverrides(
      [
        {
          target: 'card',
          id: '100101',
          set: { 'dates.krDate': '2026-12-10', name: 'b' },
          reason: '공식 공지',
        },
      ],
      { card: cards },
      log,
    );
    expect(n).toBe(1);
    expect(cards[0]).toEqual({
      id: '100101',
      name: 'b',
      dates: { krDate: '2026-12-10', krEstimated: null },
    });
    expect(log[0]).toContain('공식 공지');
  });
  it('없는 경로·대상은 오류(오타 방지)', () => {
    expect(() => setPath({ a: { b: 1 } }, 'a.c', 2)).toThrow();
    expect(() =>
      applyOverrides(
        [{ target: 'card', id: '1', set: {}, reason: '' }],
        { card: [{ id: '2' }] },
        [],
      ),
    ).toThrow(/대상 없음/);
  });
});
