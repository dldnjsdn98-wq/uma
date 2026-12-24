import { describe, expect, it } from 'vitest';
import type { LimitBreak } from '@uma/schema';
import {
  applyOwnershipDiff,
  collectionStats,
  levelOf,
  matchSupportFilter,
  supportStatus,
  sanitizeOwnershipDiff,
  setCardsOwned,
  setSupportOwned,
  type SupportFilter,
} from './ownership.ts';
import type { OwnershipState } from './store.ts';

const TABLE = [
  { rarity: 3, label: 'SSR' as const, levels: [30, 35, 40, 45, 50] },
  { rarity: 2, label: 'SR' as const, levels: [25, 30, 35, 40, 45] },
  { rarity: 1, label: 'R' as const, levels: [20, 25, 30, 35, 40] },
];
const empty: OwnershipState = { ownedCards: [], ownedSupports: [] };

describe('레벨', () => {
  it('SSR은 돌파로, 미입력은 0돌로 계산', () => {
    expect([0, 1, 2, 3, 4].map((lb) => levelOf(3, lb as LimitBreak, TABLE))).toEqual([
      30, 35, 40, 45, 50,
    ]);
    expect(levelOf(3, null, TABLE)).toBe(30);
  });
  it('R·SR은 항상 풀돌', () => {
    expect(levelOf(2, 0, TABLE)).toBe(45);
    expect(levelOf(1, null, TABLE)).toBe(40);
  });
});

describe('보유 수정', () => {
  it('카드 일괄 체크·해제(중복 없이)', () => {
    let s = setCardsOwned(empty, ['1', '2', '2'], true);
    expect(s.ownedCards).toEqual(['1', '2']);
    s = setCardsOwned(s, ['2', '3'], true);
    expect(s.ownedCards).toEqual(['1', '2', '3']);
    s = setCardsOwned(s, ['1', '3'], false);
    expect(s.ownedCards).toEqual(['2']);
    expect(setCardsOwned(s, ['2'], true)).toBe(s); // 바뀐 것이 없으면 같은 객체
  });

  it('SSR 보유·돌파', () => {
    let s = setSupportOwned(empty, 'a', true);
    expect(s.ownedSupports).toEqual([{ id: 'a', limitBreak: null }]);
    s = setSupportOwned(s, 'a', true, 3);
    expect(s.ownedSupports).toEqual([{ id: 'a', limitBreak: 3 }]);
    expect(setSupportOwned(s, 'a', true)).toBe(s); // 돌파 생략 → 그대로
    s = setSupportOwned(s, 'b', true, 0);
    s = setSupportOwned(s, 'a', false);
    expect(s.ownedSupports).toEqual([{ id: 'b', limitBreak: 0 }]);
  });
});

describe('collection.applyOwnership', () => {
  const known = {
    isCard: (id: string) => id.length === 6,
    isSsr: (id: string) => id.startsWith('3'),
  };

  it('더하기만 하고, 모르는 id·R·SR은 건너뛴다', () => {
    const start: OwnershipState = {
      ownedCards: ['100101'],
      ownedSupports: [{ id: '30001', limitBreak: 2 }],
    };
    const r = applyOwnershipDiff(
      start,
      {
        cards: ['100101', '100201', 'xx'],
        supports: [
          { id: '30001', limitBreak: 4 },
          { id: '30002', limitBreak: null },
          { id: '10001', limitBreak: 0 },
        ],
      },
      known,
    );
    expect(r.added).toBe(2); // 100201, 30002
    expect(r.changed).toBe(1); // 30001: 2 → 4
    expect(r.state).toEqual({
      ownedCards: ['100101', '100201'],
      ownedSupports: [
        { id: '30001', limitBreak: 4 },
        { id: '30002', limitBreak: null },
      ],
    });
  });

  it('돌파는 큰 값을 남긴다(줄이지 않음)', () => {
    const start: OwnershipState = {
      ownedCards: [],
      ownedSupports: [{ id: '30001', limitBreak: 3 }],
    };
    const r = applyOwnershipDiff(
      start,
      { cards: [], supports: [{ id: '30001', limitBreak: 1 }] },
      known,
    );
    expect(r).toEqual({ state: start, added: 0, changed: 0 });
    const up = applyOwnershipDiff(
      start,
      { cards: [], supports: [{ id: '30001', limitBreak: 4 }] },
      known,
    );
    expect(up.state.ownedSupports).toEqual([{ id: '30001', limitBreak: 4 }]);
    expect(up.changed).toBe(1);
  });

  it('미입력을 숫자로 채우면 changed, 같은 diff 안 중복은 큰 값', () => {
    const start: OwnershipState = {
      ownedCards: [],
      ownedSupports: [{ id: '30001', limitBreak: null }],
    };
    const r = applyOwnershipDiff(
      start,
      {
        cards: [],
        supports: [
          { id: '30001', limitBreak: 2 },
          { id: '30001', limitBreak: null },
          { id: '30002', limitBreak: 1 },
          { id: '30002', limitBreak: 3 },
        ],
      },
      known,
    );
    expect(r.state.ownedSupports).toEqual([
      { id: '30001', limitBreak: 2 },
      { id: '30002', limitBreak: 3 },
    ]);
    expect([r.added, r.changed]).toEqual([1, 1]);
  });

  it('null: 보유 중이면 기존 돌파 유지', () => {
    const start: OwnershipState = {
      ownedCards: [],
      ownedSupports: [{ id: '30001', limitBreak: 3 }],
    };
    const r = applyOwnershipDiff(
      start,
      { cards: [], supports: [{ id: '30001', limitBreak: null }] },
      known,
    );
    expect(r).toEqual({ state: start, added: 0, changed: 0 });
  });
});

