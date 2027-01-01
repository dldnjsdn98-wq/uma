/**
 * 세션 바꾸기와 저장소 알림이 겹칠 때(D99). 실제 IndexedDB처럼 읽고 쓰는 데 시간이 걸리는 저장소로 본다:
 * 메모리 저장소는 너무 빨라 겹치지 않는다.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Platform } from '@uma/platform';
import { initRuntime, keyedStore } from '@uma/runtime';
import { createMemoryBackend, createStorage, type StorageBackend } from '@uma/storage';
import type * as CaptureNs from '@uma/capture';
import type * as StateNs from './state.ts';
import { sessionsStore } from './store.ts';

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    skills: signal(null),
    skillNames: signal([]),
    deckEvents: signal(null),
    tiers: signal(null),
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
interface Options {
  onEvent(e: unknown): void;
  beforeIngest(frame: unknown): Promise<void>;
  onFrame(info: unknown, stats: unknown): void;
  source: { stop(): void };
}
const pipelines = vi.hoisted(() => [] as Options[]);
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  createCapturePipeline: (o: Options) => {
    pipelines.push(o);
    return {
      run: () => new Promise(() => {}),
      pause() {},
      resume() {},
      stop: () => o.source.stop(),
    };
  },
}));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 저장소 일 하나마다 앞뒤로 걸리는 시간(ms). 어느 쪽이 느리든 겹침이 없어야 한다 */
const SPEEDS = {
  '쓰기가 느림': { entries: 3, get: 2, put: 15, other: 4 },
  '목록이 느림': { entries: 25, get: 8, put: 4, other: 4 },
};
let delay: Record<string, number> = SPEEDS['쓰기가 느림'];
/** 이 이름의 일이 실패하게 한다 */
let failing: string | null = null;
/** 기록 목록을 통째로 읽은 횟수 */
let listed = 0;
const slow = (b: StorageBackend): StorageBackend =>
  new Proxy(b, {
    get(target, name: string) {
      const f = Reflect.get(target, name) as unknown;
      if (typeof f !== 'function') return f;
      return async (...args: unknown[]) => {
        await wait(delay[name] ?? delay['other']!);
        if (failing === name) throw new Error('storage');
        if (name === 'entries' && args[0] === sessionsStore.name) listed++;
        const out = await (f as (...a: unknown[]) => unknown).apply(target, args);
        await wait(delay[name] ?? delay['other']!);
        return out;
      };
    },
  });

let S: typeof StateNs;
beforeAll(async () => {
  const storage = createStorage(slow(createMemoryBackend()));
  initRuntime({
    storage,
    platform: {
      kind: 'web',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
    } as unknown as Platform,
  });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  await S.initTraining();
});
/** 겹친 일이 모두 끝날 때까지 */
const settle = () => wait(400);
const stored = () => keyedStore(sessionsStore);
beforeEach(() => {
  failing = null;
});
afterEach(async () => {
  failing = null;
  S.stopLive();
  await settle();
});

const hud = (key: string, turnsLeft: number, stats: number[]) => ({
  type: 'training-hud',
  at: 0,
  key,
  dateText: '주니어급 데뷔 이전',
  turnsLeft,
  stats,
  skillPt: 200,
  moodText: null,
  energy: 80,
});
const OLD = [152, 154, 135, 109, 139];
const NEW = [116, 141, 142, 83, 113];
const connect = async (kind = 'android') => {
  await S.startLive({
    kind,
    label: '폰',
    frames: async function* () {},
    stop: () => {},
  } as never);
  return (e: unknown) => pipelines.at(-1)!.onEvent(e);
};
const turns = () => S.state.value.turns.map((t) => t.turn);
/** 지금 세션이 살아 있고, 읽은 턴이 저장소에도 남았는지 */
const expectKept = async (turn: number, not: (string | null)[]) => {
  await S.persistNow();
  await settle();
  const id = S.activeId.value;
  expect(id).not.toBeNull();
  expect(not).not.toContain(id);
  expect(turns()).toContain(turn);
  const rec = await stored().get(id!);
  expect(rec!.log.some((e) => e.kind === 'hud')).toBe(true);
  expect(S.records.value.map((r) => r.id)).toContain(id);
};

