// @vitest-environment jsdom
/** 진행 중인 육성 이어받기(TRN-18). 카드와 이벤트는 지어낸 것이다 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import type * as CaptureNs from '@uma/capture';
import type * as CoreNs from '@uma/core';
import type { SeenOwner } from '@uma/domain/training';
import type { DeckSelection } from '@uma/feature-deck/selectors';
import type { Platform } from '@uma/platform';
import type * as ShellNs from '@uma/feature-shell/selectors';
import type { FeatureModule } from '@uma/schema';
import { initRuntime } from '@uma/runtime';
import { collectBackup, createMemoryBackend, createStorage } from '@uma/storage';
import { joinCandidates } from './join-candidates.ts';
import type * as JoinNs from './join-deck.ts';
import type * as OverlayNs from './overlay-state.ts';
import type { OverlaySnapshot } from './overlay-model.ts';
import type * as ActionsNs from './panel-actions.ts';
import { m } from './messages.ts';
import { Offers } from './Offers.tsx';
import type * as PastNs from './past-plan.ts';
import type * as StateNs from './state.ts';
import type * as StoreNs from './store.ts';
import type * as RuntimeNs from '@uma/runtime';

const pipelines = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const TYPES = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend'];
  return {
    // 카드 번호의 끝자리가 유형이다: m0 = 스피드
    catalog: signal({
      cards: [],
      character: () => undefined,
      support: (id: string) => ({
        type: TYPES[Number(id.at(-1))],
        hintSkills: [],
        eventSkills: [],
        characterId: `인물${id}`,
      }),
      card: (id: string) => ({
        characterId: id.slice(0, 4),
        skills: { unique: [], innate: [], awakening: [], event: [] },
      }),
    }),
    skills: signal(null),
    tiers: signal(null),
    skillNames: signal([]),
    deckEvents: signal(null),
    races: signal([]),
    scenarios: signal(['mujinto', 'uaf'].map((id) => ({ id, nameKo: id, aliases: [] }))),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    // 제목 'support m0 1' → 서포트 m0의 이벤트 1
    ownerLookup: signal((raw: string | null): SeenOwner | null => {
      const [kind, id, n] = raw?.split(' ') ?? [];
      return kind === 'support' || kind === 'chara'
        ? { kind, id: id!, eventId: `${id}-${n}`, step: null }
        : null;
    }),
    loadOwnerLookup: async () => {},
    names: {
      support: (id: string) => `카드 ${id}`,
      card: () => undefined,
      cardName: (id: string) => `이름${id}`,
      supportName: () => undefined,
    },
  };
});
// 서명은 지어낸 글자다: 같은 글자면 같은 얼굴
vi.mock('@uma/core', async (orig) => ({
  ...(await orig<typeof CoreNs>()),
  sameFace: (a: string, b: string) => a === b,
}));
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  createCapturePipeline: (o: Record<string, unknown>) => {
    pipelines.push(o);
    return { run: () => new Promise<void>(() => {}), pause() {}, resume() {}, stop() {} };
  },
}));
vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    deckSelection: signal(null),
    factorExcluded: signal(null),
    skillsFromMain: signal(new Set()),
  };
});
vi.mock('@uma/feature-shell/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  const real = await orig<typeof ShellNs>();
  return { ...real, appSettings: signal({ ...real.appSettings.value, showPreview: false }) };
});
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalList: signal([]) };
});
vi.mock('@uma/feature-import/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { liveFound: signal({ running: false, count: 0 }) };
});

const six = (p: string) => [0, 1, 2, 3, 4, 5].map((n) => `${p}${n}`);
const MAIN = six('m');
/** 유형이 본육성 덱과 다르다(스피드 셋) */
const FACTOR = ['f0', 'g0', 'h0', 'f3', 'f4', 'f5'];
const choice = { cardId: 'f0', eventId: 'e-f0', choiceIndex: 0, skillIds: ['s'] };
const saved: DeckSelection = {
  trainee: '100101',
  mainDeck: MAIN,
  factorDeck: FACTOR,
  eventChoices: [choice],
};

let feature: FeatureModule;
let S: typeof StateNs;
let J: typeof JoinNs;
let P: typeof PastNs;
let O: typeof OverlayNs;
let act: typeof ActionsNs.runPanelAction;
let store: typeof StoreNs;
let runtime: typeof RuntimeNs;
let selection: Signal<DeckSelection | null>;
const published: OverlaySnapshot[] = [];

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({
    storage,
    platform: {
      kind: 'web',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
      overlay: {
        onState: (cb: (s: unknown) => void) => (cb({ open: true, clickThrough: false }), () => {}),
        publish: (_: string, d: OverlaySnapshot) => void published.push(d),
      },
    } as unknown as Platform,
  });
  feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  J = await import('./join-deck.ts');
  P = await import('./past-plan.ts');
  store = await import('./store.ts');
  runtime = await import('@uma/runtime');
  S.wireRunFaces();
  O = await import('./overlay-state.ts');
  act = (await import('./panel-actions.ts')).runPanelAction;
  selection = (await import('@uma/feature-deck/selectors')).deckSelection as typeof selection;
  O.wireOverlay();
  J.wireJoinDeck();
});
beforeEach(async () => {
  selection.value = saved;
  for (const r of [...S.records.value]) await S.removeSession(r.id);
});
afterEach(async () => {
  cleanup();
  S.stopLive();
  await S.closeSession();
});

