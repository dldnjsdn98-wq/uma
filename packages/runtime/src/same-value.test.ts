import { describe, expect, it } from 'vitest';
import { sameValue } from './same-value.ts';

describe('sameValue', () => {
  it('내용이 같으면 키 순서와 undefined 칸이 달라도 같다', () => {
    expect(sameValue({ a: 1, b: [{ c: null }] }, { b: [{ c: null }], a: 1 })).toBe(true);
    expect(sameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameValue(NaN, NaN)).toBe(true);
  });
  it('다르면 다르다', () => {
    expect(sameValue({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue([1], [1, undefined])).toBe(false);
    expect(sameValue([], {})).toBe(false);
    expect(sameValue({ a: null }, {})).toBe(false);
    expect(sameValue(null, {})).toBe(false);
  });
});
