/**
 * 미래시 id 안정화(전체 코드 리뷰 보통 5): 픽업·트레이닝 패스 id에 날짜(추정일)가 들어가지 않고,
 * 옛 id는 prevIds로 남는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FutureBannersFile, FutureIncomeFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { attachPrevIds } from '../src/steps/future';

const read = <T>(rel: string): T =>
  JSON.parse(fs.readFileSync(path.join(GENERATED, rel), 'utf8')) as T;

describe('attachPrevIds', () => {
  it('별칭 표의 옛 id를 prevIds로 붙인다', () => {
    const warnings: string[] = [];
    const out = attachPrevIds(
      [{ id: 'b-aaaaaa' }, { id: 'b-bbbbbb' }],
      { 'b-aaaaaa': ['b-2026-01-01-aaaaaa'], 'b-gone': ['b-2025-01-01-gone'] },
      '픽업',
      warnings,
    );
    expect(out).toEqual([{ id: 'b-aaaaaa', prevIds: ['b-2026-01-01-aaaaaa'] }, { id: 'b-bbbbbb' }]);
    expect(warnings).toEqual(['픽업: 별칭 표에 있지만 산출물에 없는 id 1건: b-gone']);
  });

  it('옛 id가 지금 id와 겹치거나 id가 중복이면 실패한다', () => {
    expect(() => attachPrevIds([{ id: 'a' }, { id: 'b' }], { a: ['b'] }, '픽업', [])).toThrow(
      /겹침/,
    );
    expect(() => attachPrevIds([{ id: 'a' }, { id: 'a' }], {}, '픽업', [])).toThrow(/중복/);
  });
});

describe('생성 데이터', () => {
  const banners = read<FutureBannersFile>('future/banners.json').items;
  const income = read<FutureIncomeFile>('future/income.json').items;
  const fullDate = /\d{4}-\d{2}-\d{2}/;

  it('픽업 id에 날짜가 없고, 모두 옛 id(prevIds)를 가진다', () => {
    for (const b of banners) {
      expect(b.id, b.id).not.toMatch(fullDate);
      expect(b.prevIds?.length, b.id).toBe(1);
    }
    expect(banners.find((b) => b.prevIds?.includes('b-2026-12-13-40c7c1'))?.id).toBe('b-40c7c1');
  });

  it('트레이닝 패스 id는 달(yyyy-mm)만 쓴다', () => {
    const pass = income.filter((i) => i.category === 'training-pass');
    expect(pass.length).toBeGreaterThan(0);
    for (const p of pass) expect(p.id).toMatch(/^training-pass-\d{4}-\d{2}(-\d+)?$/);
    expect(pass.find((p) => p.id === 'training-pass-2025-06')?.prevIds).toEqual([
      'training-pass-2025-06-14',
    ]);
  });
});
