import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FactorOwner, RecognitionEvent } from '@uma/schema/capture';

const handlers = vi.hoisted(() => new Map<string, (p: unknown) => Promise<unknown>>());
const store = vi.hoisted(() => ({ failUpdate: false }));

vi.mock('@uma/runtime', async (orig) => {
  const { signal } = await import('@preact/signals');
  const { liveStore } = await import('./live-store.ts');
  return {
    ...(await orig<object>()),
    intents: {
      has: (id: string) => handlers.has(id),
      send: (id: string, p: unknown) => handlers.get(id)!(p),
    },
    persisted: () => {
      const value = signal(liveStore.defaults());
      return {
        value,
        loaded: signal(true),
        update: async (f: (s: typeof value.value) => typeof value.value) => {
          if (store.failUpdate) throw new Error('quota');
          value.value = f(value.value);
        },
      };
    },
  };
});

const { applyLive, applyOwnFactors, undoOwnFactors } = await import('./live-apply.ts');
/** 인자 평가에 저장된 개체 이름. null이면 아직 읽지 못함 */
const list = vi.hoisted(() => ({ names: null as Map<string, string> | null }));
vi.mock('@uma/feature-factors/selectors', () => ({
  factorIndividuals: {
    ready: {
      get value() {
        return list.names !== null;
      },
    },
    list: {
      get value() {
        return [...(list.names ?? [])];
      },
    },
    byId: (id: string) => (list.names?.has(id) ? { id, name: list.names.get(id) } : undefined),
  },
}));

const { liveStatus } = await import('./selectors.ts');
const { catalog } = await import('./catalog.ts');
const {
  live,
  ofConnection,
  onEvent,
  ownerHidden,
  session,
  removePending,
  resetLive,
  sendPending,
  settings,
} = await import('./live-state.ts');
const {
  applyEvent,
  chooseCandidate,
  editFactor,
  editLimitBreak,
  ownId,
  ownLimitBreak,
  emptyLive,
  factorGroups,
  factorRows,
  includePerson,
  rowsOf,
  togglePick,
} = await import('./live-review.ts');
const { m } = await import('./messages.ts');

const fail = async () => {
  throw new Error('fail');
};
const events: RecognitionEvent[] = [
  {
    type: 'candidate',
    at: 1,
    target: 'cards',
    key: 'cards:0',
    alternatives: [{ id: '100101', count: 40, score: 1 }],
    seen: 1,
  },
  {
    type: 'factor',
    at: 2,
    key: 'f0',
    name: '스피드',
    stars: 3,
    color: 'blue',
    conflict: false,
    votes: { name: 3, stars: 3, total: 3 },
    raw: ['스피드'],
  },
];
const pending = () => settings.value.value.pendingFactors.map((p) => p.id);

beforeEach(async () => {
  handlers.clear();
  store.failUpdate = false;
  // 앞 시험에서 저장한 개체의 기억도 비운다
  resetLive();
  live.value = events.reduce(applyEvent, emptyLive());
  await settings.update((s) => ({
    ...s,
    pendingFactors: [
      { id: 'p1', createdAt: '2026-12-22T00:00:00Z', factors: [{ name: '파워', stars: 2 }] },
    ],
  }));
});