const STATS = [420, 330, 380, 260, 300];
/** 프레임 하나를 다 처리했다: 들고 있던 훈련을 지금 턴에 적는다 */
const frame = () =>
  (pipelines.at(-1)!.onFrame as (i: unknown, s: unknown) => void)(
    {
      kind: 'training-hud',
      score: 1,
      width: 1080,
      height: 2400,
      area: { x: 0, y: 0, width: 1080, height: 2400 },
    },
    { processed: 1, lastMs: 1 },
  );
let n = 0;
const connect = async () => {
  await S.startLive({
    kind: 'video',
    label: 'v',
    frames: async function* () {},
    stop: () => {},
  } as never);
  const on = pipelines.at(-1)!.onEvent as (e: unknown) => void;
  return {
    /** 클래식 1월 전반이 25턴 */
    turn: (turn: number, more: object = {}, up = 0) => {
      const [y, k] = [Math.floor((turn - 1) / 24), (turn - 1) % 24];
      on({
        type: 'training-hud',
        at: 0,
        key: `h${++n}`,
        dateText: `${['주니어급', '클래식급', '시니어급'][y]} ${Math.floor(k / 2) + 1}월 ${k % 2 ? '후반' : '전반'}`,
        turnsLeft: 8,
        stats: STATS.map((v) => v + turn + up),
        skillPt: 300,
        moodText: null,
        energy: 80,
        agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 },
        ...more,
      });
    },
    event: (title: string) =>
      on({ type: 'training-event', at: 0, key: `e${++n}`, title, choices: ['가', '나'] }),
    /** 한 메뉴에서 눌러 본 훈련마다의 얼굴 유형 */
    menu: (faces: Record<string, string[]>) => {
      n++;
      for (const [selected, types] of Object.entries(faces))
        on({
          type: 'training-menu',
          at: 0,
          key: `v${n}:${selected}`,
          selected,
          gains: [9, 0, 0, 0, 0],
          skillPt: 3,
          failRate: 0,
          partners: types.map((type) => ({ type, bond: null, band: null, hint: null })),
        });
      frame();
    },
  };
};
/** 40턴에서 처음 연결 */
const join = async () => {
  await S.startSession();
  const c = await connect();
  c.turn(40);
  return c;
};
const names = () => {
  const o = J.joinOffer.value;
  return o?.kind === 'ask' ? o.decks.map((d) => d.name) : o;
};
const deck = () => S.state.value.deck;
const ALL = { speed: ['speed', 'stamina', 'power'], wit: ['guts', 'wit', 'friend'] };

