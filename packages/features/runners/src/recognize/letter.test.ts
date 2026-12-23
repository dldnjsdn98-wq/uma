import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '@uma/vision';
import { readGrade } from './letter.ts';

type Color = [number, number, number];
const ORANGE: Color = [240, 110, 20];
const VIOLET: Color = [120, 100, 230];
const GREEN: Color = [80, 190, 40];

/** 5×7 점 글자를 칸마다 8px로 그린다 */
function glyph(rows: string[], color: Color): RgbaImage {
  const S = 8;
  const width = (rows[0]!.length + 2) * S;
  const height = (rows.length + 2) * S;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  rows.forEach((row, r) =>
    [...row].forEach((c, x) => {
      if (c !== '#') return;
      for (let y = (r + 1) * S; y < (r + 2) * S; y++)
        for (let i = (x + 1) * S; i < (x + 2) * S; i++) data.set(color, (y * width + i) * 4);
    }),
  );
  return { width, height, data };
}
const A = ['.###.', '.###.', '##.##', '##.##', '#####', '#####', '##.##'];
const E = ['#####', '##...', '##...', '####.', '##...', '##...', '#####'];
const S = ['.####', '##...', '##...', '.###.', '...##', '...##', '####.'];

describe('적성 글자', () => {
  it('본이 없는 글자는 색이 비슷해도 읽지 않는다', () => {
    expect(readGrade(glyph(E, VIOLET))).toBeNull();
    expect(readGrade(glyph(S, ORANGE))).toBeNull();
  });

  it('모양이 맞아도 색이 다르면 읽지 않고, 빈칸도 읽지 않는다', () => {
    expect(readGrade(glyph(A, GREEN))).toBeNull();
    expect(readGrade(glyph(['.....', '.....'], ORANGE))).toBeNull();
  });
});
