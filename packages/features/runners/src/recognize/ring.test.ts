import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '@uma/vision';
import { endRing } from './ring.ts';

const SIZE = 28;
type Paint = (dx: number, dy: number) => boolean;
/** 앞에 네모 글자 하나, 뒤에 paint로 그린 글자 하나(반지름 11) */
function line(paint: Paint): RgbaImage {
  const width = 80;
  const data = new Uint8ClampedArray(width * SIZE * 4).fill(255);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < width; x++) {
      const block = x >= 4 && x < 24 && y >= 2 && y < 26;
      const on = block || (x >= 40 && x < 68 && paint(x - 53.5, y - 13.5));
      if (on) data.set([0, 0, 0], (y * width + x) * 4);
    }
  return { width, height: SIZE, data };
}
const ring =
  (r: number, thick: number): Paint =>
  (dx, dy) =>
    Math.abs(Math.hypot(dx, dy) - r) <= thick / 2;
const box = { x: 0, y: 0, width: 80, height: SIZE };

describe('이름 끝의 ○·◎', () => {
  it('고리 하나는 ○, 둘은 ◎', () => {
    expect(endRing(line(ring(10, 2.5)), box)).toBe('○');
    const outer = ring(10, 2.5);
    const inner = ring(5, 2.5);
    expect(
      endRing(
        line((x, y) => outer(x, y) || inner(x, y)),
        box,
      ),
    ).toBe('◎');
  });

  it('가는 획이 조금 끊겨도 고리로 본다', () => {
    const gap = (x: number, y: number) => y > 0 && Math.abs(x) < 4;
    expect(
      endRing(
        line((x, y) => ring(10, 2.5)(x, y) && !gap(x, y)),
        box,
      ),
    ).toBe('○');
  });

  it('고리가 아닌 글자는 none', () => {
    expect(
      endRing(
        line((x, y) => Math.abs(x) < 10 && Math.abs(y) < 10),
        box,
      ),
    ).toBe('none');
    // 한쪽이 열린 고리(C 모양)
    expect(
      endRing(
        line((x, y) => ring(10, 2.5)(x, y) && x < 5),
        box,
      ),
    ).toBe('none');
    expect(
      endRing(
        line((x) => Math.abs(x) < 2),
        box,
      ),
    ).toBe('none');
  });
});