describe.each(Object.entries(SPEEDS))('새 육성으로 넘어갈 때 새 기록이 남는다(D99): %s', (_, d) => {
  beforeEach(() => void (delay = d));

  it('자동 전환, 이어서 [되돌리기]', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const on = await connect();
    on(hud('h1', 6, OLD));
    await settle();
    on(hud('h2', 11, NEW));
    on(hud('h3', 10, NEW));
    await settle();
    expect(S.rolledFrom.value).toBe(first);
    on(hud('h4', 9, NEW));
    await expectKept(3, [first]);
    const second = S.activeId.value!;
    await S.undoRollover();
    await settle();
    expect(S.activeId.value).toBe(first);
    expect(turns()).toEqual([6]);
    expect(await stored().get(second)).toBeUndefined();
    expect(S.records.value.map((r) => r.id)).not.toContain(second);
  });

  it('끝낸 뒤 [새 육성 시작]', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const on = await connect();
    on(hud('h1', 6, OLD));
    S.endSession();
    on(hud('h2', 11, NEW));
    await S.startNextRun();
    on(hud('h3', 10, NEW));
    await expectKept(2, [first]);
  });

  it('[새 육성 시작]을 거듭 눌러도 새 기록은 하나다(D447)', async () => {
    await S.startSession({ trainee: '100101' });
    const on = await connect();
    on(hud('h1', 6, OLD));
    S.endSession();
    on(hud('h2', 11, NEW));
    await S.persistNow();
    const count = S.records.value.length;
    const first = S.startNextRun();
    expect(S.startingNext.value).toBe(true);
    await wait(5);
    await Promise.all([first, S.startNextRun(), S.startNextRun()]);
    await settle();
    expect(S.startingNext.value).toBe(false);
    expect(S.records.value).toHaveLength(count + 1);
    expect(turns()).toEqual([1]);
  });

  it('끝낸 육성의 남은 턴은 [새 육성 시작]으로 옮기지 않는다: 기록은 둘뿐이고 또 넘어가지 않는다(D101)', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const before = S.records.value.length;
    const on = await connect();
    on({ ...hud('h1', 2, OLD), skillPt: 240 });
    S.endSession();
    on({ ...hud('h1', 2, OLD), skillPt: 140 }); // 끝낸 뒤 스킬을 삼
    await S.startNextRun();
    const second = S.activeId.value!;
    expect(turns()).toEqual([]);
    on(hud('h2', 11, NEW));
    on(hud('h3', 10, NEW));
    await expectKept(2, [first]);
    expect(S.activeId.value).toBe(second);
    expect(turns()).toEqual([1, 2]);
    expect(S.rolledFrom.value).toBeNull();
    expect(S.records.value).toHaveLength(before + 1);
  });

  it('[새 육성 시작] 뒤에도 끝난 육성의 화면이 떠 있어 Pt만 바뀌면 적지 않는다. 턴이 진행되면 적는다(D104)', async () => {
    const begin = async () => {
      await S.startSession({ trainee: '100101' });
      const first = S.activeId.value!;
      const on = await connect();
      on({ ...hud('h1', 2, OLD), skillPt: 240 });
      S.endSession();
      const going = S.startNextRun();
      on({ ...hud('h1', 2, OLD), skillPt: 190 }); // 바꾸는 중에 와도
      await going;
      on({ ...hud('h1', 2, OLD), skillPt: 140 });
      expect(turns()).toEqual([]);
      return { on, first };
    };
    const a = await begin();
    const second = S.activeId.value;
    a.on(hud('h2', 11, NEW));
    a.on(hud('h3', 10, NEW));
    await expectKept(2, [a.first]);
    expect(S.activeId.value).toBe(second);
    expect(turns()).toEqual([1, 2]);
    expect(S.rolledFrom.value).toBeNull();
    // 실수로 끝내고 이어서 하는 경우: 다음 턴부터 적힌다
    const b = await begin();
    b.on(hud('h2', 1, OLD));
    await expectKept(11, [b.first]);
    b.on({ ...hud('h2', 1, OLD), skillPt: 90 });
    expect(S.state.value.turns.at(-1)!.skillPt).not.toBe(200);
  });

  describe('[새 육성 시작] 뒤에 끝난 육성의 화면을 잘못 읽어도 새 기록에 섞이지 않는다(D359)', () => {
    type Hud = ReturnType<typeof hud>;
    const end = (skillPt: number) => ({
      ...hud('h1', 0, OLD),
      dateText: '시니어급 12월 후반',
      turnsLeft: null,
      skillPt,
    });
    const begin = async () => {
      await S.startSession({ trainee: '100101' });
      const on = await connect();
      on(end(240));
      S.endSession();
      await S.startNextRun();
      return { on, second: S.activeId.value, count: S.records.value.length };
    };
    it.each<[string, (h: ReturnType<typeof end>) => object]>([
      ['스탯 하나를 다르게', (h) => ({ ...h, stats: h.stats.map((v, i) => (i ? v : v + 1)) })],
      ['스탯 둘만', (h) => ({ ...h, stats: [h.stats[0], h.stats[1], null, null, null] })],
      ['스탯 하나만', (h) => ({ ...h, stats: [h.stats[0], null, null, null, null] })],
      ['시기를 못 읽음', (h) => ({ ...h, dateText: null })],
      ['모두 덮임', (h) => ({ ...h, agree: { stats: [0, 0, 0, 0, 0], skillPt: 2 } })],
    ])('%s', async (_name, read) => {
      const { on, second, count } = await begin();
      on(read(end(140)));
      expect(turns()).toEqual([]);
      on(hud('h2', 11, NEW));
      on(hud('h3', 10, NEW));
      await settle();
      expect(S.activeId.value).toBe(second);
      expect(turns()).toEqual([1, 2]);
      expect(S.rolledFrom.value).toBeNull();
      expect(S.records.value).toHaveLength(count);
    });

    it('시작 화면을 본 새 육성은 읽은 칸이 모자라도 놓치지 않는다', async () => {
      const { on } = await begin();
      on({
        type: 'training-start',
        at: 0,
        key: 's1',
        trainee: [],
        supports: [],
        parents: [],
        scenario: null,
      });
      const few: Hud = hud('h2', 0, OLD);
      on({ ...few, dateText: null, turnsLeft: null, stats: [100, null, null, null, null] });
      expect(turns()).toEqual([0]);
    });
  });

  it('새 육성의 첫 턴을 읽은 뒤에 끝난 육성으로 보이는 값이 오면 그 턴도 옮기지 않는다(D101)', async () => {
    await S.startSession({ trainee: '100101' });
    const on = await connect();
    on(hud('h1', 6, OLD));
    S.endSession();
    on(hud('h2', 11, NEW));
    on(hud('h3', 6, OLD));
    await S.startNextRun();
    expect(turns()).toEqual([]);
  });

  it('끝낸 뒤 다시 연결', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    (await connect())(hud('h1', 6, OLD));
    S.endSession();
    S.stopLive();
    const on = await connect();
    on(hud('h1', 11, NEW));
    await expectKept(1, [first]);
  });

  it('연속으로 두 번 넘어가도 세 기록이 모두 남는다', async () => {
    await S.startSession({ trainee: '100101' });
    const ids = [S.activeId.value!];
    const on = await connect();
    on(
      hud(
        'h1',
        4,
        OLD.map((v) => v + 100),
      ),
    );
    on(hud('h2', 11, OLD));
    on(hud('h3', 7, OLD));
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(ids[0]));
    ids.push(S.activeId.value!);
    on(hud('h4', 11, NEW));
    on(hud('h5', 10, NEW));
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(ids[1]));
    await expectKept(2, ids);
    for (const id of ids)
      expect((await stored().get(id))!.log.some((e) => e.kind === 'hud')).toBe(true);
  });

  it('바꾸는 사이에 적은 것도 이전 기록에 남는다', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const going = S.startSession({ trainee: '100201' });
    S.setHint('200762', 3); // 아직 이전 세션이다
    expect(S.activeId.value).toBe(first);
    await going;
    await settle();
    expect((await stored().get(first))!.log.some((e) => e.kind === 'set-hint')).toBe(true);
    expect(S.activeId.value).not.toBe(first);
  });
});