describe('이어받을 덱을 고른다', () => {
  it('첫 화면을 읽으면 바로 그럴듯한 덱 하나를 내고, 한 번 누르면 덱·선택지·목적이 들어간다', async () => {
    await join();
    expect(names()).toEqual(['본육성 덱', '인자작 덱']);
    const o = J.joinOffer.value;
    expect(o?.kind === 'ask' && o.decks[0]!.cards).toEqual(
      MAIN.map((id) => ({ id, name: `카드 ${id}` })),
    );
    act('join-use:factor');
    expect(deck()).toMatchObject({ supports: FACTOR, trainee: '100101' });
    expect(S.state.value.planned).toHaveLength(1);
    expect(S.state.value.purpose).toBe('factor');
    expect(J.joinOffer.value).toEqual({ kind: 'linked', name: '인자작 덱' });

    // 되돌리면 비우고, 그 덱은 다시 권하지 않는다
    act('join-undo');
    expect(deck()).toMatchObject({ supports: Array(6).fill(null), trainee: null });
    expect(S.state.value.planned).toEqual([]);
    expect(S.state.value.purpose).toBeNull();
    expect(names()).toEqual(['본육성 덱']);
    act('join-use:main');
    // 본육성 덱에는 육성마가 없다
    expect(deck()).toMatchObject({ supports: MAIN, trainee: null });
    expect(S.state.value.purpose).toBe('main');
  });

  it('저장한 덱도 지난 육성도 없으면 [덱 고르기]만. 누르면 앱의 덱 창을 연다', async () => {
    selection.value = null;
    await join();
    expect(names()).toEqual([]);
    act('join-pick');
    expect(J.deckWanted.value).toBe(true);
    J.deckWanted.value = false;
  });

  it('근거가 확실하면 저절로 넣고, 어긋나는 근거가 나오면 스스로 되돌린다', async () => {
    const c = await join();
    for (const id of ['m0', 'm1', 'm2']) c.event(`support ${id} 1`);
    c.menu(ALL);
    c.turn(41);
    c.menu(ALL);
    // 셋으로는 모자란다
    expect(names()).toEqual(['본육성 덱']);
    c.event('support m3 1');
    expect(deck().supports).toEqual(MAIN);
    expect(J.joinOffer.value).toEqual({ kind: 'linked', name: '본육성 덱' });
    // 덱에 없는 서포트의 이벤트를 둘
    c.event('support z0 1');
    expect(deck().supports).toEqual(MAIN);
    c.event('support z0 2');
    expect(deck().supports).toEqual(Array(6).fill(null));
    expect(S.state.value.purpose).toBeNull();
  });

  it('사용자가 고른 것은 어긋나는 근거가 나와도 바꾸지 않는다', async () => {
    const c = await join();
    act('join-use:main');
    for (const k of [1, 2]) c.event(`support z0 ${k}`);
    expect(deck().supports).toEqual(MAIN);
    // 덱 창에서 고친 것도 같다
    S.editDeck({ supports: ['m0', 'm1', 'm2', 'm3', 'm4', 'z0'] });
    expect(J.joinOffer.value).toBeNull();
    expect(J.joinLinked.value).toBeNull();
  });

  it('시나리오나 목적만 고친 것은 덱을 정한 것이 아니다. 고른 목적은 덱을 넣어도 그대로다', async () => {
    await join();
    S.editDeck({ ...deck(), scenario: 'uaf' });
    S.setPurpose('main');
    expect(names()).toHaveLength(2);
    act('join-use:factor');
    expect(deck().supports).toEqual(FACTOR);
    expect(S.state.value.purpose).toBe('main');
    act('join-undo');
    expect(S.state.value.purpose).toBe('main');
  });

  it('유형이 어긋난 후보는 권하지 않는다', async () => {
    const c = await join();
    // 스피드가 셋: 본육성 덱에는 하나뿐이다
    c.menu({ speed: ['speed', 'speed', 'speed'] });
    c.turn(41);
    c.menu({ speed: ['speed', 'speed', 'speed'] });
    expect(names()).toEqual(['인자작 덱']);
  });

  it('저장한 두 덱이 같은 6장이면 목적을 몰라 저절로 넣지 않는다', async () => {
    selection.value = { ...saved, factorDeck: MAIN };
    const c = await join();
    for (const id of MAIN.slice(0, 5)) c.event(`support ${id} 1`);
    c.menu(ALL);
    c.turn(41);
    c.menu(ALL);
    expect(names()).toHaveLength(2);
    expect(deck().supports).toEqual(Array(6).fill(null));
  });

  it('닫으면 그 기록에서는 앱을 다시 켜도 묻지 않는다. 넣은 덱도 다시 켜면 그대로다', async () => {
    await join();
    act('join-close');
    expect(J.joinOffer.value).toBeNull();
    const id = S.activeId.value!;
    S.stopLive();
    await S.closeSession();
    await S.openSession(id);
    const c = await connect();
    c.turn(41);
    expect(J.joinOffer.value).toBeNull();

    await S.closeSession();
    await join();
    act('join-use:main');
    const second = S.activeId.value!;
    S.stopLive();
    await S.closeSession();
    await S.openSession(second);
    expect(deck().supports).toEqual(MAIN);
    expect(J.joinLinked.value).toBe('본육성 덱');
    const d = await connect();
    d.turn(41);
    // 버블에는 다시 알리지 않는다
    expect(J.joinOffer.value).toBeNull();
    expect(S.activeId.value).toBe(second);
  });

  it('1턴부터 본 육성에서는 묻지도 채우지도 않는다', async () => {
    await S.startSession();
    const c = await connect();
    c.turn(1);
    c.turn(13);
    c.event('chara 100101 1');
    expect(J.joinOffer.value).toBeNull();
    expect(J.hintsUnchecked.value).toBe(false);
    expect(S.activeLog.value.map((e) => e.kind)).toEqual(['hud', 'hud', 'event']);
  });
});

describe('저절로 채우는 것', () => {
  it('시나리오는 지난번 것, 화면에 무인도의 발전 Pt가 보이면 무인도가 앞선다. 육성마는 이벤트로 안다', async () => {
    await S.startSession({ scenario: 'uaf' });
    await S.persistNow();
    await S.closeSession();
    const c = await join();
    expect(deck().scenario).toBe('uaf');
    c.turn(41, { islandMain: { goal: 'ticket', left: 40, evalTurns: 3 } });
    expect(deck().scenario).toBe('mujinto');
    c.event('chara 100201 1');
    expect(deck().trainee).toBe('100201');
    // 사용자가 정하면 그것이다
    S.editDeck({ scenario: 'uaf' });
    c.turn(42, { islandMain: { goal: 'ticket', left: 30, evalTurns: 2 } });
    expect(deck().scenario).toBe('uaf');
  });

  it('턴보다 먼저 읽은 이벤트로 안 육성마가 새 기록으로 옮겨가도 이어받은 육성이다', async () => {
    const c = await join();
    const first = S.activeId.value!;
    S.stopLive();
    const d = await connect();
    d.event('chara 100501 1');
    expect(deck().trainee).toBe('100501');
    d.turn(60, {}, -200);
    d.turn(61, {}, -199);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(2));
    expect(deck().trainee).toBe('100501');
    expect(J.joinOffer.value?.kind).toBe('ask');
    void c;
  });

  it('멈춰 둔 옛 기록을 열어 보기만 하면 아무것도 적지 않는다', async () => {
    const c = await join();
    c.event('chara 100201 1');
    const id = S.activeId.value!;
    S.stopLive();
    await S.closeSession();
    await S.openSession(id);
    const log = S.activeLog.value;
    selection.value = null;
    expect(S.activeLog.value).toBe(log);
  });

  it('스킬 습득 화면을 보기 전에는 못 받은 힌트가 확인 전이다', async () => {
    await join();
    expect(J.hintsUnchecked.value).toBe(true);
    S.append({ kind: 'skill-seen', name: '외장 탱크', hintLv: 1, cost: 100 }, 'c:skill');
    expect(J.hintsUnchecked.value).toBe(false);
  });
});

