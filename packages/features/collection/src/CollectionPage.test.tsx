// @vitest-environment jsdom
/** 보유 화면의 동작(작은 카탈로그, 저장소는 메모리) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type { CatalogView } from '@uma/data';
import type { Platform } from '@uma/platform';
import { getStorage, initRuntime, todayKst } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import type { Signal } from '@preact/signals';
import type * as SearchModule from './search.ts';
import CollectionPage from './CollectionPage.tsx';
import { setCollectionDataLoader, type CollectionData } from './data.ts';
import { ownershipStore, type OwnershipState } from './store.ts';

const { includeAll } = await vi.hoisted(async () => {
  const { signal } = await import('@preact/signals');
  return { includeAll: signal(false) }; // 설정 '미출시 항목 포함'
});
vi.mock('@uma/feature-shell/selectors', async (orig) => ({
  ...(await orig<object>()),
  includeUnreleased: includeAll,
}));

const search_ = vi.hoisted(() => ({ calls: 0 }));
vi.mock('./search.ts', async (orig) => {
  const real = await orig<typeof SearchModule>();
  return {
    ...real,
    matchItem: (...a: Parameters<typeof real.matchItem>) => (search_.calls++, real.matchItem(...a)),
  };
});

const released = { jpDate: '2021-01-01', krDate: '2022-06-20', krEstimated: null };
const estimated = { jpDate: '2021-01-01', krDate: null, krEstimated: '2022-06-20' };
const upcoming = { jpDate: '2090-01-01', krDate: null, krEstimated: '2091-01-01' };

const item = (id: string, name: string, title: string, dates: object = released) => ({
  id,
  display: { name, title, label: `${name} [${title}]` },
  nameJa: `ja-${name}`,
  titleJa: `ja-${title}`,
  dates,
});
const support = (id: string, name: string, rarity: number, type: string, dates?: object) => ({
  ...item(id, name, `의상${id}`, dates),
  rarity,
  type,
});

const cards = [
  item('100101', '스페셜 위크', '기본'),
  item('100102', '스페셜 위크', '여름', estimated),
  item('100103', '스페셜 위크', '미래', upcoming),
  item('100201', '사일런스 스즈카', '기본'),
];
const characters = [
  { id: '1001', displayName: '스페셜 위크', cardIds: ['100101', '100102', '100103'] },
  { id: '1002', displayName: '사일런스 스즈카', cardIds: ['100201'] },
  { id: '1003', displayName: '미출시 캐릭터', cardIds: ['100301'] },
];
const supports = [
  support('30001', '키타산 블랙', 3, 'speed'),
  support('30002', '슈퍼 크릭', 3, 'stamina'),
  support('20001', '파인 모션', 2, 'wit'),
  support('10001', '타즈나', 1, 'friend'),
];
const limitBreak = [{ rarity: 3, label: 'SSR', levels: [30, 35, 40, 45, 50] }];
const data = (over: object = {}) =>
  ({
    catalog: {
      cards,
      characters,
      supports,
      card: (id: string) => cards.find((c) => c.id === id),
      support: (id: string) => supports.find((s) => s.id === id),
      ...over,
    } as unknown as CatalogView,
    limitBreak,
  }) as unknown as CollectionData;

async function open(
  subpath: 'cards' | 'supports',
  state: OwnershipState = { ownedCards: [], ownedSupports: [] },
  over?: object,
) {
  setCollectionDataLoader(async () => data(over));
  await getStorage().single(ownershipStore).set(state);
  render(<CollectionPage subpath={subpath} query={new URLSearchParams()} />);
  await waitFor(() => expect(screen.getByRole('searchbox')).toBeTruthy());
}
const saved = () => getStorage().single(ownershipStore).get();
const button = (name: string) => screen.getByRole('button', { name });
const click = (el: Element) => act(async () => void fireEvent.click(el));
const search = (text: string) =>
  act(async () => void fireEvent.input(screen.getByRole('searchbox'), { target: { value: text } }));
/** 격자의 타일을 "이름/부제/보유(o·x)"로 */
const tiles = (root: ParentNode = document) =>
  [...root.querySelectorAll('.uma-image-card')].map((el) =>
    [
      el.querySelector('.uma-image-card__title')?.textContent,
      el.querySelector('.uma-image-card__subtitle')?.textContent,
      el.classList.contains('uma-image-card--unowned') ? 'x' : 'o',
    ]
      .filter(Boolean)
      .join('/'),
  );

