import { describe, expect, it } from 'vitest';
import { matchGain } from './gains.ts';

const cellsOf = (hex: string) => [...hex].map((c) => parseInt(c, 16) / 15);

describe('matchGain: 5와 6(D177)', () => {
  /** 태블릿 실기기에서 화면이 줄어들며 윗줄이 잘린 6. 전체로는 5의 본에 더 가깝거나 비슷하다 */
  const sixes: [number, string][] = [
    [
      0.7,
      '007ffffa1007ffffffd25ffebbcff79ff3000860ff90000000ff9adfda10ffffffffd1fffb44cff8ffc0001dfcef90000bfeaff1000dfa3ffd54cff706efffff800048de9600',
    ],
    [
      0.7,
      '005efffd2005ffffffe32fffbbbffa8ff6000881afe0000000ffc9cfeb30ffffffffe2fffc449ffbfff1000bffbff00008ff7ff5000cff2efe649ff804dfffff910028dfa600',
    ],
    [
      0.717,
      '004dfffc2003ffffffd30effcbcffa6ff90008818ff1000000bfe7bfdb30cfffffffe1bffe64bff9bff3000dfc8ff00008fd6ff6000cfb0dff749ff805efffffa10028dfb710',
    ],
  ];
  it.each(sixes)('실기기의 6 (%f)', (aspect, hex) => {
    expect(matchGain(cellsOf(hex), aspect)).toBe(6);
  });

  it('왼쪽 아래가 비면 5, 반쯤 차서 알 수 없으면 비운다', () => {
    const [aspect, hex] = sixes[0]!;
    const withGap = (v: number) =>
      cellsOf(hex).map((c, i) => ([8, 9].includes(Math.floor(i / 10)) && i % 10 < 3 ? v : c));
    expect(matchGain(withGap(0), aspect)).toBe(5);
    expect(matchGain(withGap(0.45), aspect)).toBeNull();
  });
});
