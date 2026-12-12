import { describe, expect, it } from 'vitest';
import { energyFromText, snapBar } from './training.ts';

describe('체력 글자·막대 보정', () => {
  it('"현재/최대"를 백분율로 읽는다(최대가 늘어도)', () => {
    expect(energyFromText('100/100')).toBe(100);
    expect(energyFromText('8O / 1OO')).toBe(80);
    expect(energyFromText('55／110')).toBe(50);
  });

  it('형식이 아니거나 말이 안 되는 값은 null', () => {
    expect(energyFromText(null)).toBeNull();
    expect(energyFromText('체력')).toBeNull();
    expect(energyFromText('120/100')).toBeNull();
    expect(energyFromText('5/9')).toBeNull();
  });

  it('막대 끝 오차를 가득·빔으로 붙인다', () => {
    expect(snapBar(99)).toBe(100);
    expect(snapBar(97)).toBe(100);
    expect(snapBar(96)).toBe(96);
    expect(snapBar(2)).toBe(0);
    expect(snapBar(50)).toBe(50);
  });
});