describe('applyLive', () => {
  it('보유는 반영되고 인자만 실패하면, 반영한 행만 지우고 무엇이 실패했는지 알린다', async () => {
    handlers.set('collection.applyOwnership', async () => ({ added: 1, changed: 0 }));
    handlers.set('factors.addIndividual', fail);
    const r = await applyLive(['cards', 'supports', 'factors']);
    expect(r.ok).toBe(false);
    expect(r.text).toContain(m.live.appliedOwnership(1, 0));
    expect(r.text).toContain(m.live.factorsFailed);
    expect(rowsOf(live.value, 'cards')).toHaveLength(0);
    expect(factorRows(live.value)).toHaveLength(1);
  });

  it('보유 반영을 기다리는 사이 바꾼 후보와 돌파는 목록에 남는다(D466)', async () => {
    const support = (key: string, id: string) =>
      ({
        type: 'candidate',
        at: 3,
        target: 'supports',
        key,
        alternatives: [
          { id, count: 40, score: 1 },
          { id: '30099', count: 20, score: 0.5 },
        ],
        seen: 1,
        limitBreak: 1,
      }) as RecognitionEvent;
    for (const [k, id] of [
      ['s0', '30001'],
      ['s1', '30002'],
      ['s2', '30003'],
    ] as const)
      live.value = applyEvent(live.value, support(k, id));
    handlers.set('collection.applyOwnership', async () => {
      live.value = editLimitBreak(live.value, 's0', 4);
      live.value = chooseCandidate(live.value, 's1', '30099');
      return { added: 3, changed: 0 };
    });
    await applyLive(['cards', 'supports']);
    expect(rowsOf(live.value, 'supports').map((r) => [r.key, ownId(r), ownLimitBreak(r)])).toEqual([
      ['s0', '30001', 4],
      ['s1', '30099', 1],
    ]);
    expect(rowsOf(live.value, 'cards')).toEqual([]);
  });

  it('보유 반영이 실패하면 아무 행도 지우지 않고 인자도 보내지 않는다', async () => {
    const send = vi.fn(fail);
    handlers.set('collection.applyOwnership', fail);
    handlers.set('factors.addIndividual', send);
    expect(await applyLive(['cards', 'supports', 'factors'])).toEqual({
      ok: false,
      text: m.review.applyFailed,
    });
    expect(send).not.toHaveBeenCalled();
    expect(rowsOf(live.value, 'cards')).toHaveLength(1);
    expect(factorRows(live.value)).toHaveLength(1);
  });

  it('모두 되면 행을 모두 지운다', async () => {
    handlers.set('collection.applyOwnership', async () => ({ added: 1, changed: 0 }));
    handlers.set('factors.addIndividual', async () => ({ individualId: 'i1' }));
    expect((await applyLive(['cards', 'supports', 'factors'])).ok).toBe(true);
    expect(rowsOf(live.value, 'cards')).toHaveLength(0);
    expect(factorRows(live.value)).toHaveLength(0);
  });
});

describe('사람마다 따로 등록', () => {
  const owner = {
    id: '1.1',
    role: 'ancestor' as const,
    cardId: '110501',
    row: 0,
    column: 0 as const,
  };
  const targets = ['cards', 'supports', 'factors'] as const;
  beforeEach(() => {
    handlers.set('collection.applyOwnership', async () => ({ added: 1, changed: 0 }));
    const parent = { ...events[1]!, key: 'p0', name: '파워', owner } as RecognitionEvent;
    live.value = includePerson(applyEvent(live.value, parent), '1.1', true);
  });

  it('개체를 하나씩 만든다', async () => {
    const send = vi.fn(async (_: unknown) => ({ individualId: 'i' }));
    handlers.set('factors.addIndividual', send);
    const r = await applyLive(targets);
    expect(r).toMatchObject({
      ok: true,
      text: expect.stringContaining(m.live.appliedFactors(2, 2)),
    });
    expect(send.mock.calls.map(([p]) => (p as { factors: { name: string }[] }).factors)).toEqual([
      [expect.objectContaining({ name: '스피드' })],
      [expect.objectContaining({ name: '파워' })],
    ]);
    // 우마무스메는 알아본 사람만 적는다
    expect(send.mock.calls[0]![0]).not.toHaveProperty('cardId');
    expect(send.mock.calls[1]![0]).toMatchObject({ cardId: '110501' });
  });

  it('둘째에서 실패하면 보낸 사람만 지워, 다시 눌러도 같은 개체를 또 만들지 않는다', async () => {
    let n = 0;
    handlers.set('factors.addIndividual', async () => (n++ ? fail() : { individualId: 'i' }));
    const r = await applyLive(targets);
    expect(r.ok).toBe(false);
    expect(r.text).toContain(m.live.factorsFailed);
    expect(factorRows(live.value).map((x) => x.key)).toEqual(['p0']);
    expect(r.created).toEqual(['i']);
  });

  it('확인한 줄은 확인으로 보내고 만든 개체를 돌려준다. 임시 보관에는 확인을 남기지 않는다', async () => {
    live.value = togglePick(live.value, 'p0', true);
    const before = live.value;
    await applyLive(['factors']);
    const kept = settings.value.value.pendingFactors.flatMap((x) => x.factors);
    expect(kept).toHaveLength(3);
    expect(kept.some((f) => 'confirmed' in f)).toBe(false);

    live.value = before;
    let n = 0;
    const send = vi.fn(async (_: unknown) => ({ individualId: `i${n++}` }));
    handlers.set('factors.addIndividual', send);
    expect((await applyLive(['factors'])).created).toEqual(['i0', 'i1']);
    const rows = send.mock.calls.map(
      ([p]) => (p as { factors: { confirmed?: true }[] }).factors[0],
    );
    expect(rows.map((f) => f!.confirmed)).toEqual([undefined, true]);
  });
});

