import { describe, expect, it } from 'vitest';
import { encodeFace, FACE_CELLS, faceDistance, sameFace, type FaceCell } from './face.ts';

type Rgb = [number, number, number];
/** 자리마다 색이 다른 그림. seed가 다르면 다른 얼굴 */
const paint =
  (seed: number) =>
  ({ x, y }: { x: number; y: number }): Rgb => {
    const at = (k: number) =>
      128 + 110 * Math.sin((x * (40 + k * 9) + y * (55 - k * 7)) * 1.3 + seed * (k + 1));
    return [at(0), at(1), at(2)];
  };
const sign = (
  seed: number,
  o: { hide?: (c: FaceCell) => boolean; dx?: number; dy?: number } = {},
) =>
  encodeFace(
    FACE_CELLS.map((c) =>
      o.hide?.(c) ? null : paint(seed)({ x: c.x + (o.dx ?? 0), y: c.y + (o.dy ?? 0) }),
    ),
  );
const cell = FACE_CELLS[0]!.size;

describe('얼굴 서명(T29)', () => {
  it('같은 그림은 같고 다른 그림은 다르다. 앞뒤를 바꿔도 같다', () => {
    const [a, b] = [sign(1)!, sign(4)!];
    expect(faceDistance(a, a)).toBe(0);
    expect(sameFace(a, a)).toBe(true);
    expect(sameFace(a, b)).toBe(false);
    expect(faceDistance(a, b)).toBeCloseTo(faceDistance(b, a)!, 6);
  });

  it('두 칸까지 어긋나도 같고, 더 어긋나면 같다고 하지 않는다', () => {
    const a = sign(1)!;
    expect(faceDistance(a, sign(1, { dx: 2 * cell, dy: -2 * cell })!)).toBeLessThan(1);
    expect(sameFace(a, sign(1, { dx: 6 * cell, dy: 6 * cell })!)).not.toBe(true);
  });

  it('가려진 칸은 빼고 견준다', () => {
    const right = sign(1, { hide: (c) => c.x > 0.03 })!;
    expect(faceDistance(sign(1)!, right)).toBe(0);
    expect(sameFace(sign(4)!, right)).toBe(false);
  });

  it('많이 가려졌으면 서명이 없고, 서로 다른 쪽이 가려져 함께 보이는 칸이 모자라면 모른다', () => {
    expect(sign(1, { hide: (c) => c.x > -0.01 })).toBeNull();
    // 위쪽만 가려진 것: 전체의 60%가 보여도 교복만으로는 견주지 않는다
    expect(sign(1, { hide: (c) => c.y < -0.012 })).toBeNull();
    const left = sign(1, { hide: (c) => c.x < -0.015 })!;
    const right = sign(1, { hide: (c) => c.x > 0.015 })!;
    expect(faceDistance(left, right)).toBeNull();
    expect(sameFace(left, right)).toBeNull();
  });

  it('판이 다르거나 깨진 서명은 견주지 않는다', () => {
    const a = sign(1)!;
    for (const bad of [a.replace('1:', '2:'), a.slice(0, 40), '1:***', ''])
      expect(sameFace(a, bad)).toBeNull();
  });
});