// persisted는 처음 붙은 저장소를 계속 쓴다: 파일 전체가 저장소 하나를 쓰고 테스트마다 값을 새로 넣는다
beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform: { kind: 'web', has: () => false } as unknown as Platform });
  await storage.register([ownershipStore]);
});
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('육성 우마무스메', () => {
  it('출시한 카드와 보유한 카드를 보이고, 누르면 보유가 바뀐다', async () => {
    await open('cards', { ownedCards: ['100201'], ownedSupports: [] });
    expect(tiles()).toEqual(['스페셜 위크/기본/x', '스페셜 위크/여름/x', '사일런스 스즈카/기본/o']);
    expect(screen.getByText('3종')).toBeTruthy();
    // 한국 출시일을 모르고 예상일이 지난 카드만 "출시(추정)"
    expect(screen.getAllByText('출시(추정)')).toHaveLength(1);

    await click(screen.getAllByRole('button', { name: /스페셜 위크/ })[0]!);
    await waitFor(() => expect(tiles()[0]).toBe('스페셜 위크/기본/o'));
    expect((await saved()).ownedCards).toEqual(['100201', '100101']);
    await click(screen.getAllByRole('button', { name: /스페셜 위크/ })[0]!);
    await waitFor(() => expect(tiles()[0]).toBe('스페셜 위크/기본/x'));
  });

  it('검색·보유 필터', async () => {
    await open('cards', { ownedCards: ['100101'], ownedSupports: [] });
    await click(button('보유'));
    expect(tiles()).toEqual(['스페셜 위크/기본/o']);
    await click(button('미보유'));
    expect(tiles()).toEqual(['스페셜 위크/여름/x', '사일런스 스즈카/기본/x']);
    await search('스즈카');
    expect(tiles()).toEqual(['사일런스 스즈카/기본/x']);
    await search('없는 이름');
    expect(screen.getByText('조건에 맞는 카드가 없어요')).toBeTruthy();
    expect(screen.getByText('0종')).toBeTruthy();
    await search('');
    await click(button('미보유')); // 다시 누르면 전체
    expect(tiles()).toHaveLength(3);
  });

  it('캐릭터별: 보이는 의상만 세고, 드로어에서 한꺼번에 바꾼다', async () => {
    await open('cards', { ownedCards: ['100101'], ownedSupports: [] });
    await click(screen.getByRole('radio', { name: '캐릭터별' }));
    expect(tiles()).toEqual(['스페셜 위크/2벌 중 1벌/o', '사일런스 스즈카/1벌 중 0벌/x']);

    await click(screen.getByRole('button', { name: /스페셜 위크/ }));
    const drawer = screen.getByRole('dialog', { name: '스페셜 위크' });
    expect(tiles(drawer)).toEqual(['기본/o', '여름/x']);
    await click(within(drawer).getByRole('button', { name: '모두 보유' }));
    await waitFor(() => expect(tiles(drawer)).toEqual(['기본/o', '여름/o']));

    // 목록에서 걸러져도 열린 드로어는 남는다
    await search('스즈카');
    expect(tiles(screen.getByRole('dialog', { name: '스페셜 위크' }))).toHaveLength(2);

    await click(within(drawer).getByRole('button', { name: '모두 해제' }));
    await waitFor(async () => expect((await saved()).ownedCards).toEqual([]));
    await click(within(drawer).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('긴 목록은 48장씩 그리고, 검색을 바꾸면 처음부터 다시 그린다', async () => {
    let reachEnd: (() => void) | null = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (es: { isIntersecting: boolean }[]) => void) {
          reachEnd = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const many = Array.from({ length: 60 }, (_, i) => item(`${200000 + i}`, `카드${i}`, '기본'));
    await open('cards', undefined, { cards: many });
    expect(tiles()).toHaveLength(48);
    expect(document.querySelector('.collection-sentinel')).toBeTruthy();
    await waitFor(() => expect(reachEnd).not.toBeNull()); // effect는 그린 뒤에 돈다
    await act(async () => reachEnd!());
    expect(tiles()).toHaveLength(60);
    expect(document.querySelector('.collection-sentinel')).toBeNull();
    await search('카드');
    expect(tiles()).toHaveLength(48);
  });
});

it('캐릭터별로 바꿨다가 의상별로 돌아와도 격자 끝을 계속 지켜본다', async () => {
  let watched: Element | null = null;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe(el: Element) {
        watched = el;
      }
      disconnect() {}
    },
  );
  const many = Array.from({ length: 60 }, (_, i) => item(`${200000 + i}`, `카드${i}`, '기본'));
  const chars = many.map((c) => ({ id: `c${c.id}`, displayName: c.id, cardIds: [c.id] }));
  await open('cards', undefined, { cards: many, characters: chars });
  await waitFor(() => expect(watched).not.toBeNull());
  await click(screen.getByRole('radio', { name: '캐릭터별' }));
  await click(screen.getByRole('radio', { name: '의상별' }));
  expect(watched).toBe(document.querySelector('.collection-sentinel'));
});

/** 관찰을 시작하면 바로 한 번 알리는 관찰자(브라우저와 같음). inRange가 끝 표시가 범위 안인지 정한다 */
function stubObserver(inRange: () => boolean) {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      live = true;
      constructor(readonly cb: (es: { isIntersecting: boolean }[]) => void) {}
      observe(el: Element) {
        setTimeout(() => {
          if (this.live && el.isConnected) this.cb([{ isIntersecting: inRange() }]);
        });
      }
      disconnect() {
        this.live = false;
      }
    },
  );
}