describe('다시 연결한 뒤 근거가 어긋나면 새 기록으로', () => {
  /** 육성마와 덱을 아는 40턴의 기록을 끊었다 다시 연결 */
  const again = async () => {
    await S.startSession({ trainee: '100101', supports: MAIN });
    const c = await connect();
    c.turn(1);
    c.turn(20);
    c.event('support m0 1');
    S.stopLive();
    return { first: S.activeId.value!, c: await connect() };
  };
  it.each([
    ['다른 육성마의 이벤트', ['chara 100501 1']],
    ['덱에 없는 서포트의 이벤트 둘', ['support z0 1', 'support z0 2']],
  ])('%s', async (_, titles) => {
    const { first, c } = await again();
    c.turn(40);
    expect(S.activeId.value).toBe(first);
    for (const t of titles) c.event(t);
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    expect(S.state.value.turns.map((t) => t.turn)).toEqual([40]);
    // 새 기록은 이어받은 육성이라 덱을 묻는다
    expect(J.joinOffer.value?.kind).toBe('ask');
  });
  it('육성마를 잘못 적어 둔 같은 육성은 가르지 않는다: 끊기 전에도 보였거나, 다시 연결한 뒤 고쳤다', async () => {
    await S.startSession({ trainee: '100101', supports: MAIN });
    const a = await connect();
    a.turn(1);
    a.turn(20);
    a.event('chara 100501 1');
    S.stopLive();
    const first = S.activeId.value!;
    const c = await connect();
    c.turn(21);
    c.event('chara 100501 2');
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(first);

    const again2 = await again();
    again2.c.turn(21);
    S.editDeck({ trainee: '100501' });
    again2.c.event('chara 100501 3');
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(again2.first);
  });
  it('갈라진 새 기록에서 덱을 넣은 뒤 되돌려도 앞 기록의 덱은 그대로다', async () => {
    const { first, c } = await again();
    S.setPurpose('factor');
    c.turn(40);
    c.event('chara 100501 1');
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    act('join-use:factor');
    expect(deck().supports).toEqual(FACTOR);
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(deck()).toMatchObject({ trainee: '100101', supports: MAIN });
    expect(S.state.value).toMatchObject({ purpose: 'factor', planned: [] });
    expect(S.state.value.turns.at(-1)!.turn).toBe(40);
  });
  it('같은 육성의 이벤트, 옷만 다른 같은 우마무스메, 한 번뿐인 덱 밖 서포트는 그대로다', async () => {
    const { first, c } = await again();
    c.turn(40);
    for (const t of ['support m1 1', 'chara 100102 1', 'support z0 1']) c.event(t);
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(first);
    expect(S.rolledFrom.value).toBeNull();
  });
});

describe('후보', () => {
  const rec = (id: string, supports: (string | null)[], day: number) => ({
    id,
    createdAt: `2026-12-${10 + day}`,
    log: [],
    summary: { trainee: '100201', supports, lastTurn: 72, stats: [], hints: 0, ended: true },
  });
  it('가장 최근 육성의 덱이 먼저, 저장한 덱과 같으면 저장한 덱으로. 같은 것은 하나, 다 모르는 덱은 뺀다', () => {
    const ids = (...r: ReturnType<typeof rec>[]) => joinCandidates(saved, r).map((c) => c.id);
    expect(ids()).toEqual(['main', 'factor']);
    expect(ids(rec('a', six('a'), 1), rec('b', [...six('a')].reverse(), 2))).toEqual([
      'past:b',
      'main',
      'factor',
    ]);
    expect(ids(rec('a', [...FACTOR].reverse(), 1), rec('b', [null, ...MAIN.slice(1)], 2))).toEqual([
      'factor',
      'main',
    ]);
    expect(joinCandidates(null, [])).toEqual([]);
  });
});