describe.each(Object.entries(SPEEDS))('넘어가는 사이에 멈췄다 이을 때(B13): %s', (_, d) => {
  beforeEach(() => void (delay = d));

  /** 새 육성을 확정하는 HUD까지 읽었고, 그 프레임은 아직 끝나지 않았다 */
  const begin = async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const on = await connect('video');
    const o = pipelines.at(-1)!;
    on(hud('h1', 6, OLD));
    on(hud('h2', 11, NEW));
    await o.beforeIngest({});
    on(hud('h3', 10, NEW));
    expect(S.switching()).toBe(true);
    expect(S.activeId.value).toBe(first);
    const done = (kind = 'training-hud') => o.onFrame({ kind, area: {} }, { processed: 1 });
    /** 새 기록을 열었고 아직 저장하는 중이다 */
    const opened = async () => {
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first), { interval: 1 });
      expect(S.switching()).toBe(true);
    };
    let batch = 0;
    const buy = () => {
      const screen = (kind: string) => on({ type: 'screen', at: 0, kind, profileId: 'p' });
      const pt = (skillPt: number) => {
        on({ type: 'training-skill-rows', at: 0, moving: false, rows: [], skillPt });
        done('training-skills');
      };
      screen('training-skills');
      pt(200);
      pt(45);
      screen('other');
      const key = `learned${++batch}:0`;
      const name = '외장 탱크';
      on({ type: 'training-skill', at: 0, key, name, cost: null, acquired: true, raw: [name] });
      done('other');
      screen('training-skills');
      pt(45);
    };
    return { first, on, done, opened, buy };
  };
  const pauseAndResume = () => {
    S.pauseLive(true);
    S.pauseLive(false);
  };
  const event = (key: string) => ({
    type: 'training-event',
    at: 0,
    key,
    title: key,
    titleRaw: [],
    choices: [],
    votes: { title: 2, total: 2 },
  });
  const menu = {
    type: 'training-menu',
    at: 0,
    key: 't1',
    selected: 'speed',
    gains: [10, 0, 5, 0, 0],
    skillPt: 3,
  };
  const events = () =>
    S.activeLog.value.flatMap((e) => (e.kind === 'event' ? [e.key.split(':').at(-1)] : []));
  const skillPt = () => S.state.value.turns.at(-1)!.skillPt;
  /** 시험이 끝날 때까지 시계를 멈춘다 */
  const freeze = () => {
    const t = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    onTestFinished(() => void t.mockRestore());
  };
  const WHEN = ['새 기록을 열기 전', '새 기록을 연 뒤'];

  it.each(WHEN)('%s에 이어도, 육성 화면을 견주기 전에는 산 뒤의 값을 적지 않는다', async (when) => {
    const { on, done, opened, buy } = await begin();
    if (when === WHEN[1]) await opened();
    pauseAndResume();
    done();
    await settle();
    expect(S.switching()).toBe(false);
    expect(turns()).toEqual([1, 2]);
    buy();
    expect(skillPt()).toBe(200);
    on(hud('h4', 9, NEW));
    buy();
    expect(skillPt()).toBe(45);
  });

  it.each(WHEN)(
    '%s에 이었고 저장이 끝나기 전에 읽은 육성 화면도 견준다: 같은 육성',
    async (when) => {
      const { on, done, opened, buy } = await begin();
      if (when === WHEN[1]) await opened();
      pauseAndResume();
      done();
      on(menu);
      done();
      on(hud('h4', 9, NEW));
      done();
      expect(S.switching()).toBe(true);
      await settle();
      expect(turns()).toEqual([1, 2, 3]);
      buy();
      expect(skillPt()).toBe(45);
      expect(S.state.value.menus[2]).toHaveLength(1);
    },
  );

  it.each(WHEN)(
    '%s에 이었고 저장이 끝나기 전에 읽은 육성 화면도 견준다: 다른 육성',
    async (when) => {
      const { first, on, done, opened } = await begin();
      if (when === WHEN[1]) await opened();
      pauseAndResume();
      done();
      const other = NEW.map((v) => v - 40);
      on(event('e1'));
      on(hud('h4', 9, other));
      done();
      on(hud('h5', 8, other));
      done();
      expect(S.switching()).toBe(true);
      await vi.waitFor(() => expect(turns()).toEqual([3, 4]));
      await settle();
      expect(events()).toEqual(['e1']);
      const second = S.rolledFrom.value!;
      expect(second).not.toBe(first);
      await S.openSession(second);
      expect(turns()).toEqual([1, 2]);
      expect(events()).toEqual([]);
    },
  );

  it.each(WHEN)('%s에 멈춰도, 같은 프레임의 훈련 메뉴를 새 기록에 적는다', async (when) => {
    const { on, done, opened } = await begin();
    if (when === WHEN[1]) await opened();
    S.pauseLive(true);
    if (when === WHEN[0]) await opened();
    on(menu);
    done();
    await settle();
    expect(turns()).toEqual([1, 2]);
    expect(S.state.value.menus[2]).toHaveLength(1);
  });

  describe.each(WHEN)('%s에 이었고 저장이 끝나기 전에 소스가 끝났을 때', (when) => {
    const resume = async () => {
      const g = await begin();
      if (when === WHEN[1]) await g.opened();
      pauseAndResume();
      g.done();
      return g;
    };
    const end = async () => {
      expect(S.switching()).toBe(true);
      S.stopLive();
      await settle();
    };

    it('이미 읽은 것은 새 기록에 적고, 끝난 연결의 화면은 보이지 않는다', async () => {
      const { first, on, done } = await resume();
      on({ type: 'screen', at: 0, kind: 'training-event', profileId: 'p' });
      on(event('e1'));
      done('training-event');
      on(menu);
      done();
      on(hud('h4', 9, NEW));
      done();
      await end();
      const second = S.activeId.value!;
      expect(second).not.toBe(first);
      expect(events()).toEqual(['e1']);
      expect(turns()).toEqual([1, 2, 3]);
      expect(S.state.value.menus[2]).toHaveLength(1);
      expect([S.live.value, S.screenKind.value, S.frames.value]).toEqual([null, null, 1]);
      await S.persistNow();
      const rec = await stored().get(second);
      expect(rec!.log.some((e) => e.kind === 'event')).toBe(true);
    });

    it('이미 읽은 산 뒤의 값도 견준 뒤에 적는다', async () => {
      const { on, done, buy } = await resume();
      on(hud('h4', 9, NEW));
      done();
      buy();
      await end();
      expect(turns()).toEqual([1, 2, 3]);
      expect(skillPt()).toBe(45);
    });

    it('이미 읽은 것이 다른 육성이면 가른다', async () => {
      const { on, done } = await resume();
      const other = NEW.map((v) => v - 40);
      on(event('e1'));
      on(hud('h4', 9, other));
      on(hud('h5', 8, other));
      done();
      await end();
      await vi.waitFor(() => expect(turns()).toEqual([3, 4]));
      await settle();
      expect(events()).toEqual(['e1']);
      await S.openSession(S.rolledFrom.value!);
      expect(turns()).toEqual([1, 2]);
      expect(events()).toEqual([]);
    });

    it('새 소스로 바꿨으면 앞 소스의 것은 버린다', async () => {
      const { on, done } = await resume();
      on(event('e1'));
      done();
      const now = await connect('video');
      expect(S.switching()).toBe(true);
      now(event('e2'));
      await settle();
      expect(events()).toEqual(['e2']);
    });

    it('바꾼 새 소스도 저장 전에 끝나면 새 소스의 것만 적는다', async () => {
      const { on, done } = await resume();
      on(event('e1'));
      done();
      const now = await connect('video');
      now(event('e2'));
      await end();
      expect(events()).toEqual(['e2']);
    });

    it('같은 밀리초에 연결한 새 소스도 앞 소스와 가른다', async () => {
      freeze();
      const { on, done } = await resume();
      on(event('e1'));
      done();
      const now = await connect('video');
      now(event('e2'));
      await end();
      expect(events()).toEqual(['e2']);
    });

    /** 지금부터 ms 뒤에 받은 것으로 한다 */
    const later = (ms: number, run: () => void) => {
      const t = vi.spyOn(Date, 'now').mockReturnValue(start + ms);
      run();
      t.mockRestore();
    };
    let start = 0;
    beforeEach(() => void (start = Date.now() + 1000));

    it('다른 육성의 화면이 이어졌으면 가른다: 본 시간은 받은 때로 센다', async () => {
      const { on, done } = await resume();
      const other = NEW.map((v) => v - 40);
      later(0, () => {
        on(event('e1'));
        on(hud('h4', 9, other));
        done();
      });
      later(3000, () => done());
      await end();
      await vi.waitFor(() => expect(turns()).toEqual([3]));
      await settle();
      expect(S.activeLog.value.find((e) => e.kind === 'event')?.at).toBe(start);
      await S.openSession(S.rolledFrom.value!);
      expect(turns()).toEqual([1, 2]);
    });

    it('다른 육성의 화면이 잠깐이었으면 가르지 않는다', async () => {
      const { on, done } = await resume();
      later(0, () =>
        on(
          hud(
            'h4',
            9,
            NEW.map((v) => v - 40),
          ),
        ),
      );
      later(0, () => done());
      later(1000, () => done());
      await end();
      await settle();
      expect(turns()).toEqual([1, 2]);
    });

    it('시작 화면 뒤에 육성 화면이 이어졌으면 들고 있던 덱을 버린다', async () => {
      const { on, done } = await resume();
      const trainee = [{ id: '107702', score: 0.85, count: 40 }];
      later(0, () => {
        on({
          type: 'training-start',
          at: 0,
          key: 's1',
          trainee,
          supports: [[], [], [], [], [], []],
          parents: [[], []],
        });
        done('training-start');
        done();
      });
      later(1000, () => done());
      later(3000, () => done());
      await end();
      expect(S.settings.value.value.nextDeck).toBeNull();
    });
  });

  it('같은 밀리초에 다시 연결해도 앞 연결에서 읽은 것과 합치지 않는다', async () => {
    freeze();
    await S.startSession({ trainee: '100101' });
    (await connect('video'))(event('e1'));
    (await connect('video'))(event('e1'));
    expect(events()).toEqual(['e1', 'e1']);
  });

  it('넘어가는 사이에 읽은 것도 멈추기 전과 이은 뒤를 가른다', async () => {
    const { on, done, opened } = await begin();
    await opened();
    const second = S.activeId.value!;
    pauseAndResume();
    on(event('e1'));
    done();
    on(event('e2'));
    on(menu);
    done();
    await settle();
    expect(events()).toEqual(['e1', 'e2']);
    expect(S.state.value.menus[2]).toHaveLength(1);
    S.splitResumed();
    await settle();
    expect(S.activeId.value).not.toBe(second);
    expect(events()).toEqual(['e2']);
    await S.openSession(second);
    expect(events()).toEqual(['e1']);
    expect(turns()).toEqual([1, 2]);
    expect(S.state.value.menus[2]).toBeUndefined();
  });

  it.each(WHEN)(
    '%s에 멈춘 채 [되돌리기]하면 그 프레임의 것은 되돌린 기록에 적는다',
    async (when) => {
      const { first, on, done, opened } = await begin();
      if (when === WHEN[1]) await opened();
      S.pauseLive(true);
      await settle();
      await S.undoRollover();
      on(event('e1'));
      done();
      expect(S.activeId.value).toBe(first);
      expect(events()).toEqual(['e1']);
    },
  );

  it('멈춘 사이 다른 기록을 열었으면 그 프레임의 것을 적지 않는다', async () => {
    const { on, done } = await begin();
    S.pauseLive(true);
    await settle();
    await S.startSession({ trainee: '100201' });
    on(event('e1'));
    done();
    expect(events()).toEqual([]);
  });
});

