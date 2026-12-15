import { describe, expect, it } from 'vitest';
import { photoMatchScale } from './image.ts';
import { photoMatchPlan } from './orb.ts';

describe('photoMatchScale(게임 열 폭 기준 대조 배율)', () => {
  it('세로 화면은 예전처럼 폭 1100 이하로만 줄인다', () => {
    expect(photoMatchScale(1080, 2520)).toBe(1); // 폴드 접은 화면
    expect(photoMatchScale(1080, 2340)).toBe(1);
    expect(photoMatchScale(1440, 3200)).toBeCloseTo(1100 / 1440, 6);
  });
  it('넓은 화면은 게임 열(높이×9/16)을 1000px로 키운다', () => {
    expect(photoMatchScale(1080, 1200)).toBeCloseTo(1000 / 675, 6); // 폴드 펼친 화면 → 약 1.48배
    expect(photoMatchScale(1920, 1080)).toBeCloseTo(1000 / 607.5, 6); // PC 가로 캡처
  });
  it('최대 3배', () => {
    expect(photoMatchScale(640, 360)).toBe(3);
  });
});

describe('photoMatchPlan', () => {
  it('세로 화면은 현행 파라미터 그대로', () => {
    expect(photoMatchPlan(1080, 2520)).toEqual({
      scale: 1,
      width: 1080,
      height: 2520,
      gameWidth: 1080,
      params: { maxWidth: 1100, groupRadius: 35 },
    });
  });
  it('넓은 화면은 키운 폭을 줄이지 않고 묶음 거리도 같은 배율로', () => {
    const p = photoMatchPlan(1080, 1200);
    expect(p.width).toBe(1600);
    expect(p.gameWidth).toBeCloseTo(1000, 6);
    expect(p.params.maxWidth).toBe(1600);
    expect(p.params.groupRadius).toBeCloseTo(35 * (1000 / 675), 6);
  });
});