describe('버블의 카드', () => {
  const base = {
    v: 1,
    live: 'on',
    turn: null,
    event: null,
    hints: [],
    remaining: [],
    attribution: null,
  };
  const show = (joinOffer: OverlaySnapshot['joinOffer']) => {
    const onAction = vi.fn();
    const onOpenApp = vi.fn();
    render(
      <Offers
        snap={{ ...base, joinOffer } as OverlaySnapshot}
        onAction={onAction}
        onOpenApp={onOpenApp}
      />,
    );
    return { onAction, onOpenApp };
  };
  const card = (id: string) => ({ id, name: `카드 ${id}` });
  const decks = [
    { id: 'main', name: '본육성 덱', cards: [...['1', '2', '3', '4', '5'].map(card), null] },
    { id: 'factor', name: '인자작 덱', cards: [] },
  ];
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('가장 그럴듯한 덱의 카드 6장과 큰 단추만, 나머지는 [다른 덱 고르기] 뒤에. 연달아 눌러도 한 번이다(D382)', () => {
    const { onAction, onOpenApp } = show({ kind: 'ask', decks });
    const cards = within(screen.getByRole('list', { name: '본육성 덱' })).getAllByRole('img');
    expect(cards.map((x) => x.getAttribute('aria-label'))).toEqual([
      ...decks[0]!.cards.slice(0, 5).map((c) => c!.name),
      '빈칸',
    ]);
    expect(cards[0]!.querySelector('img')!.getAttribute('src')).toContain('supports');
    expect(screen.queryByRole('button', { name: '인자작 덱' })).toBeNull();
    click(m.join.others);
    expect(screen.getByRole('button', { name: '인자작 덱' })).toBeTruthy();
    click(m.join.go);
    click(m.join.go);
    expect(onAction.mock.calls).toEqual([['join-use:main']]);
    expect(onOpenApp).not.toHaveBeenCalled();
  });
  it('[다른 덱 고르기]에서 다른 덱을 넣거나, 앱에서 고르거나, 묻지 않게 한다', () => {
    for (const [name, type, app] of [
      ['인자작 덱', 'join-use:factor', 0],
      [m.join.inApp, 'join-pick', 1],
      [m.join.never, 'join-close', 0],
    ] as const) {
      const { onAction, onOpenApp } = show({ kind: 'ask', decks });
      click(m.join.others);
      click(name);
      expect(onAction.mock.calls).toEqual([[type]]);
      expect(onOpenApp).toHaveBeenCalledTimes(app);
      cleanup();
    }
  });
  it('후보가 없으면 카드 없이 [덱 고르기]와 [묻지 않기]', () => {
    const { onAction, onOpenApp } = show({ kind: 'ask', decks: [] });
    expect(screen.queryByRole('list')).toBeNull();
    click(m.join.pick);
    expect(onAction).toHaveBeenCalledWith('join-pick');
    expect(onOpenApp).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: m.join.never })).toBeTruthy();
  });
  it('[바꾸기]는 앱의 덱 창을 연다', () => {
    const { onAction, onOpenApp } = show({ kind: 'linked', name: '본육성 덱' });
    expect(screen.getByText('본육성 덱으로 이어 가요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: m.join.change }));
    expect(onAction).toHaveBeenCalledWith('join-pick');
    expect(onOpenApp).toHaveBeenCalledOnce();
  });
});

it('제안은 하나씩: 이어받을 덱을 정하기 전에는 지난 출주표를 묻지 않는다', async () => {
  await S.startSession({ trainee: '100201' });
  S.setRaceEntries([{ turn: 60, raceId: '1' }]);
  await S.persistNow();
  await S.closeSession();
  const c = await join();
  c.event('chara 100201 1');
  expect(J.joinOffer.value?.kind).toBe('ask');
  expect(P.pastOffer.value).toBeNull();
  act('join-use:main');
  expect(P.pastOffer.value).toBeNull();
  c.turn(41);
  expect(J.joinOffer.value).toBeNull();
  expect(P.pastOffer.value?.kind).toBe('ask');
  expect(published.at(-1)?.joinOffer).toBeUndefined();
});

