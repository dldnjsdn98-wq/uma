import { describe, expect, it } from 'vitest';
import { readDigits } from './digits.ts';
import type { RgbaImage } from './image.ts';

/** 게임 글꼴 비슷한 획의 숫자(각 줄이 3px 높이, 각 칸이 3px 폭) */
const SHAPES: Record<string, string[]> = {
  '0': [
    '..###..',
    '.#####.',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '.#####.',
    '..###..',
  ],
  '1': [
    '####..',
    '####..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '######',
    '######',
  ],
};
const PX = 3;
function sheet(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const img: RgbaImage = { width, height, data };
  const fill = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++)
        for (let c = 0; c < 3; c++) data[(y * width + x) * 4 + c] = 0;
  };
  const digit = (d: string, x: number, y: number, px = PX) =>
    SHAPES[d]!.forEach((row, r) =>
      [...row].forEach((v, c) => {
        if (v === '#') fill(x + c * px, y + r * px, px, px);
      }),
    );
  return { img, fill, digit };
}

describe('readDigits', () => {
  it('위쪽 띠·오른쪽 점선·작은 글자를 빼고 숫자만 남긴다', () => {
    const { img, fill, digit } = sheet(140, 64);
    fill(8, 8, 124, 8);
    digit('1', 30, 22);
    digit('0', 54, 22);
    for (let y = 18; y < 56; y += 9) fill(128, y, 2, 6);
    digit('0', 100, 42, 1);
    const r = readDigits(img);
    expect(r).toMatchObject({ text: '10', sure: true });
    // 숫자 높이(30px)의 절반을 여백으로 두고 숫자만
    expect([r.image!.width, r.image!.height]).toEqual([45 + 30, 60]);
  });

  it('칸 가장자리에서 잘린 조각은 숫자로 보지 않는다', () => {
    const { img, digit } = sheet(100, 64);
    digit('1', 8, 16);
    digit('0', 40, 16);
    expect(readDigits(img).text).toBe('0');
  });

  it('숫자가 없으면 빈 글자, 닮지 않은 모양이면 확실하지 않다고 한다', () => {
    expect(readDigits(sheet(80, 64).img)).toEqual({ text: '', sure: false, image: null });
    const { img, fill } = sheet(80, 64);
    fill(30, 16, 20, 30);
    const r = readDigits(img);
    expect(r.sure).toBe(false);
    expect(r.image).not.toBeNull();
  });
});