it('인자의 줄과 사람은 연결마다 구별한다', () => {
  const owner = { id: '1.0', role: 'self' as const, cardId: null, row: 0, column: 0 as const };
  const e = { ...events[1]!, owner } as RecognitionEvent;
  live.value = [1, 2].map((gen) => ofConnection(gen, e)).reduce(applyEvent, emptyLive());
  expect(factorGroups(live.value).map((g) => g.rows.length)).toEqual([1, 1]);
});

describe('보관한 인자', () => {
  it('보내면 보관함에서 지우고 null을 돌려준다', async () => {
    handlers.set('factors.addIndividual', async () => ({ individualId: 'i1' }));
    expect(await sendPending('p1')).toBeNull();
    expect(pending()).toEqual([]);
  });

  it('보내지 못하면 그대로 두고 실패를 알린다', async () => {
    handlers.set('factors.addIndividual', fail);
    expect(await sendPending('p1')).toBe(m.live.pendingSendFailed);
    expect(pending()).toEqual(['p1']);
  });

  it('보냈는데 보관함에서 못 지우면 다시 보내지 않게 그렇게 알린다', async () => {
    handlers.set('factors.addIndividual', async () => ({ individualId: 'i1' }));
    store.failUpdate = true;
    expect(await sendPending('p1')).toBe(m.live.pendingSentNotRemoved);
  });

  it('지우지 못하면 실패를 알린다', async () => {
    store.failUpdate = true;
    expect(await removePending('p1')).toBe(m.live.pendingRemoveFailed);
    expect(pending()).toEqual(['p1']);
  });
});