describe('applyOwnership payload 정리', () => {
  it('범위 밖 돌파는 모름(null), 잘못된 id는 빼고 나머지는 반영한다', () => {
    expect(
      sanitizeOwnershipDiff({
        cards: ['100101', 7, null, ''],
        supports: [
          { id: '30001', limitBreak: 9 },
          { id: '30002', limitBreak: 2.5 },
          { id: '30003', limitBreak: 3 },
          { id: 30004, limitBreak: 1 },
          null,
          { id: '30005' },
        ],
      }),
    ).toEqual({
      cards: ['100101'],
      supports: [
        { id: '30001', limitBreak: null },
        { id: '30002', limitBreak: null },
        { id: '30003', limitBreak: 3 },
        { id: '30005', limitBreak: null },
      ],
    });
    expect(sanitizeOwnershipDiff(null)).toEqual({ cards: [], supports: [] });
    expect(sanitizeOwnershipDiff({ cards: 'x', supports: {} })).toEqual({
      cards: [],
      supports: [],
    });
  });
});

describe('서포트 필터·통계', () => {
  const lb = new Map<string, LimitBreak>([
    ['s1', 4],
    ['s2', null],
  ]);
  const all: SupportFilter = { types: [], rarity: null, owned: 'all', limitBreak: 'all' };
  const items = [
    { id: 's1', rarity: 3, type: 'speed' },
    { id: 's2', rarity: 3, type: 'wit' },
    { id: 's3', rarity: 3, type: 'speed' },
    { id: 'r1', rarity: 1, type: 'speed' },
  ];
  const ids = (f: Partial<SupportFilter>) =>
    items
      .filter((s) => matchSupportFilter(s, supportStatus(s, lb, s.rarity < 3), { ...all, ...f }))
      .map((s) => s.id);

  it('유형·등급·보유·돌파', () => {
    expect(ids({ types: ['speed'] })).toEqual(['s1', 's3', 'r1']);
    expect(ids({ rarity: 3 })).toEqual(['s1', 's2', 's3']);
    expect(ids({ owned: 'owned' })).toEqual(['s1', 's2', 'r1']); // R은 항상 보유
    expect(ids({ owned: 'unowned' })).toEqual(['s3']);
    expect(ids({ limitBreak: 'unset' })).toEqual(['s2']);
    expect(ids({ limitBreak: 4 })).toEqual(['s1']);
  });

  it('안 나온 R·SR은 보유로 치지 않는다', () => {
    expect(supportStatus({ id: 'r1' }, lb, true)).toEqual({
      limitBreak: 4,
      assumed: true,
    });
    expect(supportStatus({ id: 'r1' }, lb, false)).toBeUndefined();
    const r = { id: 'r1', rarity: 1, type: 'speed' };
    expect(matchSupportFilter(r, undefined, { ...all, owned: 'owned' })).toBe(false);
    expect(matchSupportFilter(r, undefined, { ...all, owned: 'unowned' })).toBe(true);
  });

  it('통계: 보유 수는 원시 개수, 풀돌·미입력', () => {
    expect(
      collectionStats(
        {
          ownedCards: ['a', 'b'],
          ownedSupports: [
            { id: 's1', limitBreak: 4 },
            { id: 's2', limitBreak: null },
            { id: 's4', limitBreak: 1 },
          ],
        },
        { cards: 10, ssr: 20 },
      ),
    ).toEqual({
      cardsTotal: 10,
      ssrTotal: 20,
      cardsOwned: 2,
      ssrOwned: 3,
      ssrFull: 1,
      ssrUnset: 1,
    });
  });
});
