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

  it('막대 테두리 때문에 /가 5·-로 읽혀도 막대 비율에 가까운 후보를 고른다', () => {
    // 실기기 fold 프레임 OCR 원문(테두리 줄을 지운 뒤)
    expect(energyFromText('드1005-100', 99)).toBe(100);
    expect(energyFromText('805/5100', 81)).toBe(80);
    expect(energyFromText('-655-100', 65)).toBe(65);
    expect(energyFromText('855100', 86)).toBe(85);
    // 막대와 너무 다르면 믿지 않는다
    expect(energyFromText('305100', 81)).toBeNull();
  });

  it('막대 끝 오차를 가득·빔으로 붙인다', () => {
    expect(snapBar(99)).toBe(100);
    expect(snapBar(97)).toBe(100);
    expect(snapBar(96)).toBe(96);
    expect(snapBar(2)).toBe(0);
    expect(snapBar(50)).toBe(50);
  });
});