describe('얼굴 익히기(T29 D3)', () => {
  type Seen = [type: string, id: string][];
  const TYPES = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend'];
  const SIGN = '서명-';
  const facesOf = (ids: readonly string[]): Seen =>
    ids.map((id) => [TYPES[Number(id.at(-1))]!, id]);
  const knownFaces = () => runtime.persisted(store.facesStore).value.value.known;
  const runFaces = () => runtime.persisted(store.runFacesStore).value.value;
  const press = (seen: Seen, { selected = 'speed', settle = true } = {}) => {
    n++;
    (pipelines.at(-1)!.onEvent as (e: unknown) => void)({
      type: 'training-menu',
      at: 0,
      key: `v${n}:${selected}`,
      selected,
      gains: [9, 0, 0, 0, 0],
      skillPt: 3,
      failRate: 0,
      partners: seen.map(([type, id]) => ({
        type,
        bond: 50,
        band: null,
        hint: null,
        face: SIGN + id,
      })),
    });
    if (settle) frame();
  };
  const start = (supports: (string | null)[]) =>
    (pipelines.at(-1)!.onEvent as (e: unknown) => void)({
      type: 'training-start',
      at: 0,
      key: `s${++n}`,
      trainee: [{ id: '100101', score: 1, count: 40 }],
      supports: supports.map((id) => (id ? [{ id, score: 1, count: 40 }] : [])),
      parents: [[], []],
    });
  /** 시작 화면부터 본 육성에서 두 턴 동안 여섯 얼굴을 모두 봄 */
  const raise = async (supports: (string | null)[], fix?: () => void) => {
    await S.startSession();
    const c = await connect();
    start(supports);
    fix?.();
    for (const turn of [13, 14]) {
      c.turn(turn);
      press(facesOf(supports.map((id) => id ?? 'm0')));
    }
    return c;
  };
  beforeEach(async () => {
    await runtime.persisted(store.facesStore).set({ known: [] });
    await runtime.persisted(store.runFacesStore).set({ session: null, faces: [] });
  });

  it('시작 화면에서 읽은 덱이면 익히고, 다음에 이어받을 때 이벤트 없이도 덱을 안다', async () => {
    await raise(MAIN);
    expect(knownFaces()).toHaveLength(6);
    expect(knownFaces()[0]).toEqual({ face: `${SIGN}m0`, people: ['인물m0'] });
    S.endSession();
    // 끝나면 이번 육성의 것은 비운다. 익힌 것은 남는다
    await vi.waitFor(() => expect(runFaces()).toEqual({ session: null, faces: [] }));
    expect(knownFaces()).toHaveLength(6);
    S.stopLive();
    await S.closeSession();

    const c = await join();
    press(facesOf(MAIN));
    expect(J.joinOffer.value?.kind).toBe('ask');
    c.turn(41);
    press(facesOf(MAIN));
    expect(deck().supports).toEqual(MAIN);
    expect(J.joinOffer.value).toEqual({ kind: 'linked', name: '본육성 덱' });
    // 저절로 넣었어도 한 번에 되돌린다
    act('join-undo');
    expect(deck().supports).toEqual(Array(6).fill(null));
    // 이어받은 육성에서는 익히지 않는다
    expect(knownFaces()).toHaveLength(6);
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      '한 번 눌러 고른 덱',
      async () => {
        const c = await join();
        act('join-use:main');
        for (const turn of [41, 42]) {
          c.turn(turn);
          press(facesOf(MAIN));
        }
      },
    ],
    ['한 칸을 못 읽은 덱', () => raise([null, ...MAIN.slice(1)])],
    [
      '읽은 뒤 사용자가 고친 덱',
      () => raise(MAIN, () => S.editDeck({ supports: ['f0', ...MAIN.slice(1)] })),
    ],
    [
      '끊었다 다시 연결한 뒤의 얼굴',
      async () => {
        await S.startSession();
        const a = await connect();
        start(MAIN);
        a.turn(13);
        S.stopLive();
        const c = await connect();
        for (const turn of [14, 15]) {
          c.turn(turn);
          press(facesOf(MAIN));
        }
      },
    ],
  ])('익히지 않는다: %s', async (_, play) => {
    await play();
    expect(runFaces().faces.length).toBeGreaterThan(0);
    expect(knownFaces()).toEqual([]);
  });

  it('다시 연결한 뒤에 본 얼굴은 앱을 다시 켜도 앞 덱의 것으로 익히지 않는다', async () => {
    await S.startSession();
    const a = await connect();
    start(MAIN);
    a.turn(13);
    S.stopLive();
    const c = await connect();
    for (const turn of [14, 15]) {
      c.turn(turn);
      press(facesOf(FACTOR));
    }
    const id = S.activeId.value!;
    S.stopLive();
    await S.closeSession();
    await S.openSession(id);
    expect(runFaces().faces.length).toBeGreaterThan(0);
    expect(knownFaces()).toEqual([]);
    // 첫 턴을 읽기 전에 멈췄다 이은 것도 같다
    await S.closeSession();
    await S.startSession();
    const d = await connect();
    start(MAIN);
    S.pauseLive(true);
    S.pauseLive(false);
    for (const turn of [1, 2]) {
      d.turn(turn);
      press(facesOf(FACTOR));
    }
    expect(knownFaces()).toEqual([]);
  });

  it('잘못 읽은 덱을 고치면 그 덱으로 익힌 것을 버린다. 다른 덱에서 익힌 것은 남는다', async () => {
    await raise(FACTOR);
    S.stopLive();
    await S.closeSession();
    await raise(MAIN);
    expect(knownFaces().map((x) => x.face)).toContain(`${SIGN}m0`);
    S.editDeck({ supports: ['z0', ...MAIN.slice(1)] });
    expect(
      knownFaces()
        .map((x) => x.face)
        .sort(),
    ).toEqual(FACTOR.map((id) => SIGN + id).sort());
  });

  /** 익힌 얼굴 → 인물 */
  const book = () => Object.fromEntries(knownFaces().map((x) => [x.face, x.people.join()]));

  it('덱을 고쳐도 앞 육성에서 바르게 익힌 얼굴은 남고, 순서만 다른 같은 덱이면 버리지 않는다', async () => {
    await raise(MAIN);
    const first = book();
    S.stopLive();
    await S.closeSession();
    // m1~m5는 앞에서 익혔고, 이번에 f0을 익힌다
    await raise(['f0', ...MAIN.slice(1)]);
    expect(book()).toEqual({ ...first, [`${SIGN}f0`]: '인물f0' });
    S.editDeck({ supports: [...MAIN.slice(1), 'f0'] });
    expect(Object.keys(book())).toHaveLength(7);
    S.editDeck({ supports: ['z0', ...MAIN.slice(1)] });
    expect(book()).toEqual(first);
  });

  it('끝낸 뒤나 다시 연 뒤에 덱을 고쳐도 잘못 익힌 것을 버린다', async () => {
    await raise(MAIN);
    const id = S.activeId.value!;
    S.endSession();
    S.stopLive();
    await S.closeSession();
    expect(knownFaces()).toHaveLength(6);
    await S.openSession(id);
    expect(knownFaces()).toHaveLength(6);
    S.editDeck({ supports: ['z0', ...MAIN.slice(1)] });
    expect(knownFaces()).toEqual([]);
  });

  it('취소한 시작 화면은 앞 시작 화면에서 익히던 것을 막지 않는다', async () => {
    await S.startSession();
    const c = await connect();
    start(MAIN);
    c.turn(13);
    press(facesOf(MAIN));
    start(FACTOR);
    c.turn(14);
    press(facesOf(MAIN));
    expect(Object.keys(book()).sort()).toEqual(MAIN.map((id) => SIGN + id).sort());
  });

  it('새 턴의 글자보다 먼저 읽은 얼굴은 새 턴의 것으로 적는다', async () => {
    const c = await join();
    press(facesOf(MAIN), { settle: false });
    c.turn(41);
    frame();
    expect(runFaces().faces.flatMap((x) => x.seen.map((v) => v.turn))).toEqual(Array(6).fill(41));
  });

  /** 덱을 아는 육성을 하다 끊고, 다시 연결한 뒤 다른 덱의 얼굴을 본다 */
  const other = async (between: () => Promise<unknown> = async () => {}) => {
    for (const d of [FACTOR, MAIN]) {
      await raise(d);
      S.stopLive();
      await S.closeSession();
    }
    const c = await join();
    act('join-use:main');
    S.editDeck({ scenario: 'uaf' });
    press(facesOf(MAIN));
    c.turn(41);
    press(facesOf(MAIN));
    const first = S.activeId.value!;
    S.stopLive();
    const d = await connect();
    press(facesOf(FACTOR));
    await between();
    return { first, d };
  };

  it('갈라진 것을 되돌리면 앞뒤에서 본 얼굴이 모두 앞 기록에 남는다', async () => {
    const { first, d } = await other();
    d.turn(55);
    // 턴을 읽기 전에 본 얼굴도 55턴의 것이다: 끊기 전의 41턴과 합쳐 두 턴으로 세지 않는다
    expect(
      runFaces()
        .faces.find((x) => x.face === `${SIGN}f0`)
        ?.seen.map((v) => v.turn),
    ).toEqual([55]);
    d.turn(56);
    press(facesOf(FACTOR));
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    // 새 기록이 열린 뒤 더 읽은 것이 없어도 시나리오를 채운다
    expect(deck().scenario).toBe('uaf');
    expect(runFaces().session).toBe(S.activeId.value);
    expect(runFaces().faces.every((x) => x.face !== `${SIGN}m0`)).toBe(true);
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(runFaces().session).toBe(first);
    const turns = (id: string) =>
      runFaces()
        .faces.find((x) => x.face === SIGN + id)
        ?.seen.map((v) => v.turn);
    expect(turns('m0')).toEqual([40, 41]);
    expect(turns('f0')).toEqual([55, 56]);
    // 되돌린 기록을 곧바로 다시 가르지 않는다
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(first);
  });

  it('다시 연결한 뒤에 저절로 넣은 덱이 어긋나면 가르지 않고 그 자리에서 되돌린다', async () => {
    const c = await join();
    const first = S.activeId.value!;
    S.pauseLive(true);
    S.pauseLive(false);
    for (const id of ['m0', 'm1', 'm2', 'm3']) c.event(`support ${id} 1`);
    c.turn(41);
    c.menu(ALL);
    c.turn(42);
    c.menu(ALL);
    expect(deck().supports).toEqual(MAIN);
    for (const k of [1, 2]) c.event(`support z0 ${k}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(first);
    expect(deck().supports).toEqual(Array(6).fill(null));
  });

  it('스탯이 줄어 넘어간 새 기록의 첫 턴 얼굴도 그 턴에 적고, 되돌리면 앞의 얼굴이 돌아온다', async () => {
    await join();
    press(facesOf(MAIN));
    const first = S.activeId.value!;
    S.stopLive();
    const d = await connect();
    press(facesOf(FACTOR));
    const low = { stats: [100, 100, 100, 100, 100] };
    d.turn(41, low);
    d.turn(41, low);
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    const turns = () => runFaces().faces.map((x) => [x.face.slice(-2), x.seen[0]!.turn]);
    expect(turns()).toEqual(FACTOR.map((id) => [id, 41]));
    await S.undoRollover();
    expect(turns()).toEqual([...MAIN.map((id) => [id, 40]), ...FACTOR.map((id) => [id, 41])]);
  });

  it('멈췄다 이은 뒤 턴을 읽기 전에 본 얼굴은 읽은 턴에 적는다', async () => {
    const c = await join();
    S.pauseLive(true);
    S.pauseLive(false);
    press(facesOf(MAIN));
    expect(runFaces().faces).toEqual([]);
    c.turn(55);
    expect(runFaces().faces.flatMap((x) => x.seen.map((v) => v.turn))).toEqual(Array(6).fill(55));
  });

  it('지운 앞 기록으로는 되돌리지 못하고, 지금 기록의 얼굴도 그대로다', async () => {
    const { first, d } = await other();
    d.turn(55);
    d.turn(56);
    press(facesOf(FACTOR));
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    const cur = S.activeId.value!;
    const before = runFaces();
    await S.removeSession(first);
    await S.undoRollover();
    expect(S.activeId.value).toBe(cur);
    expect(runFaces()).toEqual(before);
  });

  it('덱을 잘못 넣은 같은 육성은 끊기 전에 본 얼굴이 다시 보여도 가르지 않는다', async () => {
    await raise(FACTOR);
    S.stopLive();
    await S.closeSession();
    await join();
    S.editDeck({ supports: MAIN });
    press(facesOf(FACTOR));
    const first = S.activeId.value!;
    S.stopLive();
    const d = await connect();
    for (const turn of [41, 42]) {
      d.turn(turn);
      press(facesOf(FACTOR));
    }
    await new Promise((r) => setTimeout(r, 20));
    expect(S.activeId.value).toBe(first);
  });

  it('턴을 읽기 전에 거듭 끊겨도 처음 다시 연결한 때부터의 얼굴로 견준다', async () => {
    const { first } = await other(async () => {
      frame();
      S.stopLive();
      await connect();
    });
    expect(S.sinceReconnect()?.links).toHaveLength(2);
    expect(first).toBe(S.activeId.value);
  });

  it('저장하지 못해도 거듭 시도하지 않는다', async () => {
    const single = runtime.getStorage().single.bind(runtime.getStorage());
    let tries = 0;
    const spy = vi.spyOn(runtime.getStorage(), 'single').mockImplementation(((def: never) => {
      const store1 = single(def);
      return Object.assign(Object.create(store1), store1, {
        set: () => (tries++, Promise.reject(new Error('full'))),
      });
    }) as never);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await raise(MAIN);
    S.endSession();
    await new Promise((r) => setTimeout(r, 50));
    spy.mockRestore();
    expect(tries).toBeGreaterThan(0);
    expect(tries).toBeLessThan(10);
  });

  it('저절로 넣은 덱이 다시 연결한 뒤의 얼굴과 어긋나면 덱을 지우지 않고 새 기록으로 가른다', async () => {
    for (const d of [FACTOR, MAIN]) {
      await raise(d);
      S.stopLive();
      await S.closeSession();
    }
    const c = await join();
    press(facesOf(MAIN));
    c.turn(41);
    press(facesOf(MAIN));
    expect(deck().supports).toEqual(MAIN);
    const first = S.activeId.value!;
    S.stopLive();
    const d = await connect();
    for (const turn of [55, 56]) {
      d.turn(turn);
      press(facesOf(FACTOR));
    }
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    expect(S.state.value.turns.map((t) => t.turn)).toEqual([55, 56]);
    await S.openSession(first);
    expect(deck().supports).toEqual(MAIN);
    expect(S.state.value.turns.map((t) => t.turn)).toEqual([40, 41]);
  });

  it('본 얼굴은 그때그때 저장해 앱이 꺼져도 남고, 바뀐 것이 없으면 다시 쓰지 않는다', async () => {
    await join();
    press(facesOf(MAIN));
    const saved = runFaces();
    expect(saved).toMatchObject({ session: S.activeId.value });
    expect(saved.faces).toHaveLength(6);
    await vi.waitFor(async () =>
      expect(await runtime.getStorage().single(store.runFacesStore).get()).toEqual(saved),
    );
    const put = vi.spyOn(runtime.persisted(store.runFacesStore), 'set');
    n--;
    press(facesOf(MAIN));
    expect(put).not.toHaveBeenCalled();
    put.mockRestore();
    // 기록을 지우면 함께 지운다
    await S.removeSession(S.activeId.value!);
    expect(runFaces().faces).toEqual([]);
  });

  it('서명은 육성 기록·백업·로그·오버레이·추천의 입력에 들어가지 않는다', async () => {
    const { menuReads } = await import('./advice/menu-reads.ts');
    const logged: unknown[] = [];
    const spies = (['info', 'log', 'warn', 'error', 'debug'] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a) => void logged.push(a)),
    );
    published.length = 0;
    const shell = await import('@uma/feature-shell/selectors');
    const settings = shell.appSettings as unknown as Signal<object>;
    const was = settings.value;
    settings.value = { ...was, showPreview: true };
    await raise(MAIN);
    settings.value = was;
    expect(logged.flat()).toContain('UmaCapture faces seen=6 known=6');
    await S.persistNow();
    expect(runFaces().faces).toHaveLength(6);
    expect(menuReads.value[0]!.partners).toHaveLength(6);
    const { payloads } = await collectBackup([feature.backup!]);
    const { data } = payloads.get('training') as { data: Record<string, unknown> };
    expect(Object.keys(data)).not.toContain('training.faces');
    expect(Object.keys(data)).not.toContain('training.runFaces');
    const out = {
      log: S.activeLog.value,
      records: S.records.value,
      data,
      published,
      logged,
      menus: menuReads.value,
    };
    for (const [k, v] of Object.entries(out))
      expect([k, JSON.stringify(v).includes(SIGN)]).toEqual([k, false]);
    expect(published.length).toBeGreaterThan(0);
    spies.forEach((x) => x.mockRestore());
  });
});
