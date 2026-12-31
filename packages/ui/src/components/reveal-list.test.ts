import { describe, expect, it } from 'vitest';
import { revealShift } from './reveal-list.ts';

const ROW = 36;
/** 높이 36px인 칸(top) 바로 아래에 rows줄짜리 목록 */
const at = (top: number, rows: number) =>
  [
    { top, bottom: top + 36 },
    { top: top + 42, bottom: top + 42 + rows * ROW },
  ] as const;
const shift = (top: number, rows: number, view: { top: number; bottom: number }) =>
  revealShift(...at(top, rows), ROW, view);

describe('revealShift', () => {
  const view = { top: 56, bottom: 510 };

  it('네 줄이 보이면 그대로 둔다', () => {
    expect(shift(300, 8, view)).toBe(0);
  });

  it('모자라면 목록이 다 보일 만큼 올린다', () => {
    // 목록 끝 400 + 42 + 216 = 658, 아래 여유 8px까지 넣어 510에 맞춘다
    expect(shift(400, 6, view)).toBe(156);
  });

  it('목록이 길어도 칸의 이름표 한 줄은 남긴다', () => {
    expect(shift(400, 20, view)).toBe(400 - 56 - 28);
  });

  it('이름표를 남기고는 네 줄이 안 되면 그 자리까지 쓴다', () => {
    // 네 줄(144 + 8)이 딱 들어가는 만큼: 목록 위 342 - 224 = 118, 118 + 152 = 270
    expect(shift(300, 20, { top: 56, bottom: 270 })).toBe(224);
    // 그래도 모자라면 칸이 위 끝에 닿을 때까지만
    expect(shift(300, 20, { top: 56, bottom: 200 })).toBe(300 - 56 - 8);
  });

  it('결과가 네 줄보다 적으면 그만큼만 보면 된다', () => {
    expect(shift(400, 1, view)).toBe(0);
  });

  it('이미 맨 위면 더 올리지 않는다', () => {
    expect(shift(60, 8, { top: 56, bottom: 150 })).toBe(0);
  });
});
