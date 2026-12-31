import { describe, expect, it } from 'vitest';
import type { ScreenKind } from '@uma/schema/capture';
import type { FrameInfo, Rect } from '@uma/vision';
import { factorCovered, ownerCovered } from './factor-cover.ts';

const info = (kind: ScreenKind, panel: Rect | null, blocked?: ScreenKind[]): FrameInfo => ({
  id: 1,
  width: 400,
  height: 800,
  area: { x: 0, y: 0, width: 400, height: 800 },
  profileId: 'p',
  kind,
  layout: null,
  list: kind === 'factor-detail' ? { x: 20, y: 400, width: 360, height: 300 } : null,
  scroll: null,
  ...(panel && { occlusions: [panel] }),
  ...(blocked && { blocked }),
});

describe('factorCovered', () => {
  it('인자 목록을 거의 다 덮은 패널만 알린다', () => {
    const panel = (y: number, height: number) => ({ x: 30, y, width: 340, height });
    expect(factorCovered(info('factor-detail', null))).toBe(false);
    expect(factorCovered(info('factor-detail', panel(150, 200)))).toBe(false);
    expect(factorCovered(info('factor-detail', panel(300, 200)))).toBe(false);
    expect(factorCovered(info('factor-detail', panel(400, 260)))).toBe(true);
    // 접은 버블
    expect(factorCovered(info('factor-detail', { x: 0, y: 400, width: 60, height: 60 }))).toBe(
      false,
    );
  });
  it('가려서 인자 상세인지 정하지 못했으면 알린다', () => {
    const panel = { x: 30, y: 150, width: 340, height: 300 };
    expect(factorCovered(info('other', panel))).toBe(false);
    expect(factorCovered(info('other', panel, ['owned-cards', 'support-list']))).toBe(false);
    expect(factorCovered(info('other', panel, ['support-detail', 'factor-detail']))).toBe(true);
  });
});

describe('ownerCovered(D492)', () => {
  // 목록 폭 360: 초상은 목록 왼쪽 위에서 폭의 1.03배 위, 폭의 0.31배
  it('위쪽 초상을 덮은 창만 알린다', () => {
    const over = (x: number, y: number) => ({ x, y, width: 120, height: 120 });
    expect(ownerCovered(info('factor-detail', null))).toBe(false);
    expect(ownerCovered(info('factor-detail', over(0, 40)))).toBe(true);
    expect(ownerCovered(info('factor-detail', over(200, 40)))).toBe(false);
    expect(ownerCovered(info('factor-detail', over(0, 500)))).toBe(false);
    expect(ownerCovered(info('other', over(0, 40)))).toBe(false);
  });
});
