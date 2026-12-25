import { describe, expect, it } from 'vitest';
import { joinPieces, keepNameInk } from './name-lines.ts';

const piece = (text: string, x0: number, x1: number, y0 = 0) => ({
  text,
  confidence: 90,
  bbox: { x0, y0, x1, y1: y0 + 24 },
});

describe('이름 줄', () => {
  it('붙어 있는 조각은 순서대로 잇고, 옆 열과 다른 줄은 잇지 않는다', () => {
    const lines = joinPieces([
      piece('이야!', 95, 140),
      piece('장난은', 0, 50),
      piece('끝', 60, 85),
      piece('단아한 발걸음', 415, 550),
      piece('날것의 정열', 0, 110, 88),
      piece('|24', 150, 180),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['장난은 끝 이야!', '단아한 발걸음', '날것의 정열']);
  });

  it('갈색 글자만 남긴다', () => {
    const colors = [
      [120, 70, 30], // 글자
      [245, 200, 60], // 별
      [180, 180, 230], // 아이콘
      [110, 190, 20], // 띠
    ];
    const data = new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]));
    const out = keepNameInk({ width: 4, height: 1, data }).data;
    expect([0, 1, 2, 3].map((i) => out[i * 4]! < 255)).toEqual([true, false, false, false]);
  });
});