it('캐릭터별 목록도 끝에 가까워지면 더 그린다(D14)', async () => {
  let near = false;
  stubObserver(() => near);
  const many = Array.from({ length: 120 }, (_, i) => item(`${200000 + i}`, `카드${i}`, '기본'));
  const chars = many.map((c) => ({ id: `c${c.id}`, displayName: c.id, cardIds: [c.id] }));
  await open('cards', undefined, { cards: many, characters: chars });
  near = true;
  await click(screen.getByRole('radio', { name: '캐릭터별' }));
  await waitFor(() => expect(tiles()).toHaveLength(120));
});

it('한 묶음을 그려도 끝이 아직 범위 안이면 이어서 그린다(D14, 큰 화면)', async () => {
  stubObserver(() => tiles().length < 150);
  const many = Array.from({ length: 300 }, (_, i) => item(`${200000 + i}`, `카드${i}`, '기본'));
  await open('cards', undefined, { cards: many });
  await waitFor(() => expect(tiles()).toHaveLength(192));
  await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
  expect(tiles()).toHaveLength(192); // 범위를 벗어나면 멈춘다
});

describe('서포트 카드', () => {
  const owned: OwnershipState = {
    ownedCards: [],
    ownedSupports: [{ id: '30001', limitBreak: null }],
  };

  it('등급·유형·돌파·보유로 거르고, 등급은 [필터 지우기]에 남는다', async () => {
    await open('supports', owned);
    expect(tiles()).toEqual(['키타산 블랙/스피드 의상30001/o', '슈퍼 크릭/스태미나 의상30002/x']);
    await click(button('스태미나'));
    expect(tiles()).toEqual(['슈퍼 크릭/스태미나 의상30002/x']);
    await click(button('보유'));
    expect(tiles()).toEqual([]);
    await click(button('필터 지우기'));
    expect(tiles()).toHaveLength(2);

    await act(
      async () =>
        void fireEvent.change(screen.getByRole('combobox', { name: '돌파' }), {
          target: { value: 'unset' },
        }),
    );
    expect(tiles()).toEqual(['키타산 블랙/스피드 의상30001/o']);
    await click(screen.getByRole('radio', { name: 'R' }));
    expect(tiles()).toEqual([]);
    await click(button('필터 지우기'));
    // R은 항상 보유로 보이고 누를 수 없다
    expect(tiles()).toEqual(['타즈나/친구 의상10001/o']);
    expect(screen.queryByRole('button', { name: /타즈나/ })).toBeNull();
    await click(screen.getByRole('radio', { name: '전체' }));
    expect(tiles()).toHaveLength(4);
  });

  it('드로어에서 보유와 돌파를 바꾼다', async () => {
    await open('supports', owned);
    expect(document.querySelectorAll('.collection-badge--bottom')).toHaveLength(1);
    await click(screen.getByRole('button', { name: /슈퍼 크릭/ }));
    const drawer = screen.getByRole('dialog', { name: '슈퍼 크릭' });
    const sw = () => within(drawer).getByRole('switch', { name: '보유' }) as HTMLInputElement;
    expect(drawer.textContent).not.toContain('Lv');

    // 돌파를 고르면 보유도 켜진다
    await click(within(drawer).getByRole('radio', { name: '3' }));
    await waitFor(() => expect(drawer.textContent).toContain('45'));
    expect((await saved()).ownedSupports).toContainEqual({ id: '30002', limitBreak: 3 });
    await click(within(drawer).getByRole('radio', { name: '미입력' }));
    await waitFor(() => expect(drawer.textContent).toContain('30'));
    expect((await saved()).ownedSupports).toContainEqual({ id: '30002', limitBreak: null });
    await click(sw());
    await waitFor(() => expect(drawer.textContent).not.toContain('Lv'));
    expect((await saved()).ownedSupports).toEqual(owned.ownedSupports);
  });
});

