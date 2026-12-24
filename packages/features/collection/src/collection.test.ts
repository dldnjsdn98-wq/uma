import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { CatalogView } from '@uma/data';
import { backupSlices, getStorage, initRuntime, intents, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import collection from './index.ts';
import { setCards, setSupport } from './actions.ts';
import { setCollectionDataLoader } from './data.ts';
import { ownership } from './selectors.ts';
import { ownershipStore } from './store.ts';

/** 카드 2장, 서포트 SSR 2장 + R 1장짜리 작은 카탈로그 */
const cards = new Map([
  ['100101', {}],
  ['100102', {}],
]);
const supports = new Map([
  ['30001', { rarity: 3 }],
  ['30002', { rarity: 3 }],
  ['10001', { rarity: 1, dates: { krDate: '2022-06-20', krEstimated: null, jpDate: null } }],
]);
const catalog = {
  supports: [...supports].map(([id, s]) => ({ id, ...s })),
  card: (id: string) => cards.get(String(id)),
  support: (id: string) => supports.get(String(id)),
} as unknown as CatalogView;
const limitBreak = [
  { rarity: 3, label: 'SSR' as const, levels: [30, 35, 40, 45, 50] },
  { rarity: 2, label: 'SR' as const, levels: [25, 30, 35, 40, 45] },
  { rarity: 1, label: 'R' as const, levels: [20, 25, 30, 35, 40] },
];

const platform = { kind: 'web', has: () => false } as unknown as Platform;
let stop = () => {};
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeAll(async () => {
  setCollectionDataLoader(async () => ({ catalog, limitBreak }));
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([collection]));
});
afterAll(() => stop());

describe('collection 기능', () => {
  it('applyOwnership intent → selector', async () => {
    const r = await intents.send('collection.applyOwnership', {
      cards: ['100101', 'nope'],
      supports: [
        { id: '30001', limitBreak: 2 },
        { id: '30002', limitBreak: null },
        { id: '10001', limitBreak: 0 },
      ],
    });
    expect(r).toEqual({ added: 3, changed: 0 });
    await settle();
    expect(ownership.ready.value).toBe(true);
    expect(ownership.hasCard('100101')).toBe(true);
    expect(ownership.hasCard('100102')).toBe(false);
    expect(ownership.hasSupport('10001')).toBe(true); // R은 항상 보유
    expect(ownership.supportLB('10001')).toBe(4);
    expect(ownership.supportLB('30001')).toBe(2);
    expect(ownership.supportLB('30002')).toBeNull();
    expect(ownership.level('30001')).toBe(40);
    expect(ownership.level('30002')).toBe(30); // 미입력은 0돌로 계산
    expect(ownership.level('10001')).toBe(40);
    expect(ownership.all().ssr.size).toBe(2);

    // 더 낮은 돌파·null은 기존 값을 지우지 않는다
    expect(
      await intents.send('collection.applyOwnership', {
        cards: [],
        supports: [
          { id: '30001', limitBreak: 1 },
          { id: '30002', limitBreak: 3 },
        ],
      }),
    ).toEqual({ added: 0, changed: 1 });
  });

  it('동시에 여러 번 써도 잃지 않는다', async () => {
    await Promise.all([
      setCards(['100102'], true),
      setSupport('30001', true, 4),
      setCards(['100101'], false),
    ]);
    const s = await getStorage().single(ownershipStore).get();
    expect(s.ownedCards).toEqual(['100102']);
    expect(s.ownedSupports.find((x) => x.id === '30001')?.limitBreak).toBe(4);
  });

  it('보유·돌파 입력 → ZIP 내보내기 → 초기화 → 가져오기 하면 그대로 복원', async () => {
    const before = await getStorage().single(ownershipStore).get();
    const { blob } = await exportBackup(backupSlices(), { only: ['collection'] });
    await getStorage().single(ownershipStore).reset();
    await settle();
    expect(ownership.all().cards.size).toBe(0);
    await importBackup(backupSlices(), blob);
    await importBackup(backupSlices(), blob); // 같은 파일을 두 번
    await settle();
    expect(await getStorage().single(ownershipStore).get()).toEqual(before);
    expect(ownership.hasCard('100102')).toBe(true);
    expect(ownership.supportLB('30001')).toBe(4);
  });
});

describe('별명 공개(COL-05)', () => {
  it('cardAliases: Picker keywords에 더하면 별명으로 찾는다', async () => {
    const { matchText } = await import('@uma/core');
    const { cardAliases, CARD_ALIASES } = await import('./selectors.ts');
    expect(cardAliases('100202')).toEqual(CARD_ALIASES['100202']);
    expect(cardAliases('nope')).toEqual([]);
    const keywords = ['サイレンススズカ', '100202', ...cardAliases('100202')];
    expect(matchText('수스즈', ['사일런스 스즈카 [수영복]', ...keywords])).toBe(true);
    expect(matchText('ㅌㅂ', ['트윈 터보', ...cardAliases('106601')])).toBe(true);
  });
});