describe('본인 인자만 저장(버블)', () => {
  const owner = { id: '1.1', role: 'ancestor' as const, cardId: null, row: 0, column: 0 as const };
  beforeEach(() => {
    const parent = { ...events[1]!, key: 'p0', name: '파워', owner } as RecognitionEvent;
    live.value = includePerson(applyEvent(live.value, parent), '1.1', true);
  });

  it('보유와 담겠다고 한 계승 근원은 앱에 남긴다', async () => {
    const own = vi.fn(async () => ({ added: 1, changed: 0 }));
    handlers.set('collection.applyOwnership', own);
    const send = vi.fn(async (_: unknown) => ({ individualId: 'i1' }));
    handlers.set('factors.addIndividual', send);
    const both = await Promise.all([applyOwnFactors(), applyOwnFactors()]);
    // 두 번 눌러도 한 번만 저장한다
    expect(both).toEqual([
      { saved: 1, individualIds: ['i1'] },
      { saved: 0, individualIds: [] },
    ]);
    expect(own).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(rowsOf(live.value, 'cards')).toHaveLength(1);
    expect(factorRows(live.value).map((x) => x.key)).toEqual(['p0']);
    expect(await applyOwnFactors()).toEqual({ saved: 0, individualIds: [] });
  });

  it('저장하지 못하면 알리고 줄을 남긴다. 다시 누를 수 있다', async () => {
    handlers.set('factors.addIndividual', fail);
    await expect(applyOwnFactors()).rejects.toThrow(m.review.applyFailed);
    expect(factorRows(live.value)).toHaveLength(2);
    handlers.set('factors.addIndividual', async () => ({ individualId: 'i1' }));
    expect((await applyOwnFactors()).saved).toBe(1);
  });

  it('저장한 줄이 다시 읽혀도 또 저장하지 않는다', async () => {
    const send = vi.fn(async (_: unknown) => ({ individualId: 'i1' }));
    handlers.set('factors.addIndividual', send);
    await applyOwnFactors();
    live.value = applyEvent(live.value, events[1]!);
    expect(await applyOwnFactors()).toEqual({ saved: 0, individualIds: [] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('본인이 둘일 때 하나만 저장하면 failed로 알리고, 다시 누르면 남은 것만 보낸다', async () => {
    const other = { ...owner, id: '2.0', role: 'self' as const };
    live.value = applyEvent(live.value, {
      ...events[1]!,
      key: 's2',
      name: '근성',
      owner: other,
    } as RecognitionEvent);
    let n = 0;
    handlers.set('factors.addIndividual', async () => (n++ ? fail() : { individualId: 'i1' }));
    expect(await applyOwnFactors()).toEqual({ saved: 1, individualIds: ['i1'], failed: true });
    handlers.set('factors.addIndividual', async () => ({ individualId: 'i2' }));
    expect(await applyOwnFactors()).toEqual({ saved: 1, individualIds: ['i2'] });
  });
});

describe('이어서 저장하고 되돌리기', () => {
  type Sent = {
    factors: { name: string; stars?: number; confirmed?: true }[];
    cardId?: string;
    name?: string;
  };
  /** 인자 평가 흉내: id → 등록한 것 */
  let store: Map<string, Sent>;
  /** 사용자가 고친 개체 */
  let edited: Set<string>;
  const names = () => [...store.values()].map((x) => x.factors.map((f) => f.name));
  const read = (
    key: string,
    name: string,
    row: number,
    person = '1.0',
    role = 'self',
    cardId: string | null = '111601',
  ) => {
    const owner = { id: person, role, cardId, row, column: 0 };
    live.value = applyEvent(live.value, { ...events[1]!, key, name, owner } as RecognitionEvent);
  };
  const remove = (id: string) => {
    store.delete(id);
    list.names!.delete(id);
  };
  const listed = () => factorRows(live.value).map((x) => x.key);

  beforeEach(() => {
    store = new Map();
    list.names = new Map();
    edited = new Set();
    let n = 0;
    handlers.set('factors.addIndividual', async (p) => {
      store.set(`i${++n}`, p as Sent);
      list.names!.set(`i${n}`, (p as Sent).name ?? `개체 ${n}`);
      return { individualId: `i${n}` };
    });
    handlers.set('factors.replaceAddedIndividual', async (p) => {
      const { individualId: id, ...rest } = p as Sent & { individualId: string };
      if (!store.has(id)) return { status: 'missing' };
      if (edited.has(id)) return { status: 'kept' };
      store.set(id, rest);
      if (rest.name) list.names!.set(id, rest.name);
      return { status: 'replaced' };
    });
    handlers.set('factors.undoAddIndividual', async (p) => {
      const { individualId: id } = p as { individualId: string };
      if (edited.has(id)) return { removed: false };
      remove(id);
      return { removed: true };
    });
    resetLive();
    read('a', '스피드', 0);
  });

  it('덜 보고 저장한 뒤 이어서 저장하면 한 개체로 합친다. 되돌리면 앞의 모습이 된다', async () => {
    expect(await applyOwnFactors()).toEqual({ saved: 1, individualIds: ['i1'] });
    read('b', '파워', 1);
    expect(await applyOwnFactors()).toEqual({ saved: 1, individualIds: ['i1'] });
    expect([...store.keys()]).toEqual(['i1']);
    expect(names()).toEqual([['스피드', '파워']]);

    expect(await undoOwnFactors()).toEqual({ removed: 1, kept: 0 });
    expect([...store.keys()]).toEqual(['i1']);
    expect(names()).toEqual([['스피드']]);
    expect(listed()).toEqual(['b']);
    // 되살린 줄은 다시 저장할 수 있고, 여전히 한 개체다
    await applyOwnFactors();
    expect(names()).toEqual([['스피드', '파워']]);
  });

  it('처음 저장을 되돌리면 개체를 지우고 줄을 되살려 다시 받는다', async () => {
    await applyOwnFactors();
    expect(listed()).toEqual([]);
    expect(await undoOwnFactors()).toEqual({ removed: 1, kept: 0 });
    expect(store.size).toBe(0);
    expect(listed()).toEqual(['a']);
    read('a', '스태미나', 0);
    expect(factorRows(live.value)[0]!.name).toBe('스태미나');
    // 되돌릴 것이 더 없다
    expect(await undoOwnFactors()).toEqual({ removed: 0, kept: 0 });
  });

  it('고친 개체는 지우지도 바꾸지도 않고, 새 줄은 남긴다. 앱에서 반영하면 따로 만든다', async () => {
    await applyOwnFactors();
    edited.add('i1');
    read('b', '파워', 1);
    expect(await applyOwnFactors()).toEqual({ saved: 0, individualIds: [], edited: true });
    expect(names()).toEqual([['스피드']]);
    expect(listed()).toEqual(['b']);
    expect(await undoOwnFactors()).toEqual({ removed: 0, kept: 1 });
    expect(names()).toEqual([['스피드']]);

    const r = await applyLive(['factors']);
    expect(r.text).toContain(m.live.factorsApart);
    expect(names()).toEqual([['스피드'], ['파워']]);
    expect(listed()).toEqual([]);
  });

  it('다른 사람과는 합치지 않는다. 앱에서 반영한 것에도 이어서 더한다', async () => {
    await applyLive(['factors']);
    read('c', '근성', 0, '2.0');
    read('b', '파워', 1);
    await applyOwnFactors();
    expect(names().sort()).toEqual([['근성'], ['스피드', '파워']]);
  });

  it('바꾸다 실패해도 인자가 사라지지 않는다', async () => {
    await applyOwnFactors();
    read('b', '파워', 1);
    const replace = handlers.get('factors.replaceAddedIndividual')!;
    handlers.set('factors.replaceAddedIndividual', fail);
    await expect(applyOwnFactors()).rejects.toThrow();
    expect(names()).toEqual([['스피드']]);
    expect(listed()).toEqual(['b']);
    handlers.set('factors.replaceAddedIndividual', replace);
    await applyOwnFactors();
    expect(names()).toEqual([['스피드', '파워']]);
  });

  it('저장을 기다리는 사이 고친 줄은 목록에 남고, 다시 저장하면 고친 값으로 바뀐다(D452)', async () => {
    read('b', '파워', 1);
    const add = handlers.get('factors.addIndividual')!;
    handlers.set('factors.addIndividual', async (p) => {
      live.value = editFactor(live.value, 'a', { stars: 1 });
      handlers.set('factors.addIndividual', add);
      return add(p);
    });
    await applyOwnFactors();
    expect(listed()).toEqual(['a']);
    expect(names()).toEqual([['스피드', '파워']]);
    // 남은 줄은 계속 읽는다. 고친 값은 그대로다
    read('a', '스피드', 0);
    expect(factorRows(live.value)[0]!.edit).toEqual({ stars: 1 });

    await applyOwnFactors();
    expect(listed()).toEqual([]);
    const [sent] = [...store.values()].map((x) => x.factors.map((f) => [f.name, f.stars]));
    expect(sent).toEqual([
      ['파워', 3],
      ['스피드', 1],
    ]);
  });

  it('사용자가 지운 개체의 인자는 이어서 저장하거나 되돌려도 되살리지 않는다', async () => {
    await applyOwnFactors();
    remove('i1');
    read('b', '파워', 1);
    await applyOwnFactors();
    expect(names()).toEqual([['파워']]);
    read('c', '근성', 2);
    await applyOwnFactors();
    expect([...store.keys()]).toEqual(['i2']);
    remove('i2');
    await undoOwnFactors();
    expect(names()).toEqual([]);
    expect(listed()).toEqual(['c']);
  });

  it('이름은 앞 개체의 것을 쓰고, 우마무스메를 뒤에 알았으면 새로 붙인다', async () => {
    await applyOwnFactors();
    read('b', '파워', 1);
    await applyOwnFactors();
    // 이름을 보내지 않으면 받는 쪽이 지금 이름을 둔다
    expect(store.get('i1')).not.toHaveProperty('name');

    read('d', '근성', 0, '2.0', 'self', null);
    await applyOwnFactors();
    read('e', '지능', 1, '2.0');
    await applyOwnFactors();
    expect(store.get('i2')).toMatchObject({ cardId: '111601' });
    expect(store.get('i2')).not.toHaveProperty('name');
    // 되돌리면 앞의 이름과, 우마무스메를 모르던 때로 돌아간다
    list.names!.set('i2', '골드 쉽');
    await undoOwnFactors();
    expect(store.get('i2')).toMatchObject({ name: '개체 2', factors: [{ name: '근성' }] });
    expect(store.get('i2')).not.toHaveProperty('cardId');
  });

  it('이어서 저장한 뒤 사용자가 고쳤으면 되돌려도 덮지 않는다', async () => {
    await applyOwnFactors();
    read('b', '파워', 1);
    await applyOwnFactors();
    edited.add('i1');
    expect(await undoOwnFactors()).toEqual({ removed: 0, kept: 1 });
    expect(names()).toEqual([['스피드', '파워']]);
    expect(listed()).toEqual([]);
  });

  it('개체가 가득 차도 이어서 저장하고 되돌린다. 고친 개체라 따로 만들 수 없으면 까닭을 알리고 모두 남긴다(D453)', async () => {
    await applyOwnFactors();
    for (let i = 2; i <= 200; i++) list.names!.set(`x${i}`, `다른 개체 ${i}`);
    const full = vi.fn(fail);
    handlers.set('factors.addIndividual', full);
    read('b', '파워', 1);
    await applyOwnFactors();
    expect(names()).toEqual([['스피드', '파워']]);
    await undoOwnFactors();
    expect(names()).toEqual([['스피드']]);
    expect(full).not.toHaveBeenCalled();

    edited.add('i1');
    expect(await applyLive(['factors'])).toEqual({ ok: false, text: m.live.factorsFull });
    expect(full).toHaveBeenCalledOnce();
    expect(names()).toEqual([['스피드']]);
    expect(listed()).toEqual(['b']);
  });

  it('버블에서 저장한 개체에 앱에서 더하면 버블에서 되돌리지 않는다', async () => {
    await applyOwnFactors();
    read('b', '파워', 1);
    await applyLive(['factors']);
    expect(names()).toEqual([['스피드', '파워']]);
    expect(liveStatus.value.own).toBeUndefined();
    expect(await undoOwnFactors()).toEqual({ removed: 0, kept: 0 });
    expect(names()).toEqual([['스피드', '파워']]);
  });

  it('저장을 기다리는 사이 목록을 비우면 그 개체를 기억하지 않는다', async () => {
    const wait = applyOwnFactors();
    resetLive();
    await wait;
    expect(await undoOwnFactors()).toEqual({ removed: 0, kept: 0 });
    read('b', '파워', 1);
    await applyOwnFactors();
    expect(names()).toEqual([['스피드'], ['파워']]);
  });

  it('본인이 둘이면 마지막으로 본 개체의 이름을 앞세우고, 저장하는 것과 수가 맞는다(D467)', async () => {
    catalog.value = {
      byId: {
        cards: new Map(
          ['세이운 스카이', '스페셜 위크'].map((label, i) => [`c${i}`, { id: `c${i}`, label }]),
        ),
      },
    } as unknown as typeof catalog.value;
    resetLive();
    const see = (key: string, name: string, person: string, cardId: string | null) =>
      onEvent({
        ...(events[1] as Extract<RecognitionEvent, { type: 'factor' }>),
        ...{ key, name, owner: { id: person, role: 'self', cardId, row: 0, column: 0 } },
      });
    see('a', '스피드', 'A', 'c0');
    expect(liveStatus.value.own).toEqual({ name: '세이운 스카이', ready: 1, check: 0 });
    see('b', '파워', 'B', 'c1');
    see('b2', '근성', 'B', 'c1');
    expect(liveStatus.value.own).toMatchObject({ name: '스페셜 위크', others: 1 });
    // 앞의 개체를 다시 열면 그 이름이다. 저장은 여전히 둘 다다
    see('a', '스피드', 'A', 'c0');
    expect(liveStatus.value.own).toMatchObject({ name: '세이운 스카이', others: 1 });
    // 지금 보는 개체가 누구인지 모르면 다른 개체의 이름을 대지 않는다
    see('c', '지능', 'C', null);
    const own = liveStatus.value.own!;
    expect(own).toMatchObject({ name: null, others: 2 });
    const r = await applyOwnFactors();
    expect(r.individualIds).toHaveLength(own.others! + 1);
    expect(r.saved).toBe(own.ready);
    expect(liveStatus.value.own).toMatchObject({ others: 2, ready: 0, saved: true });
    catalog.value = null;
  });

  it('초상이 가려 누구 것인지 모르는 줄은 앞 개체에 섞어 저장하지 않고, 남긴 수를 알린다(D492)', async () => {
    resetLive();
    const see = (
      key: string,
      name: string,
      owner: Partial<FactorOwner> & Pick<FactorOwner, 'id'>,
    ) =>
      onEvent({
        ...(events[1] as Extract<RecognitionEvent, { type: 'factor' }>),
        ...{ key, name, owner: { role: 'self', cardId: null, row: 0, column: 0, ...owner } },
      });
    const lost = { id: '2.u', role: 'unknown' } as const;
    session.value = { source: {}, forget() {} } as unknown as typeof session.value;
    ownerHidden.value = true;
    see('a', '스피드', { id: 'A', cardId: '111601' });
    expect(liveStatus.value.ownerHidden).toBeUndefined();
    see('u1', '파워', lost);
    see('u2', '근성', { ...lost, row: 1 });
    expect(liveStatus.value.ownerHidden).toBe(true);
    // 부모의 줄을 읽어도 본인이 누구인지는 여전히 모른다
    see('p', '지능', { id: '2.1', role: 'ancestor', cardId: '110001' });
    expect(liveStatus.value.ownerHidden).toBe(true);
    // 저장하는 것은 앞 개체의 줄뿐이고, 모르는 두 줄은 빠진다고 알린다
    expect(liveStatus.value.own).toMatchObject({ ready: 1, check: 2 });
    await applyOwnFactors();
    expect(names()).toEqual([['스피드']]);
    expect(listed()).toEqual(expect.arrayContaining(['u1', 'u2']));
    expect(liveStatus.value.own).toMatchObject({ ready: 0, check: 2 });
    // 초상이 보이면 저절로 사라진다. 자리만 옮겼는데 알아보지 못한 때도 마찬가지다
    ownerHidden.value = false;
    expect(liveStatus.value.ownerHidden).toBeUndefined();
    ownerHidden.value = true;
    see('u1', '파워', { id: 'B', cardId: '110501' });
    expect(liveStatus.value.ownerHidden).toBeUndefined();
    session.value = null;
    ownerHidden.value = false;
  });

  it('추정한 카드는 이름만 보이고 저장하지 않는다. 의상이 틀릴 수 있다(D494)', async () => {
    catalog.value = {
      byId: {
        cards: new Map([
          ['c0', { id: 'c0', label: '사쿠라 바쿠신 오 [의상]', name: '사쿠라 바쿠신 오' }],
        ]),
      },
    } as unknown as typeof catalog.value;
    resetLive();
    const see = (key: string, name: string, row: number, card: Partial<FactorOwner>) =>
      onEvent({
        ...(events[1] as Extract<RecognitionEvent, { type: 'factor' }>),
        ...{ key, name, owner: { id: 'A', role: 'self', cardId: null, row, column: 0, ...card } },
      });
    see('a', '스피드', 0, { guessId: 'c0' });
    expect(liveStatus.value.own).toMatchObject({ name: '사쿠라 바쿠신 오', ready: 1 });
    const r = await applyOwnFactors();
    expect(store.get(r.individualIds[0]!)).not.toHaveProperty('cardId');
    expect(liveStatus.value.own).toMatchObject({ name: '사쿠라 바쿠신 오', saved: true });
    // 이어서 저장해도 마찬가지고, 뚜렷이 알아본 뒤에만 적는다
    see('b', '파워', 1, { guessId: 'c0' });
    await applyOwnFactors();
    expect([...store.values()].map((x) => 'cardId' in x)).toEqual([false]);
    see('c', '근성', 2, { cardId: 'c0' });
    await applyOwnFactors();
    expect([...store.values()]).toMatchObject([{ cardId: 'c0' }]);
    catalog.value = null;
  });

  it('모르던 줄이 누구의 것인지 정해지면 안내를 거둔다. 이름을 못 읽은 줄로는 알리지 않는다(D494)', () => {
    resetLive();
    const see = (key: string, name: string | null, id: string, role: FactorOwner['role']) =>
      onEvent({
        ...(events[1] as Extract<RecognitionEvent, { type: 'factor' }>),
        ...{ key, name, owner: { id, role, cardId: null, row: 0, column: 0 } },
      });
    const told = () => liveStatus.value.ownerHidden ?? false;
    session.value = { source: {}, forget() {} } as unknown as typeof session.value;
    ownerHidden.value = true;
    see('a', '스피드', 'A', 'self');
    // 이름이 가려 별만 보인 줄
    see('n', null, '2.u', 'unknown');
    see('p', '지능', 'P', 'ancestor');
    expect(told()).toBe(false);
    see('u1', '파워', '3.u', 'unknown');
    see('u2', '근성', '3.u', 'unknown');
    see('n', null, 'A', 'self');
    expect(told()).toBe(true);
    // 겹친 줄로 부모의 목록에 이어졌다. 모르는 줄이 남아 있는 동안은 알린다
    see('u1', '파워', 'P', 'ancestor');
    expect(told()).toBe(true);
    see('u2', '근성', 'P', 'ancestor');
    expect(told()).toBe(false);
    // 이름이 가려 별만 보인 줄이 남아도 거둔다
    see('u3', '근성', '4.u', 'unknown');
    see('n4', null, '4.u', 'unknown');
    expect(told()).toBe(true);
    see('u3', '근성', 'P', 'ancestor');
    expect(told()).toBe(false);
    session.value = null;
    ownerHidden.value = false;
  });

  it('버블에는 저장한 뒤에도 이름과 되돌릴 수 있음을 알린다. 앱에서 반영한 것은 아니다', async () => {
    expect(liveStatus.value.own).toEqual({ name: null, ready: 1, check: 0 });
    await applyOwnFactors();
    expect(liveStatus.value.own).toEqual({ name: null, ready: 0, check: 0, saved: true });
    await undoOwnFactors();
    await applyLive(['factors']);
    expect(liveStatus.value.own).toBeUndefined();
  });
});
