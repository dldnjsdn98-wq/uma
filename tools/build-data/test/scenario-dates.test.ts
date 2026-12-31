/** 시나리오 한국 시작일이 함께 나온 카드의 한국 출시일과 맞는지(서로 다른 목록의 교차 확인) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CardsFile, ScenariosFile, SupportsFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const read = <T extends { items: unknown[] }>(f: string): T['items'] =>
  readJson<T>(path.join(GENERATED, f)).items;
const scenarios = read<ScenariosFile>('scenarios.json');
const released = [...read<CardsFile>('cards.json'), ...read<SupportsFile>('supports.json')];

describe('시나리오 시작일', () => {
  it('무인도까지 11개는 한국·일본 날짜가 모두 확정이다', () => {
    const confirmed = scenarios.filter((s) => s.dates.krDate);
    expect(confirmed.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(confirmed.filter((s) => !s.dates.jpDate || s.dates.krEstimated)).toEqual([]);
  });
  it('일본에서 시작일에 함께 나온 카드는 한국에서도 시작일에 나왔다', () => {
    for (const { id, dates } of scenarios) {
      if (!dates.krDate) continue;
      const together = released.filter((c) => c.dates.jpDate === dates.jpDate);
      expect(together.length, id).toBeGreaterThan(0);
      expect(new Set(together.map((c) => c.dates.krDate)), id).toEqual(new Set([dates.krDate]));
    }
  });
});
