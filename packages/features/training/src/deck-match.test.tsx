// @vitest-environment jsdom
/** 시작 화면의 덱을 저장한 덱과 잇기(TRN-11). 카드 번호와 선택지는 지어낸 것이다 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import type * as CaptureNs from '@uma/capture';
import type { DeckSelection } from '@uma/feature-deck/selectors';
import type { Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { matchSavedDeck, nearDeck } from './deck-match.ts';
import type * as MatchNs from './deck-match-state.ts';
import { DeckMatch } from './DeckMatch.tsx';
import { lastScenario } from './last-scenario.ts';
import { m } from './messages.ts';
import type * as PastNs from './past-plan.ts';
import type * as StateNs from './state.ts';

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    skills: signal(null),
    tiers: signal(null),
    skillNames: signal([]),
    deckEvents: signal(null),
    scenarios: signal([]),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: () => undefined, support: () => undefined },
  };
});
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  createCapturePipeline: () => ({
    run: () => new Promise<void>(() => {}),
    pause() {},
    resume() {},
    stop() {},
  }),
}));
vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { deckSelection: signal(null) };
});

const FACTOR = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
const MAIN = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
const choice = (cardId: string) => ({
  cardId,
  eventId: `e-${cardId}`,
  choiceIndex: 0,
  skillIds: ['s'],
});
const saved: DeckSelection = {
  trainee: 'uma',
  mainDeck: MAIN,
  factorDeck: FACTOR,
  eventChoices: [choice('f1'), choice('f6')],
};
const swap = (...ids: (string | null)[]) => [...FACTOR.slice(0, 6 - ids.length), ...ids];

describe('견주기', () => {
  const match = (supports: (string | null)[], trainee: string | null = 'uma', over = {}) =>
    matchSavedDeck({ supports, trainee }, { ...saved, ...over });
  it('똑같을 때만 same. 칸 순서는 보지 않는다', () => {
    expect(match([...FACTOR].reverse())).toEqual({ kind: 'same', deck: 'factor' });
    expect(match(MAIN, 'other')).toEqual({ kind: 'same', deck: 'main' });
    expect(match(FACTOR, 'uma', { mainDeck: FACTOR })).toBeNull();
    expect(matchSavedDeck({ supports: FACTOR, trainee: 'uma' }, null)).toBeNull();
  });
  it('한두 장이 다르거나 못 읽었으면 near, 육성마가 다르거나 덱을 다 채우지 않았으면 없음', () => {
    expect(match(FACTOR, null)).toEqual({ kind: 'near', changed: 0, unread: 0 });
    expect(match(swap('x'))).toEqual({ kind: 'near', changed: 1, unread: 0 });
    expect(match(swap(null, 'x'))).toEqual({ kind: 'near', changed: 1, unread: 1 });
    expect(match(swap('x', 'y', 'z'))).toBeNull();
    expect(match(FACTOR, 'other')).toBeNull();
    // 읽은 네 장이 두 덱에 모두 있으면 어느 쪽인지 모른다
    expect(match(swap(null, null))).toEqual({ kind: 'near', changed: 0, unread: 2 });
    expect(match(swap(null, null), 'uma', { mainDeck: swap('x', 'y') })).toBeNull();
    expect(match(FACTOR, 'uma', { trainee: null })).toBeNull();
    expect(match(FACTOR, 'uma', { factorDeck: swap(null) })).toBeNull();
    expect(match([null, null, null, null, null, null], null)).toBeNull();
  });
  it('불러와도 읽은 카드는 두고, 없는 카드의 선택지는 넣지 않는다', () => {
    expect(nearDeck({ supports: swap('x') }, saved)).toEqual({
      deck: { trainee: 'uma', supports: swap('x') },
      choices: [choice('f1')],
    });
    expect(nearDeck({ supports: swap(null) }, saved)).toEqual({
      deck: { trainee: 'uma', supports: FACTOR },
      choices: saved.eventChoices,
    });
    // 바꾼 카드가 있으면 못 읽은 칸이 무엇인지 모른다
    expect(nearDeck({ supports: swap(null, 'x') }, saved).deck.supports).toEqual(swap(null, 'x'));
  });
});

let S: typeof StateNs;
let K: typeof MatchNs;
let selection: Signal<DeckSelection | null>;
beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({
    storage,
    platform: {
      kind: 'web',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
    } as unknown as Platform,
  });
  await storage.register((await import('./index.ts')).default.storage!);
  S = await import('./state.ts');
  K = await import('./deck-match-state.ts');
  selection = (await import('@uma/feature-deck/selectors')).deckSelection as typeof selection;
  K.wireDeckMatch();
});
const seen = (supports: (string | null)[], trainee: string | null = 'uma', key = 's1') =>
  S.append({ kind: 'deck-seen', deck: { trainee, supports } }, `${S.live.value!.conn}:deck:${key}`);
beforeEach(async () => {
  selection.value = saved;
  await S.startSession();
  await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
});
afterEach(() => {
  cleanup();
  S.stopLive();
});
const got = () => [S.state.value.purpose, S.state.value.planned.map((x) => x.cardId)];
const click = (name: string) =>
  act(() => void fireEvent.click(screen.getByRole('button', { name })));

describe('저절로 잇기', () => {
  it('인자작 덱과 같으면 선택지와 목적을 불러오고, 되돌리면 그 육성에서는 다시 하지 않는다', () => {
    seen(FACTOR);
    expect(got()).toEqual(['factor', ['f1', 'f6']]);
    // 덱을 불러오며 정한 것이라 사용자가 고른 목적은 아니다
    expect(S.purposeDecided()).toBe(false);
    render(<DeckMatch />);
    expect(screen.getByText(m.match.linked.factor)).toBeTruthy();
    click(m.match.undo);
    expect(got()).toEqual([null, []]);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => seen(FACTOR, 'uma', 's2'));
    expect(got()).toEqual([null, []]);
  });
  it('본육성 덱과 같으면 목적만 채운다', () => {
    seen(MAIN, 'other');
    expect(got()).toEqual(['main', []]);
    expect(K.linkedDeck.value).toBe('main');
  });
  it('사용자가 정한 것이 있으면 하지 않는다', () => {
    S.setPurpose('main');
    seen(FACTOR);
    expect(got()).toEqual(['main', []]);
  });
  it('이은 뒤 사용자가 고치면 [되돌리기]는 사라진다', () => {
    seen(FACTOR);
    S.editDeck({ scenario: 'ura' });
    expect(K.linkedDeck.value).toBeNull();
    K.unlinkDeck();
    expect(got()).toEqual(['factor', ['f1', 'f6']]);
  });
  it('연결하지 않고 연 옛 기록에는 하지 않는다', async () => {
    selection.value = null;
    seen(FACTOR);
    const old = S.activeId.value!;
    S.stopLive();
    await S.startSession();
    selection.value = saved;
    await S.openSession(old);
    expect(got()).toEqual([null, []]);
  });
  it('한 장이 다르면 권하기만 하고, 누르면 읽은 카드는 둔 채 불러온다', () => {
    seen(swap('x'));
    expect(got()).toEqual([null, []]);
    render(<DeckMatch />);
    expect(screen.getByText(m.match.near(1, 0))).toBeTruthy();
    click(m.match.load);
    expect(got()).toEqual(['factor', ['f1']]);
    expect(S.state.value.deck.supports).toEqual(swap('x'));
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('권하는 줄은 닫을 수 있다', () => {
    seen(swap('x'));
    render(<DeckMatch />);
    click(m.match.skip);
    expect(screen.queryByRole('status')).toBeNull();
    expect(got()).toEqual([null, []]);
  });
});

describe('버블의 제안(T19b)', () => {
  const press = async (type: string) => (await import('./panel-actions.ts')).runPanelAction(type);
  const purposes = () => S.activeLog.value.filter((e) => e.kind === 'set-purpose');
  it('거의 같은 덱: 불러오면 앱과 같은 상태가 되고 제안이 사라진다', async () => {
    seen(swap('x'));
    expect(K.deckOffer.value).toEqual({ kind: 'near', changed: 1, unread: 0 });
    await press('deck-load');
    expect(S.state.value.purpose).toBe('factor');
    expect(S.state.value.planned).toEqual([choice('f1')]);
    expect(K.deckOffer.value).toBeNull();
    // 늦게 온 같은 누름은 아무 일도 하지 않는다
    await press('deck-load');
    expect(purposes()).toHaveLength(1);
  });
  it('거의 같은 덱을 닫으면 앱에서도 권하지 않고, 덱은 그대로다', async () => {
    seen(swap('x'));
    await press('deck-close');
    expect(K.deckOffer.value).toBeNull();
    expect(K.nearSaved.value).toBeNull();
    expect(purposes()).toHaveLength(0);
  });
  it('저절로 이은 덱: 알림을 닫아도 이은 것과 앱의 [되돌리기]는 남는다', async () => {
    seen(FACTOR);
    expect(K.deckOffer.value).toEqual({ kind: 'linked', deck: 'factor' });
    await press('deck-close');
    expect(K.deckOffer.value).toBeNull();
    expect(K.linkedDeck.value).toBe('factor');
    expect(S.state.value.purpose).toBe('factor');
  });
  it('저절로 이은 덱: [되돌리기]', async () => {
    seen(FACTOR);
    await press('deck-undo');
    expect(S.state.value.purpose).toBeNull();
    expect(S.state.value.planned).toEqual([]);
    expect(K.deckOffer.value).toBeNull();
  });
  it('모르는 이름은 버린다', async () => {
    seen(swap('x'));
    const before = S.activeLog.value;
    for (const type of ['', 'toString', 'deck', 'result-send:없음']) await press(type);
    expect(S.activeLog.value).toBe(before);
    expect(K.deckOffer.value).not.toBeNull();
  });
});

describe('버블의 [지난 출주표 쓰기](T25)', () => {
  const press = async (type: string) => (await import('./panel-actions.ts')).runPanelAction(type);
  let P: typeof PastNs;
  const past = [
    { turn: 31, raceId: 'a' },
    { turn: 44, raceId: 'b' },
  ];
  /** 같은 육성마의 지난 육성을 남기고 새 육성을 저절로 시작한다 */
  beforeEach(async () => {
    P = await import('./past-plan.ts');
    selection.value = null;
    seen(FACTOR);
    S.setRaceEntries(past);
    S.setPurpose('main');
    await S.persistNow();
    await S.startSession();
    await S.loadRecords();
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
  });
  /** 시작 화면을 지나 첫 턴을 읽음 */
  const begin = (supports: (string | null)[], trainee = 'uma', key = 's1') => {
    seen(supports, trainee, key);
    S.setTurn(1, [100, 100, 100, 100, 100]);
  };
  const plan = () => [S.state.value.purpose, S.state.value.entries.length];

  it('같은 육성마를 읽으면 묻고, 누르기 전에는 넣지 않는다. 누르면 넣고 되돌릴 수 있다', async () => {
    seen(MAIN, 'uma');
    // 시작 화면에서는 저장한 덱과 잇는 것이 먼저다
    expect(P.pastOffer.value).toBeNull();
    begin(MAIN);
    expect(P.pastOffer.value).toEqual({ kind: 'ask', entries: 2, purpose: 'main' });
    expect(plan()).toEqual([null, 0]);
    await press('past-use');
    expect(plan()).toEqual(['main', 2]);
    expect(P.pastOffer.value).toEqual({ kind: 'used', entries: 2, purpose: 'main' });
    await press('past-undo');
    expect(plan()).toEqual([null, 0]);
    // 한 육성에 한 번만
    expect(P.pastOffer.value).toBeNull();
  });
  it('닫으면 넣지 않고 그 육성에서는 다시 묻지 않는다. 다음 육성에서는 묻는다', async () => {
    begin(MAIN);
    await press('past-close');
    expect(plan()).toEqual([null, 0]);
    expect(P.pastOffer.value).toBeNull();
    await S.startSession();
    await S.loadRecords();
    begin(MAIN, 'uma', 's2');
    expect(P.pastOffer.value?.kind).toBe('ask');
  });
  it('이미 정한 목적은 두고 출주표만 넣는다. 되돌려도 목적은 그대로다', async () => {
    begin(MAIN);
    S.setPurpose('factor');
    expect(P.pastOffer.value).toEqual({ kind: 'ask', entries: 2, purpose: null });
    await press('past-use');
    expect(plan()).toEqual(['factor', 2]);
    await press('past-undo');
    expect(plan()).toEqual(['factor', 0]);
  });
  it('넣은 뒤에 사용자가 고치면 되돌리기는 사라진다', async () => {
    begin(MAIN);
    await press('past-use');
    S.setRaceEntries(past.slice(1));
    expect(P.pastOffer.value).toBeNull();
    await press('past-undo');
    expect(plan()).toEqual(['main', 1]);
  });
  it('끝낸 육성에서는 되돌리기도 사라진다: 그 육성의 출주표를 지우지 않는다', async () => {
    begin(MAIN);
    await press('past-use');
    S.endSession();
    expect(P.pastOffer.value).toBeNull();
    await press('past-undo');
    await press('past-close');
    expect(plan()).toEqual(['main', 2]);
  });
  it('다른 육성마, 직접 시작한 육성, 출주표의 턴이 모두 지난 육성에서는 묻지 않는다', async () => {
    begin(MAIN, 'other');
    expect(P.pastOffer.value).toBeNull();
    await S.startSession({ trainee: 'uma' });
    S.setTurn(1, [100, 100, 100, 100, 100]);
    expect(P.pastOffer.value).toBeNull();
    await S.startSession();
    begin(MAIN, 'uma', 's3');
    expect(P.pastOffer.value).not.toBeNull();
    S.setTurn(45, [1, 2, 3, 4, 5]);
    expect(P.pastOffer.value).toBeNull();
  });
  it('거의 같은 덱의 제안이 있으면 그것이 먼저다', async () => {
    selection.value = saved;
    begin(swap('x'));
    expect(K.deckOffer.value?.kind).toBe('near');
    expect(P.pastOffer.value).toBeNull();
    await press('deck-load');
    expect(P.pastOffer.value).toEqual({ kind: 'ask', entries: 2, purpose: null });
  });
});

it('지난번 시나리오: 가장 늦게 시작한 기록의 것. 정한 것이 읽은 것보다 먼저다', () => {
  const list = ['ura', 'larc'].map((id) => ({ id, nameKo: id, aliases: [] })) as never;
  const rec = (createdAt: string, ...log: [string, string | null][]) =>
    ({
      createdAt,
      log: log.map(([kind, scenario]) => ({ kind, scenario, deck: { scenario } })),
    }) as never;
  expect(lastScenario([], list)).toBeNull();
  const old = rec('2026-12-01', ['deck', 'ura']);
  expect(lastScenario([old, rec('2026-12-02', ['deck', null])], list)).toBe('ura');
  const both = rec('2026-12-03', ['deck', 'larc'], ['deck-seen', 'ura']);
  expect(lastScenario([both, old], list)).toBe('larc');
  expect(lastScenario([rec('2026-12-04', ['deck-seen', '모르는 글자']), both], list)).toBe('larc');
  // 한 글자를 잘못 읽은 시작 화면이 미리 채운 것을 이긴다
  const misread = rec('2026-12-05', ['deck-seen', 'URA 파이널스'], ['scenario-guess', 'larc']);
  expect(lastScenario([misread], list)).toBe('ura');
});
