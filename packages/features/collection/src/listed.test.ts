import { describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { CatalogView } from '@uma/data';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { releaseNote } from './release-badge.tsx';
import { listedCards, listedSupports, ownership } from './selectors.ts';
import { ownershipStore } from './store.ts';

const today = '2026-12-11';
const card = (id: string, krDate: string | null, krEstimated: string | null) => ({
  id,
  dates: { krDate, krEstimated, jpDate: null },
});
const catalog = {
  cards: [
    card('100101', '2022-06-20', null), // 출시
    card('110902', null, '2026-11-10'), // 출시(추정): 예상일이 7일 이상 지남
    card('120001', null, '2026-12-08'), // 예상(3일 지남): 숨김
    card('120002', '2027-02-01', null), // 출시 예정: 숨김
    card('120003', null, null), // 날짜 없음: 숨김
  ],
  supports: [
    { ...card('30001', '2022-06-20', null), rarity: 3 },
    { ...card('30300', null, '2026-12-20'), rarity: 3 }, // 예상: 숨김
  ],
} as unknown as CatalogView;

describe('listedCards·listedSupports(DOM-08)', () => {
  it('출시·출시(추정)만 보이고, 보유한 카드는 미출시여도 항상 보인다', async () => {
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform: { has: () => false } as unknown as Platform });
    await storage.register([ownershipStore]);

    const ids = (l: { id: string }[]) => l.map((x) => x.id);
    expect(ids(listedCards(catalog, { includeUpcoming: false, today }))).toEqual([
      '100101',
      '110902',
    ]);
    expect(ids(listedCards(catalog, { includeUpcoming: true, today }))).toHaveLength(5);

    await storage.single(ownershipStore).set({
      ownedCards: ['120002', '120003'],
      ownedSupports: [{ id: '30300', limitBreak: null }],
    });
    await expect.poll(() => ownership.hasCard('120003')).toBe(true);
    expect(ids(listedCards(catalog, { includeUpcoming: false, today }))).toEqual([
      '100101',
      '110902',
      '120002',
      '120003',
    ]);
    expect(ids(listedSupports(catalog, { includeUpcoming: false, today }))).toEqual([
      '30001',
      '30300',
    ]);
  });
});

it('한국 미출시로 확인한 카드는 숨기고, 배지는 미출시다(D404)', () => {
  const dates = {
    krDate: null,
    krEstimated: null,
    jpDate: '2025-02-14',
    krUnreleased: true as const,
  };
  const supports = [{ id: '30240', rarity: 3, dates }] as unknown as CatalogView['supports'];
  const seen = (includeUpcoming: boolean) =>
    listedSupports({ supports }, { includeUpcoming, today: '2026-12-30' }).length;
  expect(seen(false)).toBe(0);
  expect(seen(true)).toBe(1);
  expect(releaseNote(dates)).toBe('한국 미출시로 확인함');
});
