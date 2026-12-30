import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.ts';

describe('CSV 읽기', () => {
  it('따옴표 안의 쉼표·줄바꿈·따옴표, BOM, CRLF, 빈 줄', () => {
    expect(parseCsv('\uFEFF가,나\r\n"1,2","큰 ""따옴표""\n둘째 줄"\r\n\r\n,\r\n끝,')).toEqual([
      ['가', '나'],
      ['1,2', '큰 "따옴표"\n둘째 줄'],
      ['끝', ''],
    ]);
  });
});