describe('출시(추정)의 예상일과 근거를 서랍에 글자로 적는다(D63, 폰에서는 title을 못 읽음)', () => {
  const note = '한국 출시일 미확인, 예상 2022-06-20(기본 모델)';

  it('캐릭터 서랍: 해당하는 의상만 의상 이름과 함께', async () => {
    await open('cards');
    await click(screen.getByRole('radio', { name: '캐릭터별' }));
    await click(screen.getByRole('button', { name: /스페셜 위크/ }));
    const list = within(screen.getByRole('dialog')).getByRole('list', { name: '한국 출시일' });
    expect([...list.children].map((li) => li.textContent)).toEqual([`여름${note}`]);
    await click(screen.getByRole('button', { name: /사일런스 스즈카/ }));
    expect(within(screen.getByRole('dialog')).queryByRole('list')).toBeNull();
  });

  it('서포트 서랍: 출시일을 아는 카드에는 적지 않는다', async () => {
    await open('supports', undefined, {
      supports: [...supports, support('30003', '추정 카드', 3, 'guts', estimated)],
    });
    await click(screen.getByRole('button', { name: /추정 카드/ }));
    expect(within(screen.getByRole('dialog')).getByText(note)).toBeTruthy();
    await click(screen.getByRole('button', { name: /슈퍼 크릭/ }));
    expect(within(screen.getByRole('dialog')).queryByText(/한국 출시일 미확인/)).toBeNull();
  });
});

