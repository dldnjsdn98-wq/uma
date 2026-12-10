import { describe, expect, it } from 'vitest';
import type { GrayImage } from './image.ts';
import { checkSequencePair, matchOverlap, orderScreens } from './stitch.ts';

function noise(seed: number, width: number, height: number): GrayImage {
  let s = seed;
  const data = Uint8Array.from({ length: width * height }, () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s >>> 24;
  });
  return { width, height, data };
}
const crop = (a: GrayImage, y: number, h = 240): GrayImage => ({
  width: a.width,
  height: h,
  data: a.data.slice(y * a.width, (y + h) * a.width),
});

describe('matchOverlap / checkSequencePair (현행 규칙)', () => {
  const a = noise(1, 160, 700);
  it('겹치는 내용의 이동량과 겹침 길이를 정확히 찾는다', () => {
    const m = checkSequencePair(crop(a, 0), crop(a, 120));
    expect(m).toMatchObject({ ok: true, shift: 120, overlap: 120 });
  });
  it('겹침 없음·다른 그림은 막는다', () => {
    expect(checkSequencePair(crop(a, 0), crop(a, 300)).ok).toBe(false);
    expect(checkSequencePair(crop(a, 0), crop(noise(77, 160, 700), 0)).ok).toBe(false);
  });
  it('반대 순서를 진단한다', () => {
    expect(checkSequencePair(crop(a, 120), crop(a, 0))).toEqual({ ok: false, reason: 'reverse' });
  });
  it('평평한 배경·반복 무늬·같은 사진은 근거가 되지 않는다', () => {
    const flat: GrayImage = { width: 160, height: 240, data: new Uint8Array(160 * 240).fill(240) };
    expect(checkSequencePair(flat, flat).ok).toBe(false);
    const row = noise(4, 160, 24).data;
    const rep: GrayImage = {
      width: 160,
      height: 240,
      data: Uint8Array.from({ length: 160 * 240 }, (_, i) => row[i % row.length]!),
    };
    expect(checkSequencePair(rep, rep).ok).toBe(false);
    const same = crop(a, 0);
    expect(checkSequencePair(same, same).ok).toBe(false);
  });
  it('폭이 다르면 거부', () => {
    expect(matchOverlap(noise(1, 100, 200), noise(1, 120, 200))).toEqual({
      ok: false,
      reason: 'width',
    });
  });
});

describe('orderScreens', () => {
  const a = noise(9, 160, 900);
  const parts = [crop(a, 0, 300), crop(a, 180, 300), crop(a, 380, 300)];
  it('모든 순열에서 순서를 되찾는다', () => {
    for (const perm of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const r = orderScreens(perm.map((i) => parts[i]!));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.order.map((i) => perm[i])).toEqual([0, 1, 2]);
    }
  });
  it('같은 사진은 빼고 기록한다', () => {
    const r = orderScreens([parts[2]!, parts[0]!, parts[1]!, parts[0]!]);
    expect(r.ok && r.duplicates).toEqual([{ index: 3, sameAs: 1 }]);
  });
  it('이어지지 않는 사진은 실패', () => {
    const r = orderScreens([parts[0]!, parts[2]!]);
    expect(r).toMatchObject({ ok: false, code: 'no-path' });
    expect(orderScreens([parts[0]!])).toMatchObject({ ok: false, code: 'too-few' });
  });
});
