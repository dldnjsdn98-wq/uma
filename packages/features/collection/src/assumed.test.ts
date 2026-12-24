import { computed, type Signal } from '@preact/signals';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CatalogView } from '@uma/data';
import type { Platform } from '@uma/platform';
import { initRuntime, startFeatures, todayKst } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import collection from './index.ts';
import { setCollectionDataLoader } from './data.ts';
import { ownership } from './selectors.ts';

// 일정 보정이 낸 예상일(없으면 그대로). 보정 계산은 shell·domain의 테스트가 본다
const { estimate } = await vi.hoisted(async () => {
  const { signal } = await import('@preact/signals');
  return { estimate: signal<string | null>(null) };
});
vi.mock('@uma/feature-shell/selectors', async (orig) => ({
  ...(await orig<object>()),
  krDates: (d: { krEstimated: string | null }) =>
    d.krEstimated && estimate.value ? { ...d, krEstimated: estimate.value } : d,
}));

/** "R·SR은 모두 보유" 가정은 한국에 나온 카드에만 쓴다. 출시 판정은 목록과 같은 기준(DOM-08) */
const dates = (krDate: string | null, krEstimated: string | null, jpDate = '2025-09-09') => ({
  krDate,
  krEstimated,
  jpDate,
});
const supports = new Map([
  ['10001', { rarity: 1, dates: dates('2022-06-20', null) }],
  ['20091', { rarity: 2, dates: dates('2026-12-29', null) }], // 확정
  ['20090', { rarity: 2, dates: dates(null, '2026-12-29') }], // 예상(실제 카드)
  ['20099', { rarity: 2, dates: dates(null, null) }],
  ['30270', { rarity: 3, dates: dates('2026-12-29', null) }],
]);
const catalog = {
  supports: [...supports].map(([id, s]) => ({ id, ...s })),
  card: () => undefined,
  support: (id: string) => supports.get(id),
} as unknown as CatalogView;
const limitBreak = [
  { rarity: 3, label: 'SSR' as const, levels: [30, 35, 40, 45, 50] },
  { rarity: 2, label: 'SR' as const, levels: [25, 30, 35, 40, 45] },
  { rarity: 1, label: 'R' as const, levels: [20, 25, 30, 35, 40] },
];
const today = todayKst as Signal<string>;
const real = today.value;
let stop = () => {};

beforeAll(async () => {
  setCollectionDataLoader(async () => ({ catalog, limitBreak }));
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as unknown as Platform,
  });
  ({ stop } = await startFeatures([collection]));
  await vi.waitFor(() => expect(ownership.ready.value).toBe(true));
});
afterAll(() => {
  today.value = real;
  stop();
});

describe('R·SR 보유 가정과 출시일', () => {
  const held = computed(() => [...supports.keys()].filter((id) => ownership.hasSupport(id)));

  it('안 나온 R·SR은 미보유, 날짜가 되면 저절로 보유가 된다', () => {
    today.value = '2026-12-28';
    expect(held.value).toEqual(['10001']);
    expect(ownership.supportLB('20091')).toBeUndefined();
    expect(ownership.level('20091')).toBeUndefined();

    today.value = '2026-12-29'; // 확정 날짜
    expect(held.value).toEqual(['10001', '20091']);
    expect(ownership.supportLB('20091')).toBe(4);
    expect(ownership.level('20091')).toBe(45);

    today.value = '2027-01-04'; // 예상일 6일 뒤: 아직 예상
    expect(held.value).toEqual(['10001', '20091']);
    today.value = '2027-01-05'; // 7일 뒤: 출시(추정)
    expect(held.value).toEqual(['10001', '20091', '20090']);
  });

  it('일정 보정을 바꾸면 따라 바뀐다', () => {
    today.value = '2026-12-28';
    expect(held.value).toEqual(['10001']);
    estimate.value = '2026-12-01'; // 보정으로 예상일이 앞당겨짐 → 출시(추정)
    expect(held.value).toEqual(['10001', '20090']);
    estimate.value = null;
    expect(held.value).toEqual(['10001']);
  });

  it('나온 R·SR이 달라지면 all().ssr도 새 객체가 된다(덱·미래시가 이것으로 다시 계산한다)', () => {
    today.value = '2026-12-27';
    const map = () => ownership.all().ssr;
    const before = map();
    today.value = '2026-12-28'; // 날짜만 바뀌고 나온 카드는 그대로
    expect(map()).toBe(before);
    estimate.value = '2026-12-01'; // 일정 보정을 화면보다 늦게 읽은 경우
    const calibrated = map();
    expect(calibrated).not.toBe(before);
    estimate.value = null;
    today.value = '2026-12-29';
    expect(map()).not.toBe(calibrated);
  });

  it('SSR은 출시일과 관계없이 등록한 것만', async () => {
    const { setSupport } = await import('./actions.ts');
    today.value = '2026-12-28';
    await setSupport('30270', true, 2);
    await expect.poll(() => ownership.supportLB('30270')).toBe(2);
    expect(held.value).toEqual(['10001', '30270']);
  });
});