describe('미출시 카드의 배지와 설명(미출시 항목 포함)', () => {
  // 2026-12-29에 나오는 실제 카드: 108101·30270은 날짜 확정, 20090은 예상
  const confirmed = { jpDate: '2025-09-09', krDate: '2026-12-29', krEstimated: null };
  const guess = { jpDate: '2025-09-09', krDate: null, krEstimated: '2026-12-29' };
  const unknown = { jpDate: null, krDate: null, krEstimated: null };
  const newCards = {
    cards: [
      item('108101', '에스푸아르 시티', 'Red Devil Gear', confirmed),
      item('108102', '에스푸아르 시티', '먼 의상', { ...guess, krEstimated: '2028-01-19' }),
      item('108103', '에스푸아르 시티', '모르는 의상', unknown),
    ],
    characters: [
      { id: '1081', displayName: '에스푸아르 시티', cardIds: ['108101', '108102', '108103'] },
    ],
    supports: [
      support('30270', '다이이치 루비', 3, 'speed', confirmed),
      support('20090', '비코 페가수스', 2, 'power', guess),
    ],
  };
  const setToday = (d: string) => act(async () => void ((todayKst as Signal<string>).value = d));
  /** 출시 배지만(아래쪽 "미입력" 배지는 뺀다) */
  const badges = () =>
    [...document.querySelectorAll('.collection-badge:not(.collection-badge--bottom)')].map(
      (b) => b.textContent,
    );
  const real = todayKst.value;

  beforeEach(async () => {
    includeAll.value = true;
    await setToday('2026-12-24');
  });
  afterEach(async () => {
    includeAll.value = false;
    await setToday(real);
  });

  it('확정은 출시 날짜, 예상은 예상 날짜로 나눠 적고, 올해가 아니면 연도를 붙인다', async () => {
    await open('cards', undefined, newCards);
    expect(badges()).toEqual(['12/29 출시', '예상 2028/1/19', '출시일 모름']);
    cleanup();
    await open('supports', undefined, newCards);
    await click(screen.getByRole('radio', { name: '전체' }));
    expect(badges()).toEqual(['12/29 출시', '예상 12/29']);
  });

  it('출시일이 되면 확정 배지가 없어지고, 예상일은 7일이 지나야 출시(추정)이 된다', async () => {
    await open('supports', undefined, newCards);
    await click(screen.getByRole('radio', { name: '전체' }));
    await setToday('2026-12-28');
    expect(badges()).toEqual(['12/29 출시', '예상 12/29']);
    await setToday('2026-12-29');
    expect(badges()).toEqual(['예상 12/29']);
    await setToday('2027-01-04');
    expect(badges()).toEqual(['예상 2026/12/29']);
    await setToday('2027-01-05');
    expect(badges()).toEqual(['출시(추정)']);
  });

  it('직접 보유로 등록한 카드에는 달지 않는다(R·SR의 보유 가정은 등록이 아님)', async () => {
    await open(
      'supports',
      { ownedCards: [], ownedSupports: [{ id: '30270', limitBreak: 0 }] },
      newCards,
    );
    await click(screen.getByRole('radio', { name: '전체' }));
    expect(badges()).toEqual(['예상 12/29']);
    cleanup();
    await open('cards', { ownedCards: ['108101'], ownedSupports: [] }, newCards);
    expect(badges()).toEqual(['예상 2028/1/19', '출시일 모름']);
  });

  it('서랍에는 확정과 예상을 나눠 글자로 적고, 보유로 바꿔도 남는다', async () => {
    await open('cards', undefined, newCards);
    await click(screen.getByRole('radio', { name: '캐릭터별' }));
    await click(screen.getByRole('button', { name: /에스푸아르 시티/ }));
    const list = within(screen.getByRole('dialog')).getByRole('list', { name: '한국 출시일' });
    expect([...list.children].map((li) => li.textContent)).toEqual([
      'Red Devil Gear한국 출시 2026-12-29(확정)',
      '먼 의상한국 출시일 미확인, 예상 2028-01-19(기본 모델)',
      '모르는 의상한국 출시일 미확인, 예상할 자료 없음',
    ]);
    cleanup();
    await open('supports', undefined, newCards);
    await click(screen.getByRole('button', { name: /다이이치 루비/ }));
    const drawer = screen.getByRole('dialog');
    await click(within(drawer).getByRole('switch', { name: '보유' }));
    await waitFor(() => expect(badges()).toEqual([]));
    expect(within(drawer).getByText('한국 출시 2026-12-29(확정)')).toBeTruthy();
  });
});

describe('다시 거르기(D264)', () => {
  /** act 동안 목록을 다시 거르느라 검색어를 맞춰 본 횟수 */
  const calls = async (act: () => Promise<unknown>) => {
    search_.calls = 0;
    await act();
    return search_.calls;
  };
  it('서랍을 여닫거나 더 그릴 때는 거르지 않고, 조건이 바뀌면 거른다', async () => {
    await open('cards');
    await click(screen.getByRole('radio', { name: '캐릭터별' }));
    expect(await calls(() => click(screen.getByRole('button', { name: /스페셜 위크/ })))).toBe(0);
    expect(await calls(() => click(button('닫기')))).toBe(0);
    expect(await calls(() => search('스즈카'))).toBeGreaterThan(0);
    cleanup();
    await open('supports');
    expect(await calls(() => click(screen.getByRole('button', { name: /슈퍼 크릭/ })))).toBe(0);
    expect(await calls(() => click(button('닫기')))).toBe(0);
    expect(await calls(() => click(button('스태미나')))).toBeGreaterThan(0);
  });
});

it('불러오기에 실패하면 다시 시도할 수 있다', async () => {
  let fail = true;
  setCollectionDataLoader(async () => {
    if (fail) throw new Error('offline');
    return data();
  });
  render(<CollectionPage subpath="cards" query={new URLSearchParams()} />);
  await waitFor(() => expect(screen.getByText('데이터를 불러오지 못했어요')).toBeTruthy());
  fail = false;
  await click(button('다시 시도'));
  await waitFor(() => expect(tiles()).toHaveLength(3));
});

it('저장에 실패하면 알린다', async () => {
  await open('cards');
  vi.spyOn(getStorage().backend, 'put').mockRejectedValue(new Error('quota'));
  await click(screen.getAllByRole('button', { name: /스페셜 위크/ })[0]!);
  await waitFor(() =>
    expect(toast.visible.value.map((t) => t.message)).toEqual([
      '저장하지 못했어요. 다시 시도해 주세요',
    ]),
  );
  toast.clear();
});
