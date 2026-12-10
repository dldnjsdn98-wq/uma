import { describe, expect, it } from 'vitest';
import { PRESETS, clampCrop, cropTooSmall, detectCrop } from './presets.ts';

describe('presets', () => {
  it('현행 픽셀 경계(1080×2340)', () => {
    const px = (c: { top: number; bottom: number; left: number; right: number }) => [
      Math.round((c.top * 2340) / 100),
      Math.round((c.bottom * 2340) / 100),
      Math.round((c.left * 1080) / 100),
      Math.round((c.right * 1080) / 100),
    ];
    expect(px(PRESETS.factors)).toEqual([1080, 465, 195, 65]);
    expect(px(PRESETS.skills)).toEqual([1140, 422, 30, 45]);
  });

  it('원본 화면 감지: 비율 ±0.01, 초록(G > 1.15R, G > 1.5B)', () => {
    expect(detectCrop(1080, 2340, [60, 160, 70])).toEqual(PRESETS.skills);
    expect(detectCrop(540, 1170, [60, 160, 70])).toEqual(PRESETS.skills);
    expect(detectCrop(1080, 1920, [60, 160, 70]).top).toBe(0);
    expect(detectCrop(1080, 2340, [150, 160, 70]).top).toBe(0); // 노랑
    expect(detectCrop(1080, 2340, [60, 160, 120]).top).toBe(0); // 청록
    expect(detectCrop(1080, 2340, null).top).toBe(0);
  });

  it('입력값 정리', () => {
    expect(clampCrop(Number.NaN)).toBe(0);
    expect(clampCrop(-3)).toBe(0);
    expect(clampCrop(95)).toBe(90);
    expect(clampCrop(12.3456)).toBe(12.35);
    expect(cropTooSmall({ top: 50, bottom: 45, left: 0, right: 0 })).toBe(true);
    expect(cropTooSmall({ top: 40, bottom: 40, left: 10, right: 10 })).toBe(false);
  });
});