describe.each(Object.entries(SPEEDS))('저장소 알림과 지금 세션: %s', (_, d) => {
  beforeEach(() => void (delay = d));

  it('앱을 다시 켜고 연 세션에 적은 것은, 다른 기록을 지워도 저장 전 값이 남는다', async () => {
    await S.startSession({ trainee: '100101' });
    const other = S.activeId.value!;
    // 이 창이 쓰지 않은 기록(지난번 실행)
    const old = {
      ...(await stored().get(other))!,
      id: 'trn-old',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    await stored().put('trn-old', old);
    await settle();
    await S.openSession('trn-old');
    S.setHint('200762', 2);
    await S.removeSession(other);
    await settle();
    expect(S.activeId.value).toBe('trn-old');
    expect(S.state.value.hints['200762']?.hintLv).toBe(2);
  });

  it('저장소를 읽지 못한 것은 지워진 것이 아니다', async () => {
    await S.startSession({ trainee: '100101' });
    await settle();
    const id = S.activeId.value;
    failing = 'get';
    await S.reloadFromStore();
    expect(S.activeId.value).toBe(id);
  });

  it('첫 저장이 끝나기 직전에 읽은 결과가 늦게 와도 닫지 않는다', async () => {
    // 읽기는 바로 하고 결과만 늦게 온다: 저장 전 상태를 읽고, 저장이 끝난 뒤에 받는다
    for (let ms = 0; ms <= 24; ms += 2) {
      delay = { ...d, entries: 1, get: 20, put: 12 };
      const going = S.startSession({ trainee: '100101' });
      await wait(ms);
      void S.reloadFromStore();
      await going;
      const id = S.activeId.value;
      await wait(80);
      expect(S.activeId.value).toBe(id);
      expect(id).not.toBeNull();
    }
  });

  it('저장에 계속 실패하는 세션도 닫지 않는다', async () => {
    failing = 'put';
    await S.startSession({ trainee: '100101' });
    const id = S.activeId.value;
    await S.reloadFromStore();
    expect(S.activeId.value).toBe(id);
    expect(id).not.toBeNull();
  });

  it('내가 저장한 것의 알림으로는 목록을 다시 읽지 않고, 다른 기록이 바뀌면 읽는다(D425)', async () => {
    await S.startSession({ trainee: '100101' });
    const other = S.activeId.value!;
    await S.startSession({ trainee: '100201' });
    await settle();
    const put = async (trainee: string) => {
      const rec = (await stored().get(other))!;
      await stored().put(other, {
        ...rec,
        summary: { ...rec.summary, trainee },
      });
    };
    const shown = () => S.records.value.find((r) => r.id === other)!.summary.trainee;
    listed = 0;
    S.editDeck({ trainee: '100301' });
    await S.persistNow();
    await Promise.all([S.persistNow(), S.persistNow()]);
    await settle();
    expect(listed).toBe(0);
    expect(S.records.value[0]!.summary.trainee).toBe('100301');
    // 바깥의 변경은 내 저장과 겹쳐도 놓치지 않는다
    await put('100401');
    await settle();
    expect(shown()).toBe('100401');
    const mine = S.persistNow();
    await Promise.all([put('100501'), mine]);
    await settle();
    expect(shown()).toBe('100501');
    const first = put('100601');
    await Promise.all([S.persistNow(), first]);
    await settle();
    expect(shown()).toBe('100601');
    // 저장에 실패하면 알림이 없다: 그 뒤의 바깥 변경도 놓치지 않는다
    failing = 'put';
    await S.persistNow();
    failing = null;
    await put('100701');
    await settle();
    expect(shown()).toBe('100701');
  });

  it('목록을 읽는 사이에 저장한 것을 옛 목록이 되돌리지 않는다(D425)', async () => {
    await S.startSession({ trainee: '100101' });
    const id = S.activeId.value;
    await settle();
    for (let ms = 0; ms <= 50; ms += 5) {
      delay = { ...d, entries: 25, put: 2 };
      const trainee = `1002${ms + 10}`;
      const reading = S.reloadFromStore();
      await wait(ms);
      S.editDeck({ trainee });
      await S.persistNow();
      await reading;
      await wait(120);
      expect(S.records.value.find((r) => r.id === id)!.summary.trainee).toBe(trainee);
    }
  });

  it('바깥에서 지운 세션은 닫고, 바뀐 세션은 저장소 값으로 바꾼다', async () => {
    await S.startSession({ trainee: '100101' });
    await settle();
    const id = S.activeId.value!;
    const rec = (await stored().get(id))!;
    await stored().put(id, {
      ...rec,
      updatedAt: '2000-01-01T00:00:00Z',
      log: rec.log.map((e) => (e.kind === 'deck' ? { ...e, deck: { trainee: '100201' } } : e)),
    });
    await settle();
    expect(S.state.value.deck.trainee).toBe('100201');
    await stored().delete(id);
    await settle();
    expect(S.activeId.value).toBeNull();
  });

  it('공유 중에 바깥에서 지워지면 연결도 끊고, 지운 기록을 되살리지 않는다. 다시 연결할 수 있다(D103)', async () => {
    const { connectWith } = await import('./connect.ts');
    await S.startSession({ trainee: '100101' });
    const on = await connect();
    on(hud('h1', 6, OLD));
    await S.persistNow();
    await settle();
    const id = S.activeId.value!;
    S.setHint('200762', 1); // 저장을 미뤄 둔 것이 있어도
    await stored().clear(); // 육성 기록이 없는 백업으로 바꿈
    await settle();
    expect(S.activeId.value).toBeNull();
    expect(S.live.value).toBeNull();
    expect(S.ended.value).toBeNull();
    await wait(1600);
    expect(await stored().get(id)).toBeUndefined();
    const start = vi.fn(async () => ({
      kind: 'android',
      label: '폰',
      frames: async function* () {},
      stop: () => {},
    }));
    await connectWith(start as never);
    expect(start).toHaveBeenCalledTimes(1);
    expect(S.live.value).not.toBeNull();
    expect(S.activeId.value).not.toBeNull();
  });

  it('여는 중에 다른 세션으로 바꾸면 나중 것이 남는다', async () => {
    await S.startSession({ trainee: '100101' });
    const a = S.activeId.value!;
    await S.startSession({ trainee: '100201' });
    const b = S.activeId.value!;
    await settle();
    await Promise.all([S.openSession(a), S.startSession({ trainee: '100301' })]);
    await settle();
    expect([a, b]).not.toContain(S.activeId.value);
    expect(S.state.value.deck.trainee).toBe('100301');
    expect(S.settings.value.value.activeId).toBe(S.activeId.value);
  });

  describe('시작하거나 닫는 사이에 다른 기록을 열면 그 기록이 남는다(D242)', () => {
    const two = async () => {
      await S.startSession({ trainee: '100101' });
      const b = S.activeId.value!;
      await S.startSession({ trainee: '100201' });
      const a = S.activeId.value!;
      await settle();
      return { a, b, count: S.records.value.length };
    };
    const expectOpen = async (id: string) => {
      await settle();
      expect(S.activeId.value).toBe(id);
      expect(S.state.value.deck.trainee).toBe('100101');
      expect(S.settings.value.value.activeId).toBe(id);
    };

    it('닫는 사이: 연결도 끊지 않는다', async () => {
      const { b } = await two();
      await connect();
      await Promise.all([S.closeSession(), S.openSession(b)]);
      await expectOpen(b);
      expect(S.live.value).not.toBeNull();
    });

    it('시작하는 사이: 빈 기록을 남기지 않고, 고른 덱의 연결을 연 기록에 적지 않는다', async () => {
      const { b, count } = await two();
      const opened = vi.fn();
      await Promise.all([S.startSession({ trainee: '100301' }, opened), S.openSession(b)]);
      await expectOpen(b);
      expect(opened).not.toHaveBeenCalled();
      expect(S.records.value).toHaveLength(count);
    });

    it('자동으로 넘어가는 사이: 새 육성의 턴을 연 기록에 적지 않는다', async () => {
      const { a, b } = await two();
      const on = await connect();
      on(hud('h1', 6, OLD));
      on(hud('h2', 11, NEW));
      on(hud('h3', 10, NEW));
      on(hud('h4', 9, NEW)); // 넘어가는 중에 와도
      await S.openSession(b);
      await expectOpen(b);
      expect(turns()).toEqual([]);
      expect(S.rolledFrom.value).toBeNull();
      expect((await stored().get(a))!.log.some((e) => e.kind === 'hud')).toBe(true);
      // 그 뒤에 읽은 턴은 연 기록에 적는다
      on(hud('h5', 8, NEW));
      expect(turns()).toEqual([4]);
    });

    // 새 기록을 만든 뒤 저장이 끝나기까지의 여러 때에 연다
    it.each([0, 20, 35, 50, 65])(
      '새 기록을 저장하는 사이(%ims 뒤): [되돌리기]를 권하지 않고, 연 기록을 지우지 않는다(D407)',
      async (late) => {
        const { a, b, count } = await two();
        const on = await connect();
        on(hud('h1', 6, OLD));
        on(hud('h2', 11, NEW));
        on(hud('h3', 10, NEW));
        await vi.waitFor(() => expect(S.activeId.value).not.toBe(a), { interval: 1 });
        const made = S.activeId.value!;
        await wait(late);
        await S.openSession(b);
        await expectOpen(b);
        expect(S.rolledFrom.value).toBeNull();
        await S.undoRollover();
        await expectOpen(b);
        // 만든 새 기록도 읽은 턴과 함께 남는다
        expect((await stored().get(made))!.log.some((e) => e.kind === 'hud')).toBe(true);
        expect(S.records.value).toHaveLength(count + 1);
      },
    );

    it('새 기록을 저장하는 사이에 그 기록을 눌러도, 그동안 읽은 턴이 남는다(D407)', async () => {
      const { a } = await two();
      const on = await connect();
      on(hud('h1', 6, OLD));
      on(hud('h2', 11, NEW));
      on(hud('h3', 10, NEW));
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(a), { interval: 1 });
      const made = S.activeId.value!;
      on(hud('h4', 9, NEW));
      await S.openSession(made);
      await settle();
      expect(S.activeId.value).toBe(made);
      expect(turns()).toEqual([1, 2, 3]);
    });

    it('[되돌리기]는 넘어오며 만든 기록만 지운다(D407)', async () => {
      const { a, b, count } = await two();
      await S.openSession(b);
      S.rolledFrom.value = a;
      await S.undoRollover();
      await settle();
      expect(S.activeId.value).toBe(a);
      expect(await stored().get(b)).toBeDefined();
      expect(S.records.value).toHaveLength(count);
    });

    it('닫는 사이에 새 육성을 알아봐도 닫는다', async () => {
      const { count } = await two();
      const on = await connect();
      on(hud('h1', 6, OLD));
      on(hud('h2', 11, NEW));
      const closing = S.closeSession();
      on(hud('h3', 10, NEW));
      await closing;
      await settle();
      expect(S.activeId.value).toBeNull();
      expect(S.live.value).toBeNull();
      expect(S.records.value).toHaveLength(count);
    });

    it('자동으로 넘어가는 사이에 [새 육성 시작]을 눌러도 기록은 하나이고 첫 턴이 남는다', async () => {
      const { a, count } = await two();
      const on = await connect();
      on(hud('h1', 6, OLD));
      S.endSession();
      on(hud('h2', 11, NEW));
      on(hud('h3', 10, NEW));
      await S.startNextRun();
      await expectKept(1, [a]);
      expect(turns()).toEqual([1, 2]);
      expect(S.records.value).toHaveLength(count + 1);
    });

    it('시작 화면을 본 뒤 읽은 이벤트는 새 기록을 열지 못했으면 앞 기록에 남는다', async () => {
      const { a, b } = await two();
      const on = await connect();
      on(hud('h1', 6, OLD));
      on({
        type: 'training-start',
        at: 0,
        key: 's1',
        trainee: [{ id: '107702', score: 0.85, count: 40 }],
        supports: [[], [], [], [], [], []],
        parents: [[], []],
      });
      on({
        type: 'training-event',
        at: 0,
        key: 'e1',
        title: '새 이벤트',
        titleRaw: [],
        choices: [],
        votes: { title: 2, total: 2 },
      });
      await Promise.all([S.startSession(), S.openSession(b)]);
      await expectOpen(b);
      expect((await stored().get(a))!.log.some((e) => e.kind === 'event')).toBe(true);
    });
  });
});
