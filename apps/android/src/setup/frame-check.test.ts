import { describe, expect, it } from 'vitest';
import { checkFrame } from './frame-check.ts';

const fill = (n: number, f: (i: number) => [number, number, number]) => {
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = f(i);
    data.set([r, g, b, 255], i * 4);
  }
  return { data };
};

describe('checkFrame', () => {
  it('검은 단색은 막힌 캡처로 본다', () => {
    expect(checkFrame(fill(1024, () => [0, 0, 0])).black).toBe(true);
    expect(checkFrame(fill(1024, () => [3, 4, 2])).black).toBe(true);
    expect(checkFrame({ data: [] }).black).toBe(true);
  });

  it('어두워도 무늬가 있으면 정상', () => {
    const r = checkFrame(fill(1024, (i) => (i % 2 ? [0, 0, 0] : [40, 40, 40])));
    expect(r.black).toBe(false);
    expect(r.std).toBeGreaterThan(4);
  });

  it('밝은 게임 화면은 정상', () => {
    const r = checkFrame(fill(1024, (i) => [200, 180 + (i % 30), 160]));
    expect(r.black).toBe(false);
    expect(r.mean).toBeGreaterThan(100);
  });
});
