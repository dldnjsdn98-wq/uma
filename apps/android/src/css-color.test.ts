import { describe, expect, it } from 'vitest';
import { parseCssColor } from './css-color.ts';

describe('parseCssColor', () => {
  it('rgb → #rrggbb와 밝기', () => {
    expect(parseCssColor('rgb(245, 244, 240)')).toEqual({
      hex: '#f5f4f0',
      luminance: expect.closeTo(0.956, 2),
    });
    expect(parseCssColor('rgb(17, 24, 20)')?.hex).toBe('#111814');
    expect(parseCssColor('rgb(17, 24, 20)')!.luminance).toBeLessThan(0.5);
  });
  it('투명·읽을 수 없는 값은 null', () => {
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseCssColor('transparent')).toBeNull();
    expect(parseCssColor('rgb(1 2 3 / 0)')).toBeNull();
  });
  it('반투명·공백 문법도 읽는다', () => {
    expect(parseCssColor('rgba(10, 20, 30, 0.5)')?.hex).toBe('#0a141e');
    expect(parseCssColor('rgb(10 20 30)')?.hex).toBe('#0a141e');
  });
});
