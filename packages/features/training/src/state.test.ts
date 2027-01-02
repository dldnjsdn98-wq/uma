import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Platform } from '@uma/platform';
import { getPlatform, getStorage, initRuntime, intents } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import type { FeatureModule } from '@uma/schema';
import type * as ShellNs from '@uma/feature-shell/selectors';
import type * as OverlayModelNs from './overlay-model.ts';
import type * as StateNs from './state.ts';
import type * as CaptureNs from '@uma/capture';
import { timeline } from '@uma/domain/training';

type StateModule = typeof StateNs;

// 데이터·캡처·Worker는 이 테스트에서 쓰지 않는다(상태와 저장만)
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    skills: signal(null),
    skillNames: signal([]),
    deckEvents: signal(null),
    scenarios: signal([]),
    races: signal([]),
    tiers: signal(null),
    loadBase: async () => {},
    loadDeckEvents: vi.fn(async () => {}),
    // 제목 색인: '매끈매끈' 제목만 서포트 20077로
    titleLookup: signal((t: string | null) =>
      t?.includes('매끈매끈')
        ? [{ kind: 'support', id: '20077' }]
        : t === '프린세스, 도주!'
          ? [
              { kind: 'support', id: '10063', eventId: 's10063-d6111419' },
              { kind: 'chara', id: '100101', eventId: 'c100101-d6111419' },
            ]
          : [],
    ),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: () => undefined, support: () => undefined },
  };
});
// 진단을 켜고 끌 수 있게
vi.mock('@uma/feature-shell/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  const real = await orig<typeof ShellNs>();
  return { ...real, appSettings: signal(real.appSettings.value) };
});
vi.mock('./overlay-model.ts', async (orig) => {
  const real = await orig<typeof OverlayModelNs>();
  return { ...real, overlaySnapshot: vi.fn(real.overlaySnapshot) };
});
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
// 파이프라인은 받은 옵션만 기록한다(실제 프레임 처리는 하지 않음)
const pipelineOpts = vi.hoisted(() => [] as Record<string, unknown>[]);
/** 다음 파이프라인의 run()(없으면 끝나지 않음) */
const runs = vi.hoisted(() => ({ next: null as Promise<void> | null }));
const exits = vi.hoisted(() => [] as CaptureNs.MenuExitOptions[]);
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  menuExitRecognizer: (o: CaptureNs.MenuExitOptions) => (exits.push(o), {}),
  createCapturePipeline: (o: Record<string, unknown>) => {
    pipelineOpts.push(o);
    (o.registry as CaptureNs.RecognizerRegistry).instantiate();
    // 실제처럼 끊을 때까지 돌고, 끊으면 소스도 멈춘다
    return {
      run: () => runs.next ?? new Promise(() => {}),
      pause() {},
      resume() {},
      stop: () => (o.source as { stop(): void }).stop(),
      paused: false,
      stats: {},
    };
  },
}));
vi.mock('@uma/feature-skill-budget/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { budgetPlan: signal(null) };
});
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});

vi.mock('@uma/feature-import/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { liveFound: signal({ running: false, count: 0 }) };
});

const platform = {
  kind: 'web',
  capabilities: new Set(),
  has: () => false,
  info: { appVersion: '0', os: 'test' },
} as unknown as Platform;

let feature: FeatureModule;
let S: StateModule;

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform });
  feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
});

describe('세션 기록', () => {
  it('시작 → 기록 → 저장 → 다시 열기', async () => {
    await S.startSession({ trainee: '100101', supports: ['30001'] });
    const id = S.activeId.value!;
    S.append({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, 'c1:hint:n1');
    S.append({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, 'c1:hint:n1'); // 갱신
    S.setHint('200762', 2);
    expect(S.activeLog.value.filter((e) => e.kind === 'hint')).toHaveLength(1);
    await S.persistNow();
    expect(S.records.value[0]!.summary.trainee).toBe('100101');

    await S.closeSession();
    expect(S.activeId.value).toBeNull();
    await S.loadRecords();
    await S.openSession(id);
    expect(S.state.value.deck.trainee).toBe('100101');
    expect(S.state.value.hints['200762']!.hintLv).toBe(2);
  });

  it('수동 수정(턴 고치기·거절)도 기록이라 다시 열어도 그대로', async () => {
    S.append(
      {
        kind: 'hud',
        dateText: '주니어급 7월 전반',
        stats: [100, 90, 35, 80, 70],
        skillPt: 120,
        moodText: '보통',
        energy: 80,
        turnsLeft: 59,
      },
      'c1:hud:h0',
    );
    S.setTurn(13, [null, null, 95, null, null]);
    S.append({ kind: 'event', title: '읽을 수 없는 제목', choices: [] }, 'c1:event:e1');
    const events = () => S.state.value.unresolved.filter((u) => u.kind === 'event');
    expect(events()).toHaveLength(1);
    S.rejectEntry('c1:event:e1');
    expect(events()).toHaveLength(0);
    const id = S.activeId.value!;
    await S.closeSession();
    await S.openSession(id);
    expect(S.state.value.turns[0]!.stats).toEqual([100, 90, 95, 80, 70]);
    expect(events()).toHaveLength(0);
  });

  it('구입장 처리기가 없으면 보내지 않는다', async () => {
    expect(S.canSendBudget()).toBe(false);
    expect(await S.sendToBudget(false)).toBe(0);
  });

  it('구입장 처리기가 있으면 힌트를 { hints }로 보낸다', async () => {
    const got: unknown[] = [];
    const off = intents.register('skill-budget', {
      'skillBudget.importCandidates': async (p) => {
        got.push(p);
        return { added: 1, updated: 0, unknown: [] };
      },
    });
    // 대조표 없이 들어온 힌트 문구는 스킬을 몰라 빠지고, 직접 지정한 힌트만 간다
    expect(await S.sendToBudget(false)).toBe(1);
    // 보낸 뒤에 배웠으면 습득으로 알린다(D180)
    S.setAcquired('200762', true);
    expect(await S.sendToBudget(false)).toBe(0);
    S.setAcquired('200762', null);
    off();
    expect(got).toMatchObject([
      { hints: [{ skillId: '200762', hintLv: 2 }], mode: 'merge', open: false, points: 120 },
      { hints: [], owned: ['200762'], mode: 'merge', open: false, points: 120 },
    ]);
  });

  it('백업에 세션이 들어가고 되살아난다(획득 체크·부모 인자 연결·출주표·목적·내 이벤트 기록 포함, TRN-09·10)', async () => {
    const id = S.activeId.value!;
    S.setAcquired('200012', true);
    S.linkParent(0, 'ind-e2e');
    S.setRaceEntries([
      { turn: 33, raceId: '101101' },
      { turn: 20, raceId: '100201' },
    ]);
    S.setPurpose('factor');
    const now = new Date().toISOString();
    const mine = {
      id: 'my-backup',
      title: '백업 왕복 확인용 기록',
      choices: [{ label: '가자', result: '스피드 +10' }],
      scenarioId: null,
      owner: { kind: 'unknown' as const, id: null },
      trainee: null,
      picked: 0,
      memo: '',
      savedAt: now,
      updatedAt: now,
    };
    await S.saveMyEvent(mine);
    await S.persistNow();
    const slices = [feature.backup!];
    const { blob } = await exportBackup(slices, { only: ['training'] });
    // 지운 뒤 백업으로 되살린다
    await S.removeSession(id);
    expect(S.records.value.find((r) => r.id === id)).toBeUndefined();
    const report = await importBackup(slices, new File([blob], 'b.zip'), { only: ['training'] });
    expect(report.restored).toContain('training');
    await S.loadRecords();
    await S.openSession(id);
    expect(S.state.value.acquired['200012']).toEqual({ acquired: true, manual: true });
    expect(S.state.value.parentLinks).toEqual(['ind-e2e', null]);
    expect(S.state.value).toMatchObject({
      entries: [
        { turn: 20, raceId: '100201' },
        { turn: 33, raceId: '101101' },
      ],
      purpose: 'factor',
    });
    // 내 이벤트 기록: 지운 뒤 가져오면 돌아온다
    await S.deleteMyEvent('my-backup');
    expect(S.myEvents.value.find((e) => e.id === 'my-backup')).toBeUndefined();
    await importBackup(slices, new File([blob], 'b.zip'), { only: ['training'] });
    await S.loadMyEvents();
    expect(S.myEvents.value.find((e) => e.id === 'my-backup')).toEqual({
      ...mine,
      updatedAt: expect.any(String),
    });
    await S.deleteMyEvent('my-backup'); // 뒤 테스트에 남기지 않는다
  });

  it('삭제', async () => {
    const id = S.activeId.value!;
    await S.removeSession(id);
    expect(S.activeId.value).toBeNull();
    expect(S.records.value.find((r) => r.id === id)).toBeUndefined();
  });

  it('주인을 모르는 이벤트는 그 이벤트만 더한다. 육성마를 알면 다른 육성마의 것은 뺀다(D112)', async () => {
    const { loadDeckEvents } = await import('./data.ts');
    const load = vi.mocked(loadDeckEvents);
    await S.startSession({ trainee: '100201' });
    S.append({ kind: 'event', title: '프린세스, 도주!', choices: [] }, 'c1:event:e1');
    const own = { kind: 'support', id: '10063', eventId: 's10063-d6111419' };
    expect(load.mock.lastCall![1]).toEqual({ supports: [], chara: null, shared: [own] });
  });

  it('덱이 비어 대조 못 한 이벤트 제목은 색인으로 주인을 찾아 대조표에 더한다', async () => {
    const data = await import('./data.ts');
    const load = vi.mocked(data.loadDeckEvents);
    await S.startSession({});
    S.append({ kind: 'event', title: '매끈매끈. 탱글탱글.', choices: [] }, 'c1:event:e2');
    expect(load).toHaveBeenLastCalledWith(expect.anything(), {
      supports: ['20077'],
      chara: null,
      shared: [],
    });
    // 덱이 비어도 공통 이벤트 대조표는 만든다(주인 없이도 불렀다)
    expect(load.mock.calls.some(([, x]) => x?.supports.length === 0)).toBe(true);
  });
});

describe('오버레이 상태 동기화', () => {
  it('오버레이를 다른 곳에서 닫으면(안드로이드 패널 닫기·버블 닫기) overlayState.open이 false가 된다', async () => {
    let push: (s: { open: boolean; clickThrough: boolean }) => void = () => {};
    const overlay = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      onState: vi.fn((cb: typeof push) => {
        push = cb;
        return () => {};
      }),
      publish: vi.fn(),
    };
    const p = platform as { overlay?: unknown };
    p.overlay = overlay;
    try {
      const O = await import('./overlay-state.ts');
      const off = O.wireOverlay()!;
      push({ open: true, clickThrough: false });
      expect(O.overlayState.value.open).toBe(true);
      expect(overlay.publish).toHaveBeenCalledWith('training', expect.anything());
      push({ open: false, clickThrough: false });
      expect(O.overlayState.value.open).toBe(false);
      // 닫혀 있으면 보낼 것을 만들지도 않고, 다시 열면 그때의 값을 보낸다(D445)
      const { overlaySnapshot } = await import('./overlay-model.ts');
      vi.mocked(overlaySnapshot).mockClear();
      overlay.publish.mockClear();
      await S.startSession({ trainee: '100101' });
      S.append({ kind: 'end' });
      expect(overlaySnapshot).not.toHaveBeenCalled();
      push({ open: true, clickThrough: false });
      expect(overlay.publish).toHaveBeenCalledTimes(1);
      push({ open: false, clickThrough: false });
      off();
    } finally {
      delete p.overlay;
    }
  });
});

describe('실시간 연결', () => {
  it('안드로이드 소스의 영역 후보·오버레이 가림을 파이프라인에 넘긴다(가져오기와 같은 연결)', async () => {
    const source = {
      kind: 'android',
      label: '폰',
      frames: async function* () {},
      stop: () => {},
      areaCandidates: () => [[0, 0.04, 1, 0.96]],
      occlusions: () => [[0.5, 0, 0.5, 0.34]],
    };
    await S.startLive(source as never);
    const o = pipelineOpts.at(-1)!;
    expect((o.areaCandidates as () => unknown)()).toEqual([[0, 0.04, 1, 0.96]]);
    expect((o.occlusions as () => unknown)()).toEqual([[0.5, 0, 0.5, 0.34]]);
    S.stopLive();
    // 메서드가 없는 소스(데스크톱·웹)는 빈 배열
    await S.startLive({
      kind: 'screen',
      label: '화면',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const p = pipelineOpts.at(-1)!;
    expect((p.areaCandidates as () => unknown)()).toEqual([]);
    expect((p.occlusions as () => unknown)()).toEqual([]);
    S.stopLive();
  });
});

describe('training.setPaused(UI 점검 #10 [다시 시작])', () => {
  it('기존 일시 정지 상태(paused)를 그대로 쓰고, 인식 중이 아니면 아무 일도 하지 않는다', async () => {
    const setPaused = feature.intents!['training.setPaused']!;
    await setPaused({ paused: true } as never);
    expect(S.paused.value).toBe(false);
    await S.startLive({
      kind: 'screen',
      label: '화면',
      frames: async function* () {},
      stop: () => {},
    } as never);
    S.pauseLive(true);
    expect(S.paused.value).toBe(true);
    await setPaused({ paused: false } as never);
    expect(S.paused.value).toBe(false);
    await setPaused({ paused: true } as never);
    expect(S.paused.value).toBe(true);
    S.stopLive();
    expect(S.paused.value).toBe(false);
  });
});

describe('새 육성 자동 감지(실기기 APK 108·109)', () => {
  const hudEvent = (key: string, dateText: string, stats: number[], turnsLeft: number) => ({
    type: 'training-hud',
    at: 0,
    key,
    dateText,
    turnsLeft,
    stats,
    skillPt: 100,
    moodText: null,
    energy: 80,
  });

  it('근거가 두 HUD 연속일 때만 새 세션, [되돌리기]로 이전 세션', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const onEvent = pipelineOpts.at(-1)!.onEvent as (e: unknown) => void;
    onEvent(hudEvent('h1', '주니어급 9월 전반', [140, 141, 121, 83, 143], 4));
    expect(S.state.value.turns.at(-1)!.turn).toBe(17);
    // 트레이닝 화면 오독(남은 턴 0): 근거가 하나뿐 → 넘어가지 않음
    onEvent(hudEvent('h2', '주니어급 데뷔 이전', [140, 141, 121, 83, 143], 0));
    expect(S.activeId.value).toBe(first);
    // 새 육성 HUD 한 번: 아직(적지도 않음)
    onEvent(hudEvent('h3', '주니어급 데뷔 이전', [90, 80, 85, 70, 80], 11));
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.turns.at(-1)!.turn).toBe(17);
    // 두 번째: 새 세션
    onEvent(hudEvent('h4', '주니어급 데뷔 이전', [90, 80, 85, 70, 80], 10));
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    expect(S.rolledFrom.value).toBe(first);
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(S.rolledFrom.value).toBeNull();
    expect(S.state.value.turns.at(-1)!.turn).toBe(17);
    // 되돌린 뒤에는 같은 근거로 다시 넘어가지 않는다
    for (const [i, left] of [9, 8, 7].entries())
      onEvent(hudEvent(`h${5 + i}`, '주니어급 데뷔 이전', [90, 80, 85, 70, 80], left));
    expect(S.activeId.value).toBe(first);
    S.stopLive();
  });

  it('첫 턴에 머물러 다음 HUD가 오지 않아도, 육성 화면이 이어지면 새 세션(실기기 APK 118)', async () => {
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const o = pipelineOpts.at(-1)!;
    const onEvent = o.onEvent as (e: unknown) => void;
    const onFrame = (kind: string) =>
      (o.onFrame as (i: unknown, s: unknown) => void)(
        { id: 1, kind, width: 1, height: 1, area: { x: 0, y: 0, width: 1, height: 1 } },
        { processed: 1, lastMs: 1 },
      );
    onEvent(hudEvent('h1', '주니어급 데뷔 이전', [152, 154, 135, 109, 139], 6));
    let now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    onEvent(hudEvent('h2', '주니어급 데뷔 이전', [116, 141, 142, 83, 113], 11));
    now += 1000;
    onFrame('training-hud');
    now += 5000;
    onFrame('other'); // 다른 화면이면 아직
    expect(S.activeId.value).toBe(first);
    onFrame('training-hud');
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(S.state.value.turns.at(-1)?.turn).toBe(1));
    expect(S.rolledFrom.value).toBe(first);
    clock.mockRestore();
    S.stopLive();
  });
});

it('바꾼 앞 소스의 늦은 프레임은 지금 연결의 프레임 수와 진단을 바꾸지 않는다(D446)', async () => {
  const connect = async () => {
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const o = pipelineOpts.at(-1)!;
    return (kind: string, processed: number) =>
      (o.onFrame as (i: unknown, s: unknown) => void)(
        { id: 1, kind, width: 1, height: 1, area: { x: 0, y: 0, width: 1, height: 1 } },
        { processed, lastMs: 1 },
      );
  };
  const shell = (await import('@uma/feature-shell/selectors')).appSettings as unknown as {
    value: object;
  };
  const was = shell.value;
  shell.value = { ...was, showPreview: true };
  await S.startSession({});
  const old = await connect();
  old('training-hud', 40);
  const now = await connect();
  expect(S.frames.value).toBe(0);
  old('other', 41);
  expect([S.frames.value, S.liveDiag.value]).toEqual([0, null]);
  now('training-hud', 1);
  expect(S.frames.value).toBe(1);
  expect(S.liveDiag.value).toContain('training-hud');
  shell.value = was;
  S.stopLive();
});

describe('연결이 끝나거나 겹칠 때(실기기 APK 118 D87)', () => {
  const source = (over: object = {}) =>
    ({
      kind: 'android',
      label: '폰',
      frames: async function* () {},
      stop: vi.fn(),
      onEnded: () => () => {},
      ...over,
    }) as never;

  it('시작을 준비하는 사이에 공유가 끝나도 상태를 풀고 알린다', async () => {
    await S.startLive(source({ onEnded: (cb: (r: string) => void) => (cb('stopped'), () => {}) }));
    expect(S.live.value).toBeNull();
    expect(S.ended.value).toBe('ended');
  });

  it('직접 끊거나 다른 연결로 바꾸면 공유가 끝났다고 알리지 않는다', async () => {
    const { androidFrameSource } = await import('@uma/capture');
    const connect = async () => {
      const stop = vi.fn();
      const port = { nextFrame: () => new Promise<null>(() => {}), stop };
      await S.startLive(androidFrameSource(port));
      return stop;
    };
    const first = await connect();
    S.stopLive();
    expect(S.live.value).toBeNull();
    expect(S.ended.value).toBeNull();
    expect(first).toHaveBeenCalledTimes(1);
    const second = await connect();
    const third = await connect();
    expect(second).toHaveBeenCalledTimes(1);
    expect(third).not.toHaveBeenCalled();
    expect(S.live.value).not.toBeNull();
    expect(S.ended.value).toBeNull();
    await S.closeSession();
    expect(third).toHaveBeenCalledTimes(1);
    expect(S.ended.value).toBeNull();
  });

  it('끝났다는 알림 없이 프레임만 끊겨 인식이 끝나도 상태를 푼다', async () => {
    runs.next = Promise.resolve();
    await S.startLive(source());
    runs.next = null;
    await vi.waitFor(() => expect(S.live.value).toBeNull());
    expect(S.ended.value).toBe('ended');
  });

  it('연결하는 중에 또 누르면 두 번째는 하지 않는다(공유를 꺼 버리지 않게)', async () => {
    const { connectWith, connecting } = await import('./connect.ts');
    const stop = vi.fn();
    const start = vi.fn(async () => source({ stop }));
    await Promise.all([connectWith(start), connectWith(start)]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    expect(S.live.value).not.toBeNull();
    expect(connecting.value).toBe(false);
    await connectWith(start); // 이미 연결됨
    expect(start).toHaveBeenCalledTimes(1);
    S.stopLive();
  });

  it('타일·바로 가기의 연결(T19b): 화면 공유로 시작하고, 거절하거나 실패해도 던지지 않는다', async () => {
    const { connectGame, connecting } = await import('./connect.ts');
    const platform = getPlatform() as { capture?: unknown };
    const before = platform.capture;
    const start = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue(source());
    platform.capture = { start };
    try {
      await connectGame();
      await connectGame();
      expect(S.live.value).toBeNull();
      expect(connecting.value).toBe(false);
      await connectGame();
      expect(S.live.value).not.toBeNull();
      await connectGame(); // 이미 연결됨
      expect(start).toHaveBeenCalledTimes(3);
    } finally {
      S.stopLive();
      platform.capture = before;
    }
  });

  it('프레임이 한동안 오지 않으면 알리고, 다시 오면 푼다. 멈춘 동안은 세지 않는다', async () => {
    const W = await import('./frame-watch.ts');
    vi.useFakeTimers();
    await S.startLive(source());
    // 다른 화면을 읽는 쪽에 양보하느라 몇 초씩 쉬는 것은 끊긴 것이 아니다(파이프라인 양보 최대 5초)
    for (let i = 0; i < 12; i++) {
      vi.advanceTimersByTime(8000);
      W.watchFrame('other', null);
      expect(W.stalled.value).toBe(false);
    }
    vi.advanceTimersByTime(W.STALL_MS + 5000);
    expect(W.stalled.value).toBe(true);
    W.watchFrame('training-hud', null);
    expect(W.stalled.value).toBe(false);
    S.pauseLive(true);
    vi.advanceTimersByTime(W.STALL_MS * 2);
    expect(W.stalled.value).toBe(false);
    S.stopLive();
    vi.useRealTimers();
  });
});

describe('부모로 이은 개체는 쓰는 것으로 알린다(TRN-09, T19b)', () => {
  it('아직 저장하지 않은 지금 기록과 저장된 다른 기록을 모두 본다. 푼 것은 뺀다', async () => {
    const { usedAsParent } = await import('./parent-use.ts');
    await S.startSession({});
    S.linkParent(0, 'ind-old');
    S.linkParent(1, 'ind-dropped');
    S.linkParent(1, null);
    // 다른 기록으로 넘어가도 저장된 기록에 남아 있다
    await S.startSession({});
    S.linkParent(0, 'ind-now');
    const used = await Promise.all(
      ['ind-now', 'ind-old', 'ind-dropped', 'ind-other'].map(usedAsParent),
    );
    expect(used).toEqual([true, true, false, false]);
  });

  it('지금 기록에서 푼 연결은 저장하기 전이라도 쓰는 것이 아니다(D444)', async () => {
    const { usedAsParent } = await import('./parent-use.ts');
    await S.startSession({});
    S.linkParent(0, 'ind-freed');
    await S.persistNow();
    S.linkParent(0, null);
    expect(await usedAsParent('ind-freed')).toBe(false);
  });
});

describe('화면을 읽지 못하는 까닭(T19b)', () => {
  const source = (kind = 'window') =>
    ({ kind, stop() {}, onEnded: undefined }) as unknown as CaptureNs.FrameSource;
  afterEach(() => {
    S.stopLive();
    S.ended.value = null;
    vi.useRealTimers();
  });

  it('육성 화면을 못 본 채 몇 초 이어질 때만 알리고, 한 번 본 뒤의 장면에서는 알리지 않는다', async () => {
    const W = await import('./frame-watch.ts');
    const O = await import('./overlay-state.ts');
    await S.startSession({});
    vi.useFakeTimers();
    await S.startLive(source());
    W.watchFrame('other', null);
    vi.advanceTimersByTime(3000);
    W.watchFrame('owned-cards', null);
    expect(O.troubleNow.value).toBeNull();
    // 화면이 멈춰 프레임이 오지 않아도 센다
    vi.advanceTimersByTime(8000);
    expect(O.troubleNow.value).toBe('away');
    // 결과 인자를 읽는 화면은 육성과 상관있다
    W.watchFrame('factor-detail', null);
    expect(O.troubleNow.value).toBeNull();
    W.watchFrame('training-hud', null);
    W.watchFrame('other', null);
    vi.advanceTimersByTime(20_000);
    expect(O.troubleNow.value).toBeNull();
    S.pauseLive(true);
    S.pauseLive(false);
    W.watchFrame('other', null);
    vi.advanceTimersByTime(20_000);
    expect(O.troubleNow.value).toBeNull();
    vi.advanceTimersByTime(W.STALL_MS);
    expect(O.troubleNow.value).toBe('stalled');
  });

  it('공유가 끝나면 알리고, 읽은 값은 그대로다. 직접 끊은 것과 가져오기가 읽는 동안은 알리지 않는다', async () => {
    const O = await import('./overlay-state.ts');
    const live = await import('@uma/feature-import/selectors');
    await S.startSession({});
    S.setTurn(30, [1, 2, 3, 4, 5]);
    let end: (r: 'ended') => void = () => {};
    const src = { ...source(), onEnded: (cb: typeof end) => void (end = cb) };
    await S.startLive(src as unknown as CaptureNs.FrameSource);
    end('ended');
    expect(O.troubleNow.value).toBe('ended');
    expect(S.state.value.turns).toHaveLength(1);
    (live.liveFound as unknown as { value: unknown }).value = { running: true, count: 0 };
    expect(O.troubleNow.value).toBeNull();
    (live.liveFound as unknown as { value: unknown }).value = { running: false, count: 0 };
    await S.startLive(source());
    S.stopLive();
    expect(O.troubleNow.value).toBeNull();
  });
});

describe('육성 끝내기 뒤 다음 육성 기다리기(D87)', () => {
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
  const begin = async () => {
    await S.startSession({ trainee: '100101' });
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const onEvent = pipelineOpts.at(-1)!.onEvent as (e: unknown) => void;
    onEvent(hud('h1', 6, [152, 154, 135, 109, 139]));
    S.endSession();
    return { onEvent, first: S.activeId.value!, size: S.activeLog.value.length };
  };

  it('공유는 남고, 끝낸 육성의 남은 화면은 적지도 새 세션을 만들지도 않는다', async () => {
    const { onEvent, first, size } = await begin();
    expect(S.live.value).not.toBeNull();
    onEvent(hud('h2', 6, [152, 154, 135, 109, 139]));
    onEvent(hud('h3', 5, [160, 154, 140, 109, 139]));
    onEvent({
      type: 'training-event',
      at: 0,
      key: 'e1',
      title: '남은 이벤트',
      titleRaw: [],
      choices: [],
      votes: { title: 2, total: 2 },
    });
    onEvent({
      type: 'training-hint',
      at: 0,
      key: 'n1',
      text: '외장 탱크의 힌트 Lv이 올랐다',
      raw: [],
      votes: { text: 2, total: 2 },
    });
    expect(S.activeId.value).toBe(first);
    expect(S.activeLog.value).toHaveLength(size);
    S.stopLive();
  });

  it('[이어서 하기]: 끝낸 동안 읽은 것을 적고 이어 간다(D340)', async () => {
    const { onEvent, first } = await begin();
    onEvent(hud('h2', 6, [152, 154, 135, 109, 139]));
    S.reopenSession();
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.ended).toBe(false);
    expect(S.state.value.turns.at(-1)?.stats).toEqual([152, 154, 135, 109, 139]);
    onEvent(hud('h3', 5, [160, 154, 140, 109, 139]));
    expect(S.state.value.turns.at(-1)?.stats).toEqual([160, 154, 140, 109, 139]);
    // 저장하고 다시 열어도 이어진 채다. 두 번째 끝내기도 듣는다
    await S.closeSession();
    await S.openSession(first);
    expect(S.state.value.ended).toBe(false);
    S.endSession();
    expect(S.state.value.ended).toBe(true);
  });

  it('[이어서 하기]: 읽은 시각을 지키고, 같은 이벤트의 보충과 눌러 본 훈련도 되살린다', async () => {
    const { onEvent } = await begin();
    const event = (energy?: number) => ({
      type: 'training-event',
      at: 0,
      key: 'e1',
      title: '남은 이벤트',
      titleRaw: [],
      choices: [],
      votes: { title: 2, total: 2 },
      ...(energy ? { energy } : {}),
    });
    S.reopenSession();
    onEvent(event());
    S.endSession();
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_000);
    onEvent(event(42));
    onEvent({
      type: 'training-hint',
      at: 0,
      key: 'n1',
      text: '외장 탱크의 힌트 Lv이 올랐다',
      raw: [],
      votes: { text: 2, total: 2 },
    });
    onEvent({
      type: 'training-menu',
      selected: 'speed',
      gains: [9, 0, 3, 0, 0],
      skillPt: 2,
      failRate: 0,
    });
    now.mockRestore();
    S.reopenSession();
    const find = (kind: string) => S.activeLog.value.filter((e) => e.kind === kind);
    expect(find('event')).toMatchObject([{ energy: 42 }]);
    expect(find('hint')).toMatchObject([{ at: 5_000 }]);
    const turn = S.state.value.turns.at(-1)!.turn;
    expect(S.state.value.menus[turn]).toMatchObject([{ selected: 'speed', skillPt: 2 }]);
    S.stopLive();
  });

  it('얼굴의 서명은 육성 기록에 적지 않는다(T29)', async () => {
    const { onEvent } = await begin();
    const partner = { type: 'speed', bond: 40, band: 'blue', hint: false, face: '1:SECRET' };
    onEvent({
      type: 'training-menu',
      selected: 'speed',
      gains: [9, 0, 3, 0, 0],
      skillPt: 2,
      failRate: 0,
      partners: [partner],
    });
    S.recordMenu(
      { selected: 'power', gains: [0, 5, 9, 0, 0], skillPt: 2, partners: [partner] } as never,
      8,
    );
    expect(S.activeLog.value.some((e) => e.kind === 'menu')).toBe(true);
    expect(JSON.stringify(S.activeLog.value)).not.toContain('SECRET');
    S.stopLive();
  });

  it('[이어서 하기]: 끝낸 뒤 새 육성을 읽기 시작했으면 그 값은 적지 않는다', async () => {
    const { onEvent, first } = await begin();
    const before = S.state.value.turns;
    onEvent(hud('h2', 8, [116, 141, 142, 109, 139]));
    S.reopenSession();
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.turns).toEqual(before);
    S.stopLive();
  });

  it('새 육성의 HUD가 나오면 새 세션으로 넘어간다(덜 되돌아가도)', async () => {
    const { onEvent, first } = await begin();
    onEvent(hud('h2', 8, [116, 141, 142, 109, 139]));
    onEvent(hud('h3', 7, [118, 141, 142, 109, 139]));
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(S.state.value.turns.at(-1)?.turn).toBe(5));
    expect(S.state.value.ended).toBe(false);
    S.stopLive();
  });

  it('육성 시작 화면이 새로 나오면 새 세션. 끝내기 전부터 떠 있던 시작 화면은 아니다', async () => {
    await S.startSession({});
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const onEvent = pipelineOpts.at(-1)!.onEvent as (e: unknown) => void;
    const start = (key: string) =>
      onEvent({
        type: 'training-start',
        at: 0,
        key,
        trainee: [{ id: '100101', score: 1, count: 40 }],
        supports: [[], [], [], [], [], []],
        parents: [[], []],
      });
    start('s1');
    expect(S.activeLog.value.at(-1)!.kind).toBe('deck-seen');
    S.endSession();
    const first = S.activeId.value;
    start('s1');
    expect(S.activeId.value).toBe(first);
    start('s2');
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    S.stopLive();
  });

  it('[새 육성 시작]을 누르면 그사이 읽은 턴부터 적는다', async () => {
    const { onEvent, first } = await begin();
    onEvent(hud('h2', 11, [116, 141, 142, 83, 113]));
    await S.startNextRun();
    expect(S.activeId.value).not.toBe(first);
    expect(S.state.value.turns.at(-1)!.turn).toBe(1);
    S.stopLive();
  });
});

describe('새 육성으로 넘어갈 때 값이 섞이지 않는다(D126)', () => {
  const PRE = '주니어급 데뷔 이전';
  type Row = [
    key: string,
    left: number,
    stats: number[],
    pt: number,
    unread?: boolean,
    date?: string,
  ];
  const FRESH = [135, 141, 164, 83, 113];
  const ev = ([key, turnsLeft, stats, skillPt, unread, dateText = PRE]: Row) => ({
    type: 'training-hud',
    at: 0,
    key,
    dateText,
    turnsLeft,
    stats,
    skillPt,
    moodText: null,
    energy: 80,
    agree: { stats: unread ? [0, 0, 0, 0, 0] : [2, 2, 2, 2, 2], skillPt: unread ? 0 : 2 },
  });
  const begin = async () => {
    await S.startSession({});
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const o = pipelineOpts.at(-1)! as {
      onEvent(e: unknown): void;
      onFrame(i: unknown, s: unknown): void;
    };
    return {
      first: S.activeId.value!,
      read: (...rows: Row[]) => rows.forEach((r) => o.onEvent(ev(r))),
      /** 같은 화면이 ms 동안 이어짐 */
      stay: (ms: number) => {
        const now = Date.now();
        const t = vi.spyOn(Date, 'now').mockReturnValue(now + ms);
        o.onFrame({ kind: 'training-hud', area: {} }, { processed: 1 });
        t.mockRestore();
      },
    };
  };
  const rows = () => S.state.value.turns.map((t) => [t.turn, ...t.stats, t.skillPt]);
  const moved = (from: string) =>
    vi.waitFor(() => {
      expect(S.activeId.value).not.toBe(from);
      expect(S.rolledFrom.value).toBe(from);
      expect(S.state.value.turns.length).toBeGreaterThan(0);
    });

  const cases: [string, Row[], Row][] = [
    [
      '10 → 2 → 10',
      [
        ['h0', 10, FRESH, 190],
        ['h1', 2, [241, 141, 195, 83, 113], 274],
      ],
      ['h2', 10, [241, 141, 195, 83, 113], 274, true],
    ],
    [
      '6 → 5 → 10',
      [
        ['h0', 6, [189, 141, 188, 83, 113], 230],
        ['h1', 5, [208, 141, 191, 83, 113], 239],
      ],
      ['h2', 10, [208, 141, 191, 83, 113], 239, true],
    ],
    [
      '7월 전반 → 10',
      [['h0', 12, [291, 160, 216, 93, 123], 385, false, '주니어급 7월 전반']],
      ['h2', 10, [291, 160, 216, 93, 123], 385, true],
    ],
    [
      '시니어 → 10',
      [['h0', 3, [900, 700, 800, 500, 600], 1500, false, '시니어급 5월 후반']],
      ['h2', 10, [900, 700, 800, 500, 600], 1500, true],
    ],
  ];
  it.each(cases)('%s: 이전 기록은 그대로, 새 기록은 새 값부터', async (_, before, stray) => {
    const { first, read, stay } = await begin();
    read(...before);
    const kept = rows();
    const size = S.activeLog.value.length;
    read(stray);
    // 확인하지 못한 채 오래 머물러도 넘어가지 않는다
    stay(10_000);
    expect(S.activeId.value).toBe(first);
    expect(S.activeLog.value).toHaveLength(size);
    read(['h2', 10, FRESH, 190]);
    expect(rows()).toEqual(kept);
    stay(3000);
    await moved(first);
    expect(rows()).toEqual([[2, ...FRESH, 190]]);
    await S.openSession(first);
    expect(rows()).toEqual(kept);
    S.stopLive();
  });

  it('첫 턴에 오래 머물지 않고 다음 턴으로 가도 첫 턴이 남는다', async () => {
    const { first, read } = await begin();
    read(
      ...cases[0]![1],
      cases[0]![2],
      ['h2', 10, FRESH, 190],
      ['h3', 9, [155, 141, 169, 83, 113], 201],
    );
    await moved(first);
    await vi.waitFor(() =>
      expect(rows()).toEqual([
        [2, ...FRESH, 190],
        [3, 155, 141, 169, 83, 113, 201],
      ]),
    );
    S.stopLive();
  });

  it('확인이 끝내 오지 않아도 다음 턴부터 그대로 이어 적는다', async () => {
    const { first, read } = await begin();
    read(['h0', 6, [189, 141, 188, 83, 113], 230], ['h1', 5, [208, 141, 191, 83, 113], 239]);
    read(['h2', 10, [208, 141, 191, 83, 113], 239, true], ['h3', 4, [215, 141, 193, 83, 113], 250]);
    expect(S.activeId.value).toBe(first);
    expect(rows().map((r) => r[0])).toEqual([6, 7, 8]);
    S.stopLive();
  });

  it('[되돌리기] 뒤에는 확인을 기다리는 HUD가 와도 다시 넘어가지 않는다', async () => {
    const { first, read, stay } = await begin();
    read(...cases[1]![1], ['h2', 10, FRESH, 190]);
    stay(3000);
    await moved(first);
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    read(['h3', 9, FRESH, 190, true], ['h3', 9, [155, 141, 169, 83, 113], 201]);
    stay(10_000);
    read(['h4', 8, [160, 141, 175, 83, 113], 210]);
    expect(S.activeId.value).toBe(first);
    // 앞 육성의 마지막 줄(남은 5턴)은 남는다
    expect(rows().find((r) => r[0] === 7)).toEqual([7, 208, 141, 191, 83, 113, 239]);
    S.stopLive();
  });

  it('끝낸 육성 뒤, 연달아 두 번 새 육성도 섞이지 않는다', async () => {
    const { first, read, stay } = await begin();
    read(...cases[1]![1]);
    S.endSession();
    const kept = rows();
    read(['h2', 10, [208, 141, 191, 83, 113], 239, true]);
    stay(10_000);
    expect(S.activeId.value).toBe(first);
    read(['h2', 10, FRESH, 190]);
    stay(3000);
    await moved(first);
    const second = S.activeId.value!;
    read(['h3', 5, [208, 141, 191, 83, 113], 239]);
    const mid = rows();
    read(['h4', 11, [208, 141, 191, 83, 113], 239, true], ['h4', 11, [120, 110, 120, 80, 90], 120]);
    stay(3000);
    await moved(second);
    expect(rows()).toEqual([[1, 120, 110, 120, 80, 90, 120]]);
    await S.openSession(second);
    expect(rows()).toEqual(mid);
    await S.openSession(first);
    expect(rows()).toEqual(kept);
    S.stopLive();
  });

  it('[새 육성 시작] 뒤 첫 HUD에 앞 육성의 값이 있으면 그 칸은 비운다', async () => {
    const { read } = await begin();
    read(...cases[1]![1]);
    S.endSession();
    await S.startNextRun();
    read(['h2', 10, [208, 141, 191, 83, 113], 239, true]);
    expect(rows()).toEqual([[2, null, null, null, null, null, null]]);
    read(['h2', 10, FRESH, 190]);
    expect(rows()).toEqual([[2, ...FRESH, 190]]);
    S.stopLive();
  });
});

describe('육성 시작 화면의 덱은 새 기록에 적는다(D132)', () => {
  const FRESH = [135, 141, 164, 83, 113];
  const deckOf = (trainee: string) => ({
    type: 'training-start',
    at: 0,
    key: 's1',
    trainee: [{ id: trainee, score: 0.85, count: 40 }],
    supports: ['30179', null, null, '30032', '30215', '30257'].map((id) =>
      id ? [{ id, score: 1, count: 40 }] : [],
    ),
    parents: ['110501', '100501'].map((id) => [{ id, score: 1, count: 40 }]),
  });
  const seen = {
    trainee: '107702',
    supports: ['30179', null, null, '30032', '30215', '30257'],
    parents: ['110501', '100501'],
  };
  const hud = (
    key: string,
    dateText: string,
    turnsLeft: number,
    stats: number[],
    skillPt: number,
  ) => ({
    type: 'training-hud',
    at: 0,
    key,
    dateText,
    turnsLeft,
    stats,
    skillPt,
    moodText: null,
    energy: 80,
    agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 },
  });
  const connect = async () => {
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    return pipelineOpts.at(-1)!.onEvent as (e: unknown) => void;
  };
  const OLD = [300, 280, 260, 150, 200];
  const sept = (key: string) => hud(key, '주니어급 9월 후반', 6, OLD, 420);
  /** 주니어 9월 후반까지 한, 끝내지 않은 기록 */
  const begin = async () => {
    await S.startSession({ trainee: '100101' });
    const onEvent = await connect();
    onEvent(sept('h1'));
    return { onEvent, first: S.activeId.value! };
  };
  const roll = async (onEvent: (e: unknown) => void, first: string) => {
    onEvent(hud('h2', '주니어급 데뷔 이전', 11, FRESH, 180));
    onEvent(hud('h3', '주니어급 데뷔 이전', 10, [140, 141, 170, 83, 113], 188));
    await vi.waitFor(() => {
      expect(S.activeId.value).not.toBe(first);
      expect(S.state.value.turns).toHaveLength(2);
    });
  };

  it('이전 기록은 그대로 두고, 새 기록으로 넘어갈 때 덱 9칸을 채운다. [되돌리기]해도 이전 기록은 그대로', async () => {
    const { onEvent, first } = await begin();
    const size = S.activeLog.value.length;
    for (let i = 0; i < 3; i++) onEvent(deckOf('107702'));
    expect(S.activeLog.value).toHaveLength(size);
    expect(S.state.value.deck.trainee).toBe('100101');
    await roll(onEvent, first);
    expect(S.state.value.deck).toMatchObject(seen);
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.deck).toMatchObject({
      trainee: '100101',
      supports: [null, null, null, null, null, null],
    });
    // 한 번 쓴 덱은 다음 기록에 남지 않는다
    await S.startSession({});
    expect(S.state.value.deck.trainee).toBeNull();
    S.stopLive();
  });

  const event = (key: string, title: string) => ({
    type: 'training-event',
    at: 0,
    key,
    title,
    titleRaw: [],
    choices: title.startsWith('앞')
      ? ['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?']
      : ['오늘은 여기까지 하자', '물 주는 거 도와줄까?'],
    votes: { title: 2, total: 2 },
  });
  const titles = () => S.activeLog.value.flatMap((e) => (e.kind === 'event' ? [e.title] : []));

  it('시작 화면과 첫 메인 사이에 읽은 이벤트·힌트와 고친 것은 새 기록으로 옮긴다. [되돌리기]하면 제자리로', async () => {
    const { onEvent, first } = await begin();
    onEvent(event('e1', '앞 육성의 이벤트'));
    onEvent(deckOf('107702'));
    onEvent(event('e2', '새 육성의 첫 이벤트'));
    // 읽는 동안에는 지금 이벤트로 보인다
    expect(S.state.value.current?.title).toBe('새 육성의 첫 이벤트');
    onEvent({ type: 'training-hint', at: 0, key: 'n1', text: '힌트', raw: [], votes: {} });
    S.assignEvent(S.state.value.current!.key, null);
    // 시작 화면을 다시 읽어도(같은 key) 옮길 자리는 그대로다
    onEvent(deckOf('107702'));
    const before = S.activeLog.value;
    await roll(onEvent, first);
    expect(titles()).toEqual(['새 육성의 첫 이벤트']);
    expect(S.activeLog.value.map((e) => e.kind)).toEqual([
      'deck-seen',
      'event',
      'hint',
      'assign-event',
      'hud',
      'hud',
    ]);
    const second = S.activeId.value!;
    await S.openSession(first);
    expect(titles()).toEqual(['앞 육성의 이벤트']);
    await S.openSession(second);
    S.rolledFrom.value = first;
    await S.undoRollover();
    expect(S.activeLog.value).toEqual(before);
    S.stopLive();
  });

  it('하던 육성이 이어지면 그 사이의 이벤트는 그 기록에 남고, 나중에 옮기지 않는다', async () => {
    const { onEvent, first } = await begin();
    onEvent(deckOf('107702'));
    onEvent(event('e2', '하던 육성의 이벤트'));
    onEvent(hud('h9', '주니어급 10월 전반', 5, [320, 285, 270, 150, 200], 440));
    await roll(onEvent, first);
    expect(titles()).toEqual([]);
    await S.openSession(first);
    expect(titles()).toEqual(['하던 육성의 이벤트']);
    S.stopLive();
  });

  it('시작을 취소하고 하던 육성으로 돌아오면 버린다', async () => {
    const { onEvent, first } = await begin();
    onEvent(deckOf('107702'));
    onEvent(hud('h2', '주니어급 10월 전반', 5, [320, 285, 270, 150, 200], 440));
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.deck.trainee).toBe('100101');
    await roll(onEvent, first);
    expect(S.state.value.deck.trainee).toBeNull();
    S.stopLive();
  });

  it('다시 연결한 뒤에도 남고, 설정에도 적어 앱을 다시 켜도 남는다', async () => {
    const { onEvent, first } = await begin();
    onEvent(deckOf('107702'));
    await vi.waitFor(() =>
      expect(S.settings.value.value.nextDeck?.deck).toMatchObject({ trainee: '107702' }),
    );
    S.stopLive();
    await roll(await connect(), first);
    expect(S.state.value.deck).toMatchObject(seen);
    await vi.waitFor(() => expect(S.settings.value.value.nextDeck).toBeNull());
    S.stopLive();
  });

  it('앱을 다시 켜면 저장해 둔 덱을 쓴다. 하루가 지난 것은 쓰지 않는다', async () => {
    for (const [ago, trainee] of [
      [60_000, '107702'],
      [25 * 3600_000, null],
    ] as const) {
      await S.startSession({});
      const nextDeck = { key: 'c0:deck:s1', at: Date.now() - ago, deck: { trainee: '107702' } };
      await S.settings.update((s) => ({ ...s, nextDeck }));
      await S.initTraining();
      await S.startSession({});
      expect(S.state.value.deck.trainee).toBe(trainee);
    }
  });

  it('[육성 끝내기] 뒤 [새 육성 시작]에도 채운다. 사용자가 고른 칸은 덮지 않는다', async () => {
    const { onEvent } = await begin();
    onEvent(deckOf('107702'));
    S.endSession();
    await S.startNextRun();
    expect(S.state.value.deck).toMatchObject(seen);
    S.stopLive();

    const again = await begin();
    again.onEvent(deckOf('107702'));
    await S.startSession({ trainee: '100201' });
    expect(S.state.value.deck).toMatchObject({ ...seen, trainee: '100201' });
    S.stopLive();
  });

  it('아직 턴이 없는 기록이면 바로 채운다', async () => {
    await S.startSession({});
    const onEvent = await connect();
    onEvent(deckOf('107702'));
    expect(S.state.value.deck).toMatchObject(seen);
    S.stopLive();
  });
});

describe('시작 화면을 본 뒤에는 한 턴만 되돌아가도 새 육성(D148)', () => {
  type Row = [key: string, left: number | null, stats: number[], pt: number, unread?: number[]];
  const ONE = [116, 141, 142, 83, 113];
  const TWO = [136, 141, 150, 83, 113];
  /** 다른 육성마의 첫 턴 */
  const OTHER = [98, 121, 160, 95, 104];
  const ev = ([key, turnsLeft, stats, skillPt, unread = []]: Row) => ({
    type: 'training-hud',
    at: 0,
    key,
    dateText: '주니어급 데뷔 이전',
    turnsLeft,
    stats,
    skillPt,
    moodText: null,
    energy: 80,
    agree: { stats: stats.map((_, i) => (unread.includes(i) ? 0 : 2)), skillPt: 2 },
  });
  const begin = async (...rows: Row[]) => {
    const menu = await import('./advice/menu-reads.ts');
    menu.clearTrainingMenu();
    await S.startSession({ trainee: '100101' });
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const o = pipelineOpts.at(-1)! as {
      onEvent(e: unknown): void;
      onFrame(i: unknown, s: unknown): void;
    };
    const read = (...list: Row[]) => list.forEach((r) => o.onEvent(ev(r)));
    read(...rows);
    let clock = Date.now();
    const t = {
      first: S.activeId.value!,
      read,
      menuReads: () => menu.menuReads.value.map((x) => [x.selected, x.turn]),
      /** 훈련 하나를 읽음. 프레임은 끝나지 않았다 */
      menu: (selected: string, gains: (number | null)[] = [10, 0, 5, 0, 0], pt = 3) =>
        o.onEvent({
          type: 'training-menu',
          at: 0,
          selected,
          gains,
          skillPt: pt,
          failRate: 0,
        }),
      start: (key = 's1') =>
        o.onEvent({
          type: 'training-start',
          at: 0,
          key,
          trainee: [{ id: '107702', score: 0.85, count: 40 }],
          supports: [[], [], [], [], [], []],
          parents: [[], []],
        }),
      event: (key: string, title: string) =>
        o.onEvent({
          type: 'training-event',
          at: 0,
          key,
          title,
          titleRaw: [],
          choices: [],
          votes: { title: 2, total: 2 },
        }),
      /** 패널이 떠 있는 채 훈련 메뉴를 나옴(D147) */
      left: (seen: { date: boolean; turns: boolean }) => exits.at(-1)!.onLeft(seen),
      /** 패널이 턴·스탯 자리를 덮은 프레임 */
      cover: () =>
        o.onFrame(
          {
            kind: 'training-hud',
            area: { x: 0, y: 0, width: 720, height: 1148 },
            occlusions: [{ x: 0, y: 0, width: 720, height: 1148 }],
            layout: { regions: { date: [0, 0, 0.3, 0.05] } },
          },
          { processed: 1 },
        ),
      /** 육성 메인이 ms 동안 이어짐 */
      stay: (ms: number, kind = 'training-hud') => {
        for (const step of [0, ms]) {
          clock += step;
          const t = vi.spyOn(Date, 'now').mockReturnValue(clock);
          o.onFrame({ kind, area: { x: 0, y: 0, width: 720, height: 1148 } }, { processed: 1 });
          t.mockRestore();
        }
      },
    };
    return {
      ...t,
      /** 훈련을 눌러 읽힌 프레임 하나 */
      press: (...a: Parameters<typeof t.menu>) => {
        t.menu(...a);
        t.stay(0);
      },
    };
  };
  const rows = () => S.state.value.turns.map((t) => [t.turn, ...t.stats, t.skillPt]);
  const moved = (from: string) =>
    vi.waitFor(() => {
      expect(S.activeId.value).not.toBe(from);
      expect(S.state.value.turns.length).toBeGreaterThan(0);
    });

  it.each([
    [
      '2턴에서 1턴',
      [
        ['h0', 11, ONE, 120],
        ['h1', 10, TWO, 126],
      ] as Row[],
    ],
    ['1턴에서 다른 육성마의 1턴', [['h0', 11, ONE, 120]] as Row[]],
  ])('%s: 새 기록으로 넘어가고 이벤트와 턴이 섞이지 않는다', async (_, before) => {
    const t = await begin(...before);
    const kept = rows();
    t.start();
    t.event('e1', '새 육성의 이벤트');
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    await moved(t.first);
    expect(rows()).toEqual([[1, ...OTHER, 120]]);
    expect(S.state.value.deck.trainee).toBe('107702');
    expect(S.activeLog.value.some((e) => e.kind === 'event')).toBe(true);
    await S.openSession(t.first);
    expect(rows()).toEqual(kept);
    expect(S.activeLog.value.some((e) => e.kind === 'event')).toBe(false);
    S.stopLive();
  });

  it('값을 아직 확인하지 못했거나 턴을 못 읽었으면 적지 않고 기다린다', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    const kept = rows();
    t.start();
    t.read(['h5', null, OTHER, 120]);
    t.read(['h5', 11, TWO, 120, [0, 1, 2]]);
    t.stay(10_000);
    expect(S.activeId.value).toBe(t.first);
    expect(rows()).toEqual(kept);
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    await moved(t.first);
    expect(rows()).toEqual([[1, ...OTHER, 120]]);
    S.stopLive();
  });

  it('시작 화면을 보지 않았으면 전처럼 한 턴으로는 넘어가지 않는다', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    expect(S.activeId.value).toBe(t.first);
    S.stopLive();
  });

  it('취소하고 돌아오면 새 기록을 열지 않고 덱을 버린다. 값이 그대로라 HUD가 오지 않아도', async () => {
    // 스킬을 사서 Pt만 바뀜 / 다음 턴으로 감
    for (const back of [
      ['h1', 10, TWO, 40],
      ['h2', 9, [150, 141, 155, 83, 113], 133],
    ] as Row[]) {
      const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
      t.start();
      t.read(back);
      t.stay(5000);
      expect(S.activeId.value).toBe(t.first);
      await S.startSession({});
      expect(S.state.value.deck.trainee).toBeNull();
      S.stopLive();
    }
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.start();
    // 메인이 스쳐 갔을 뿐이면 아직 모른다
    t.stay(1000);
    t.stay(0, 'other');
    expect(S.settings.value.value.nextDeck).not.toBeNull();
    t.stay(3000);
    S.endSession();
    await S.startNextRun();
    expect(S.state.value.deck.trainee).toBeNull();
    S.stopLive();
  });

  it('덮인 칸에는 앞 육성의 값이 들어가지 않는다. 걷으면 채우고, 읽은 칸은 덮여도 지킨다(D152)', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, [135, 141, 164, 83, 113], 190]);
    t.start();
    // 스피드 칸은 버블이 덮어 앞 육성의 135가 온다(T18의 로그)
    t.read(['h5', 11, [135, 141, 164, 83, 113], 180, [0, 2]]);
    t.read(['h5', 11, [135, 141, 142, 83, 113], 180, [0]]);
    await moved(t.first);
    await vi.waitFor(() => expect(rows()).toEqual([[1, null, 141, 142, 83, 113, 180]]));
    // 덮인 채 다음 턴
    t.read(['h6', 10, [135, 141, 146, 94, 113], 188, [0]]);
    expect(rows().at(-1)).toEqual([2, null, 141, 146, 94, 113, 188]);
    // 걷으면 채운다
    t.read(['h6', 10, [118, 141, 146, 94, 113], 188]);
    expect(rows().at(-1)).toEqual([2, 118, 141, 146, 94, 113, 188]);
    // 이 기록에서 읽은 칸은 덮여도 그 값을 지킨다(D85)
    t.read(['h7', 9, [118, 141, 152, 107, 113], 197, [0]]);
    expect(rows().at(-1)).toEqual([3, 118, 141, 152, 107, 113, 197]);
    S.stopLive();
  });

  it('첫 턴들을 못 읽고 지나온 새 육성도, 값을 확인할 때까지 앞 기록에 적지 않는다(2-B2)', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    const kept = rows();
    const LOW = [98, 121, 130, 72, 104];
    t.start();
    // 앞 육성의 값이 확인을 기다리는 동안 나온다
    t.read(['h5', 8, TWO, 126, [0, 1, 2, 3, 4]]);
    expect(rows()).toEqual(kept);
    t.read(['h5', 8, LOW, 110]);
    t.stay(3000);
    await moved(t.first);
    expect(rows()).toEqual([[4, ...LOW, 110]]);
    expect(S.state.value.deck.trainee).toBe('107702');
    S.stopLive();
  });

  it('시작을 취소하고 이어 하는데 일부 칸이 덮였으면 읽은 칸이 줄지 않았으므로 그대로 적는다(2-B2)', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.start();
    t.read(['h2', 9, [136, 141, 150, 95, 118], 130, [0, 1, 2]]);
    expect(rows().at(-1)).toEqual([3, 136, 141, 150, 95, 118, 130]);
    S.stopLive();
  });

  it('[되돌리기]의 표시는 그 기록에만 남는다: 다른 기록을 열면 다시 새 육성을 알아본다(2-B3)', async () => {
    await S.startSession({ trainee: '100201' });
    const other = S.activeId.value!;
    S.append(
      {
        kind: 'hud',
        dateText: '주니어급 데뷔 이전',
        turnsLeft: 2,
        stats: [300, 300, 300, 300, 300],
        skillPt: 400,
        moodText: null,
        energy: 80,
      },
      'c0:hud:h0',
    );
    await S.persistNow();
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.start();
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    await moved(t.first);
    await S.undoRollover();
    await S.openSession(other);
    const kept = rows();
    t.read(['h6', 10, [110, 121, 165, 95, 104], 126]);
    expect(rows()).toEqual(kept);
    t.stay(5000);
    await moved(other);
    expect(rows()).toEqual([[2, 110, 121, 165, 95, 104, 126]]);
    S.stopLive();
  });

  it('새 육성인지 기다리며 들고 있던 훈련은 다른 기록을 열면 버린다(2-B3)', async () => {
    const other = await begin(['h0', 11, ONE, 120]);
    S.stopLive();
    const t = await begin(['h0', 11, ONE, 120], ['h1', 5, [208, 141, 191, 83, 113], 239]);
    t.read(['h5', 11, OTHER, 120]);
    t.press('speed');
    await S.openSession(other.first);
    t.read(['h6', 11, ONE, 125]);
    t.stay(500);
    expect(S.state.value.menus).toEqual({});
    S.stopLive();
  });

  it('[되돌리기] 뒤에는 이어지는 HUD로 다시 넘어가지 않는다', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.start();
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    await moved(t.first);
    await S.undoRollover();
    t.read(['h6', 10, [110, 121, 165, 95, 104], 126]);
    t.stay(5000);
    expect(S.activeId.value).toBe(t.first);
    S.stopLive();
  });

  it('새 육성인지 기다리는 동안 누른 훈련은 새 기록의 첫 턴에 남는다(D146)', async () => {
    // 턴·기록이 바뀔 때 지난 훈련을 비우는 쪽도 함께 돌린다
    await import('./advice/advice-state.ts');
    const t = await begin(['h0', 11, ONE, 120], ['h1', 5, [208, 141, 191, 83, 113], 239]);
    t.press('wit');
    t.read(['h5', 11, OTHER, 120]);
    expect(t.menuReads()).toEqual([]);
    t.press('speed');
    t.stay(3000);
    t.press('guts');
    await moved(t.first);
    await vi.waitFor(() =>
      expect(t.menuReads()).toEqual([
        ['speed', 1],
        ['guts', 1],
      ]),
    );
    t.stay(1000);
    expect(t.menuReads()).toHaveLength(2);
    // 기록에도 새 육성의 첫 턴으로 남는다(D169)
    expect(S.state.value.menus[1]!.map((r) => r.selected)).toEqual(['speed', 'guts']);
    S.stopLive();
  });

  it('눌러 본 훈련은 그 턴의 기록 하나에 모이고, 다시 열어도 추정 행동이 나온다(D169)', async () => {
    // 실기기 APK 125의 둘째 턴
    const t = await begin(['h0', 10, [165, 141, 164, 83, 127], 207]);
    t.press('speed');
    t.press('wit', [7, 0, 0, 0, 10], 9);
    const n = S.activeLog.value.length;
    // 다시 눌러 칸을 못 읽어도 읽은 값은 남고, 달라진 것이 없으면 적지 않는다
    t.press('wit', [null, 0, 0, 0, 10], 9);
    expect(S.activeLog.value).toHaveLength(n);
    expect(S.activeLog.value.filter((e) => e.kind === 'menu')).toHaveLength(1);
    t.read(['h1', 9, [172, 141, 164, 83, 137], 216]);
    const action = () => timeline(S.state.value).at(-1)!.action;
    expect(action()).toEqual({ kind: 'train', stat: 'wit' });
    S.stopLive();
    await S.closeSession();
    await S.openSession(t.first);
    expect(action()).toEqual({ kind: 'train', stat: 'wit' });
  });

  it('시작 화면을 본 뒤 앞 기록에 적은 훈련은 새 기록으로 옮기지 않는다(D169)', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 10, TWO, 126]);
    t.start();
    t.press('speed');
    t.read(['h5', 11, OTHER, 120]);
    t.stay(3000);
    await moved(t.first);
    expect(S.state.value.menus).toEqual({});
    S.stopLive();
  });

  it('턴이 넘어간 프레임에서 훈련과 턴 글자 중 어느 것이 먼저 와도 앞 턴의 기록은 그대로다(D240)', async () => {
    const T10: Row = ['h0', 10, [165, 141, 164, 83, 127], 207];
    const T9: Row = ['h1', 9, [175, 141, 169, 83, 127], 210];
    const speed = (turn: number) =>
      S.state.value.menus[turn]?.find((r) => r.selected === 'speed')?.gains;
    await import('./advice/advice-state.ts');
    for (const menuFirst of [true, false]) {
      const t = await begin(T10);
      t.stay(0);
      t.press('speed');
      t.stay(500);
      if (menuFirst) t.menu('speed', [25, 0, 9, 0, 0]);
      t.read(T9);
      if (!menuFirst) t.menu('speed', [25, 0, 9, 0, 0]);
      t.stay(500);
      expect(speed(2)).toEqual([10, 0, 5, 0, 0]);
      expect(speed(3)).toEqual([25, 0, 9, 0, 0]);
      expect(t.menuReads()).toEqual([['speed', 3]]);
      expect(timeline(S.state.value).find((x) => x.turn === 3)?.action).toEqual({
        kind: 'train',
        stat: 'speed',
      });
      S.stopLive();
    }
  });

  it('패널이 턴 글자를 덮은 채 메뉴를 나왔다 들어오면, 턴을 다시 읽을 때까지 적지 않는다(D240)', async () => {
    const t = await begin(['h0', 10, [165, 141, 164, 83, 127], 207]);
    t.stay(0);
    t.press('speed');
    t.stay(500);
    t.left({ date: false, turns: false });
    t.menu('speed', [25, 0, 9, 0, 0]);
    t.cover();
    expect(S.state.value.menus[2]![0]!.gains).toEqual([10, 0, 5, 0, 0]);
    // 패널을 걷으면 새 턴을 읽는다
    t.read(['h1', 9, [175, 141, 169, 83, 127], 210]);
    t.stay(500);
    expect(S.state.value.menus[2]![0]!.gains).toEqual([10, 0, 5, 0, 0]);
    expect(S.state.value.menus[3]![0]!.gains).toEqual([25, 0, 9, 0, 0]);
    S.stopLive();
  });

  it('새 육성이 아니면 지금 기록의 턴에 맞는 훈련만 남는다(D146)', async () => {
    const t = await begin(['h0', 11, ONE, 120], ['h1', 5, [208, 141, 191, 83, 113], 239]);
    // 남은 턴을 11로 잘못 읽은 동안 누름 → 다시 5로
    t.read(['h5', 11, [208, 141, 191, 83, 113], 239, [0, 1, 2]]);
    t.press('speed');
    t.read(['h6', 5, [208, 141, 191, 83, 113], 239]);
    expect(t.menuReads()).toEqual([]);
    t.press('power');
    expect(t.menuReads()).toEqual([['power', 7]]);
    S.stopLive();
  });
});

describe('스킬을 배운 뒤의 스킬 Pt(D483)', () => {
  it('다시 읽기 전에는 배우기 전의 값이라고 구별하고, 읽으면 푼다', async () => {
    const hud = (skillPt: number, at: number, agree = 2, key = 'c1:h1') =>
      S.append(
        {
          kind: 'hud',
          dateText: '클래식급 4월 전반',
          turnsLeft: 12,
          stats: [300, 200, 250, 150, 220],
          skillPt,
          moodText: null,
          energy: 80,
          agree: { stats: [2, 2, 2, 2, 2], skillPt: agree },
        },
        key,
        at,
      );
    const skill = (key: string, at: number) =>
      S.append(
        { kind: 'skill-seen', name: '외장 탱크', hintLv: null, cost: null, acquired: true },
        key,
        at,
      );
    await S.startSession({});
    hud(305, 1000);
    expect(S.ptSpent.value).toBe(false);
    // 스킬 화면에서 전에 배운 것을 본 것뿐이다
    skill('c1:k1:0', 2000);
    expect(S.ptSpent.value).toBe(false);
    skill('c1:learned1:0', 3000);
    expect(S.ptSpent.value).toBe(true);
    // 육성 화면으로 왔지만 Pt가 가려져 있다
    hud(305, 4000, 0);
    expect(S.ptSpent.value).toBe(true);
    hud(145, 5000);
    expect(S.ptSpent.value).toBe(false);
    // 크게 준 값을 한 번 읽어 아직 받아들이지 않았으면 앞의 값이 보인다. 옛 턴을 고쳐도 지금 값은 그대로다
    skill('c1:learned2:0', 5100);
    hud(1, 5200, 1, 'c2:h1');
    expect(S.state.value.turns.at(-1)?.skillPt).toBe(145);
    S.setTurn(20, [1, 2, 3, 4, 5], 50);
    expect(S.ptSpent.value).toBe(true);
    // 다른 기록의 값과 섞이지 않는다
    const id = S.activeId.value!;
    await S.startSession({});
    hud(900, 5300);
    expect(S.ptSpent.value).toBe(false);
    await S.openSession(id);
    expect(S.ptSpent.value).toBe(true);
    hud(100, 5400, 2, 'c2:h1');
    expect(S.ptSpent.value).toBe(false);
    // 다시 가려져도 읽은 값이다
    hud(100, 6000, 0, 'c2:h1');
    expect(S.ptSpent.value).toBe(false);
  });
});

describe('스킬 화면의 스킬 Pt(B13)', () => {
  type Send = {
    source: { frames(): AsyncIterable<unknown> };
    onEvent(e: unknown): void;
    beforeIngest(f: unknown): Promise<void>;
    onFrame(i: unknown, s: unknown): void;
  };
  /** 육성 메인에서 Pt 305를 읽은 육성 */
  const start = async (trainee?: string) => {
    await S.startSession(trainee ? { trainee } : {});
    const g = await connect();
    g.open('training-hud');
    g.hud(305);
    return g;
  };
  const connect = async () => {
    const frames = async function* () {
      for (let index = 0; ; index++) yield { index, at: index };
    };
    await S.startLive({ kind: 'video', label: 'v', frames, stop: () => {} } as never);
    const o = pipelineOpts.at(-1)! as unknown as Send;
    const frame = (kind: string) => o.onFrame({ kind, area: {} }, { processed: 1 });
    const open = (kind: string) => o.onEvent({ type: 'screen', at: 0, kind, profileId: 'p' });
    const hud = (skillPt: number, agree = 2, date = '클래식급 4월 전반', key = 'h1') => {
      o.onEvent({
        type: 'training-hud',
        at: 0,
        key,
        dateText: date,
        turnsLeft: 12,
        stats: [300, 200, 250, 150, 220],
        skillPt,
        moodText: '보통',
        energy: 80,
        agree: { stats: [2, 2, 2, 2, 2], skillPt: agree },
      });
      frame('training-hud');
    };
    /** 스킬 화면의 한 프레임. 값을 안 주면 가려져 못 읽은 것 */
    const pt = (skillPt?: number) => {
      o.onEvent({
        type: 'training-skill-rows',
        at: 0,
        moving: false,
        rows: [],
        ...(skillPt == null ? {} : { skillPt }),
      });
      frame('training-skills');
    };
    let batch = 0;
    /** 확인 창 → '스킬 획득 완료' 창 → 스킬 화면. 한 번에 여럿을 사면 사건도 여럿이다 */
    const buy = (...names: string[]) => buyIn('other', ...names);
    /** dialog = 확인 창이 분류된 화면. 패널에 덮이면 서포트 상세로 보이기도 한다 */
    const buyIn = (dialog: string, ...names: string[]) => {
      open(dialog);
      frame(dialog);
      batch++;
      names.forEach((name, i) =>
        o.onEvent({
          type: 'training-skill',
          at: 0,
          key: `learned${batch}:${i}`,
          name,
          hintLv: null,
          cost: null,
          acquired: true,
          raw: [name],
        }),
      );
      frame(dialog);
      open('training-skills');
    };
    /** 맨 위에 고유 스킬이 보이는 스킬 화면의 한 프레임. cost = 둘째 줄의 필요 Pt(고른 줄은 안 보여 null, 배운 줄은 done) */
    const top = (
      unique: string,
      skillPt: number,
      cost: number | 'done' | null = 126,
      id = 'top',
    ) => {
      const row = (i: number, name: string) => ({
        key: `${id}:${i}`,
        rect: [0, 0, 1, 1],
        name,
        sure: true,
      });
      const rows = [row(0, unique), row(1, '외장 탱크')];
      o.onEvent({ type: 'training-skill-rows', at: 0, moving: false, rows, skillPt });
      const line = { type: 'training-skill', at: 0, raw: [], hintLv: null };
      o.onEvent({ ...line, key: `${id}:0`, name: unique, cost: null, acquired: true });
      const second = cost === 'done' ? { cost: null, acquired: true } : { cost };
      o.onEvent({ ...line, key: `${id}:1`, name: '외장 탱크', ...second });
      frame('training-skills');
    };
    return { o, open, frame, hud, pt, buy, buyIn, top };
  };
  const now = () => S.state.value.turns.at(-1)!;
  afterEach(() => S.stopLive());

  it('고르기만 한 Pt는 적지 않고, 산 뒤에 읽은 값을 적고 배우기 전 표시를 푼다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145); // 골랐다
    expect(now().skillPt).toBe(305);
    g.pt(305); // [리셋]
    g.pt(145);
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(false);
    g.buy('외장 탱크', '직선 가속');
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    g.pt(145);
    expect(now().skillPt).toBe(145);
    expect(now().carried).toBeUndefined();
    expect(S.ptSpent.value).toBe(false);
    // 그 턴의 다른 값은 그대로다
    expect(now()).toMatchObject({ stats: [300, 200, 250, 150, 220], energy: 80, mood: 'normal' });
    expect(S.state.value.turns).toHaveLength(1);
  });

  it('사지 않고 나가면 그대로다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.open('other'); // 확인 창에서 취소했다
    g.frame('other');
    g.open('training-skills');
    g.pt(145);
    g.open('training-hud');
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(false);
  });

  it('산 뒤에 이어서 고른 몫은 빼지 않는다. 이어서 사면 다시 적는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buy('외장 탱크');
    g.pt(145);
    g.pt(45); // 하나 더 골랐다
    expect(now().skillPt).toBe(145);
    g.pt(145);
    g.pt(45);
    g.buy('직선 가속');
    expect(S.ptSpent.value).toBe(true);
    g.pt(45);
    expect(now().skillPt).toBe(45);
    expect(S.ptSpent.value).toBe(false);
  });

  it('산 뒤 처음 읽은 값에 새로 고른 몫이 빠져 있으면 적지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buy('외장 탱크');
    g.pt(); // 가려졌다
    g.pt(45);
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    g.pt(145); // 고른 것을 풀었다
    expect(now().skillPt).toBe(145);
    expect(S.ptSpent.value).toBe(false);
  });

  it('고른 화면을 못 보고 샀으면 얼마가 남았는지 몰라 적지 않고, 육성 메인에서 읽을 때까지 기다린다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.buy('외장 탱크');
    g.pt(45); // 145가 남았는데 벌써 하나 더 골랐다
    expect(now().skillPt).toBe(305);
    g.pt(145);
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    g.open('training-hud');
    g.hud(145);
    expect(now().skillPt).toBe(145);
    expect(S.ptSpent.value).toBe(false);
  });

  it('확인 창이 서포트 상세로 보여도 남을 값을 잊지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buyIn('support-detail', '외장 탱크');
    g.pt(45); // 하나 더 고른 뒤를 먼저 읽었다
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    g.pt(145);
    expect(now().skillPt).toBe(145);
    expect(S.ptSpent.value).toBe(false);
  });

  it('고른 뒤 Pt가 가려졌으면 그동안 바뀐 선택을 몰라, 가리기 전의 값을 남을 값으로 쓰지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(45);
    g.pt(); // 가린 채 100을 풀어 145가 남게 샀다
    g.buy('외장 탱크');
    g.pt(45); // 푼 것을 다시 골랐다
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    // 산 뒤에 가려져도 같다
    g.pt();
    g.buy('직선 가속');
    g.pt(45);
    expect(now().skillPt).toBe(305);
    g.open('training-hud');
    g.hud(145);
    expect(now().skillPt).toBe(145);
  });

  it('가려졌어도 사기 전에 다시 읽었으면 그 값을 쓴다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(45);
    g.pt();
    g.pt(145);
    g.buy('외장 탱크');
    g.pt(); // 산 뒤에 가려진 것은 상관없다
    g.pt(145);
    expect(now().skillPt).toBe(145);
    expect(S.ptSpent.value).toBe(false);
  });

  it('새로 사면 앞에 산 것의 남을 값으로 막지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buy('외장 탱크');
    g.pt(45); // 145를 못 보고 하나 더 골랐다
    expect(now().skillPt).toBe(305);
    g.buy('직선 가속', '코너 가속');
    g.pt(45);
    expect(now().skillPt).toBe(45);
    expect(S.ptSpent.value).toBe(false);
  });

  it('다음 육성 화면에서 Pt가 가려져 산 뒤의 값을 되돌리지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(205);
    g.buy('외장 탱크');
    g.pt(205);
    g.open('training-hud');
    g.hud(305, 0, '클래식급 4월 후반', 'h2');
    expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([205, 205]);
    expect(now().carried?.skillPt).toBe(true);
    g.hud(235, 2, '클래식급 4월 후반', 'h2');
    expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([205, 235]);
    expect(now().carried).toBeUndefined();
  });

  describe('누구의 스킬 화면인지 모를 때', () => {
    let D: Record<string, { value: unknown }>;
    beforeEach(async () => {
      const { buildSkillDictionary } = await import('@uma/domain/training');
      D = (await import('./data.ts')) as unknown as typeof D;
      D['skills']!.value = buildSkillDictionary([
        { id: '1', name: '남의 고유 스킬', cost: null },
        { id: '2', name: '나의 고유 스킬', cost: null },
        { id: '200762', name: '외장 탱크', cost: 180 },
      ]);
      D['catalog']!.value = {
        cards: [
          { id: 'other', skills: { unique: ['1'] } },
          { id: 'mine', skills: { unique: ['2'] } },
        ],
        card: () => undefined,
      };
    });
    afterEach(() => {
      D['skills']!.value = null;
      D['catalog']!.value = null;
    });
    const buy = (g: Awaited<ReturnType<typeof connect>>) => {
      g.open('training-skills');
      g.pt(305);
      g.pt(45);
      g.buy('외장 탱크');
      g.pt(45);
    };

    it('다시 연결하고 같은 육성인지 견주기 전에는 적지 않는다', async () => {
      await start('mine');
      S.stopLive();
      const g = await connect();
      buy(g);
      expect(now().skillPt).toBe(305);
      expect(S.ptSpent.value).toBe(true);
      g.top('남의 고유 스킬', 45);
      expect(now().skillPt).toBe(305);
      expect(S.ptSpent.value).toBe(true);
      // 육성 메인에서 견준 뒤에는 적는다
      g.open('training-hud');
      g.hud(305);
      buy(g);
      expect(now().skillPt).toBe(45);
    });

    it('적은 뒤에 남의 화면인 것을 알면 되돌린다', async () => {
      const g = await start('mine');
      const before = S.activeLog.value.find((e) => e.kind === 'hud');
      buy(g);
      g.top('남의 고유 스킬', 45);
      expect(now().skillPt).toBe(305);
      expect(S.ptSpent.value).toBe(true);
      expect(S.activeLog.value.find((e) => e.kind === 'hud')).toEqual(before);
    });

    it('멈췄다 이은 뒤에 사고 다른 육성인 것을 알면, 산 뒤의 값도 새 기록으로 옮긴다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      const log = S.activeLog.value;
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(305); // 같은 화면(key)이다
      buy(g);
      expect(now().skillPt).toBe(45);
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
      expect(now().skillPt).toBe(45);
      await S.openSession(first);
      expect(S.activeLog.value).toEqual(log);
    });

    it('멈추기 전과 똑같은 값이 남게 샀어도 이은 뒤에 산 것이면 옮긴다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      buy(g);
      expect(now().skillPt).toBe(45);
      const log = S.activeLog.value;
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(245);
      g.open('training-skills');
      g.pt(245);
      g.pt(45);
      g.buy('직선 가속');
      g.pt(45);
      expect(now().skillPt).toBe(45);
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
      expect(now().skillPt).toBe(45);
      await S.openSession(first);
      expect(S.activeLog.value).toEqual(log);
    });

    it('이은 뒤에 적은 것을 되돌렸으면 산 뒤의 값도 옮기지 않는다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      buy(g);
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(305, 0); // 가려져 있어 멈추기 전에 산 뒤의 값이 남아 있다
      g.open('training-skills');
      g.pt(45);
      g.pt(20);
      g.buy('직선 가속');
      g.pt(20);
      expect(now().skillPt).toBe(20);
      g.top('남의 고유 스킬', 20);
      expect(now().skillPt).toBe(45);
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
      expect(now().skillPt).toBeNull();
    });

    it('멈추기 전에 산 뒤의 값은 새 기록으로 옮기지 않는다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      buy(g);
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(305, 0);
      expect(now().skillPt).toBe(45);
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
      expect(now().skillPt).toBeNull();
    });

    it('멈췄다 이은 뒤에 남의 화면을 봐도, 멈추기 전에 적은 값은 되돌리지 않는다', async () => {
      const g = await start('mine');
      buy(g);
      const log = S.activeLog.value;
      S.pauseLive(true);
      S.pauseLive(false);
      // 육성 메인을 거치지 않았다
      g.open('training-skills');
      g.top('남의 고유 스킬', 45);
      expect(now().skillPt).toBe(45);
      expect(S.ptSpent.value).toBe(false);
      expect(S.activeLog.value).toEqual(log);
    });

    it('멈추기 전에 이 육성마의 화면이었어도, 이은 뒤에는 누구의 화면인지 다시 본다', async () => {
      const { otherRunner } = await import('./skill-owner.ts');
      const g = await start('mine');
      g.open('training-skills');
      g.top('나의 고유 스킬', 305);
      const log = S.activeLog.value;
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-skills');
      g.top('남의 고유 스킬', 305);
      expect(otherRunner.value).toBe(true);
      expect(S.activeLog.value).toEqual(log);
      // 거꾸로도 그렇다
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-skills');
      g.top('나의 고유 스킬', 305);
      expect(otherRunner.value).toBe(false);
    });

    it('이은 뒤 새 화면(key)에서 가려져 나온 앞 육성의 값은 새 기록으로 옮기지 않는다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(305, 0, '클래식급 4월 후반', 'h2');
      expect(now().skillPt).toBe(305);
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
      expect(now().skillPt).toBeNull();
      expect(now().stats).toEqual([300, 200, 250, 150, 220]);
    });

    it('이은 뒤에 읽은 적이 있는 값은 그다음 화면에서 가려져도 옮긴다', async () => {
      const g = await start('mine');
      const first = S.activeId.value!;
      S.pauseLive(true);
      S.pauseLive(false);
      g.open('training-hud');
      g.hud(320, 2, '클래식급 4월 후반', 'h2');
      g.hud(320, 0, '클래식급 5월 전반', 'h3');
      S.splitResumed();
      await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
      await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(2));
      expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([320, 320]);
    });

    describe('멈추기 전에 읽기 시작한 프레임이 이은 뒤에 끝날 때', () => {
      /** 프레임을 읽기 시작하고, 끝나기 전에 멈췄다 잇는다 */
      const pauseWhileReading = async (g: Awaited<ReturnType<typeof connect>>) => {
        await g.o.beforeIngest({ index: 0, at: 0 });
        S.pauseLive(true);
        S.pauseLive(false);
      };

      it('그 프레임의 고유 스킬로 이은 뒤의 화면을 이 육성마의 것으로 보지 않는다', async () => {
        const { otherRunner } = await import('./skill-owner.ts');
        const g = await start('mine');
        await pauseWhileReading(g);
        g.open('training-skills');
        g.top('나의 고유 스킬', 305);
        const log = S.activeLog.value;
        await g.o.beforeIngest({ index: 1, at: 1 });
        g.open('training-skills');
        g.top('남의 고유 스킬', 305);
        expect(otherRunner.value).toBe(true);
        expect(S.activeLog.value).toEqual(log);
      });

      it('이은 뒤의 첫 프레임부터 새 연결이다: 늦은 프레임이 끝을 알리지 못해도 그렇다', async () => {
        const { otherRunner } = await import('./skill-owner.ts');
        const g = await start('mine');
        g.open('training-skills');
        g.top('나의 고유 스킬', 305);
        await pauseWhileReading(g);
        await g.o.beforeIngest({ index: 1, at: 1 });
        g.open('training-skills');
        g.top('남의 고유 스킬', 305);
        expect(otherRunner.value).toBe(true);
      });

      it('당겨 온 뒤 읽기를 기다리던 프레임도 멈추기 전의 것이다', async () => {
        const { otherRunner } = await import('./skill-owner.ts');
        const g = await start('mine');
        const frames = g.o.source.frames()[Symbol.asyncIterator]();
        const { value: frame } = await frames.next();
        S.pauseLive(true);
        S.pauseLive(false);
        await g.o.beforeIngest(frame);
        g.open('training-skills');
        g.top('나의 고유 스킬', 305);
        await frames.next();
        g.open('training-skills');
        g.top('남의 고유 스킬', 305);
        expect(otherRunner.value).toBe(true);
      });

      it('그 프레임의 육성 화면은 앞 기록에 남고 새 기록으로 옮기지 않는다', async () => {
        const g = await start('mine');
        const first = S.activeId.value!;
        await pauseWhileReading(g);
        g.hud(320, 2, '클래식급 4월 후반', 'h2');
        g.hud(330, 2, '클래식급 5월 전반', 'h3');
        S.splitResumed();
        await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
        await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
        expect(now().skillPt).toBe(330);
        // 인식기는 같은 값을 다시 보내지 않는다: 버리지 않고 앞 기록에 적는다
        await S.openSession(first);
        expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([305, 320]);
      });

      it('그 프레임의 육성 화면으로 이은 뒤에도 같은 육성이라고 견주지 않는다', async () => {
        const g = await start('mine');
        await pauseWhileReading(g);
        g.hud(305);
        buy(g);
        expect(now().skillPt).toBe(305);
        g.open('training-hud');
        g.hud(305);
        buy(g);
        expect(now().skillPt).toBe(45);
      });

      it('그 프레임에서 읽은 산 뒤의 값은 앞 기록의 것이다', async () => {
        const g = await start('mine');
        const first = S.activeId.value!;
        g.open('training-skills');
        g.pt(305);
        g.pt(45);
        g.buy('외장 탱크');
        await pauseWhileReading(g);
        g.pt(45);
        g.open('training-hud');
        g.hud(330, 2, '클래식급 5월 전반', 'h3');
        S.splitResumed();
        await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
        await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
        expect(now().skillPt).toBe(330);
        await S.openSession(first);
        expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([45]);
      });

      it('멈춘 사이 다른 기록을 열었으면 그 프레임의 것을 거기에 적지 않는다', async () => {
        const g = await start('mine');
        await g.o.beforeIngest({ index: 0, at: 0 });
        S.pauseLive(true);
        await S.startSession({ trainee: 'mine' });
        const log = S.activeLog.value;
        S.pauseLive(false);
        g.hud(320, 2, '클래식급 4월 후반', 'h2');
        expect(S.activeLog.value).toEqual(log);
        // 이은 뒤에 읽은 것은 적는다
        g.hud(330, 2, '클래식급 5월 전반', 'h3');
        expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([330]);
      });
    });

    describe('육성 화면을 거치지 않고 Pt가 오른 채 들어왔을 때(D503)', () => {
      const MINE = '나의 고유 스킬';
      /** 결승의 보상을 받고 육성 완료 화면에서 스킬 화면으로 들어간다 */
      const enter = (g: Awaited<ReturnType<typeof connect>>) => {
        for (const kind of ['training-event', 'other']) {
          g.open(kind);
          g.frame(kind);
        }
        g.open('training-skills');
      };

      it('고르기 전의 값을 바로 적고, 고른 몫은 빼지 않는다. 사면 산 뒤의 값이 된다', async () => {
        const g = await start('mine');
        enter(g);
        g.top(MINE, 430);
        expect(now()).toMatchObject({ skillPt: 430, stats: [300, 200, 250, 150, 220] });
        expect(now().carried).toBeUndefined();
        expect(S.state.value.turns).toHaveLength(1);
        g.top(MINE, 330); // 골랐다. 그래도 육성 화면의 305보다 크다
        expect(now().skillPt).toBe(430);
        g.buy('외장 탱크');
        expect(now().skillPt).toBe(430);
        g.pt(330);
        expect(now().skillPt).toBe(330);
        g.pt(230);
        expect(now().skillPt).toBe(330);
        // 다음 육성 화면에서 가려져 나온 앞의 값으로 되돌아가지 않고, 새로 읽은 값이 먼저다
        g.open('training-hud');
        g.hud(305, 0);
        expect(now().skillPt).toBe(330);
        g.hud(340);
        expect(now().skillPt).toBe(340);
      });

      it('처음 화면에서 누구의 것인지 몰랐으면, 안 뒤에 고른 것이 없을 때 적는다', async () => {
        const g = await start('mine');
        enter(g);
        g.pt(430);
        expect(now().skillPt).toBe(305);
        g.top(MINE, 330); // 하나 골랐다
        expect(now().skillPt).toBe(305);
        g.top(MINE, 430); // [리셋]
        expect(now().skillPt).toBe(430);
      });

      it('들어와 처음 본 값이 가려졌으면 그사이 골랐을 수 있어 적지 않는다', async () => {
        const g = await start('mine');
        enter(g);
        g.pt();
        g.top(MINE, 330);
        expect(now().skillPt).toBe(305);
        // 육성 화면에서 다시 들어오면 적는다
        g.open('training-hud');
        enter(g);
        g.top(MINE, 430);
        expect(now().skillPt).toBe(430);
      });

      it('고른 표시일 수 있는 줄이 한 번이라도 보였으면, 스크롤로 사라져도 나갈 때까지 적지 않는다', async () => {
        for (const gone of ['목록이 비었다', '다른 줄만 남았다']) {
          const g = await start('mine');
          enter(g);
          g.top(MINE, 330, null);
          expect(now().skillPt).toBe(305);
          if (gone === '목록이 비었다') g.pt(330);
          else g.top(MINE, 330, 126, 'next');
          expect(now().skillPt, gone).toBe(305);
          // 확인 창을 닫고 돌아와도 같은 방문이다
          g.open('other');
          g.open('training-skills');
          g.top(MINE, 330);
          expect(now().skillPt, gone).toBe(305);
          // 나갔다 새로 들어오면 다시 본다
          enter(g);
          g.top(MINE, 430);
          expect(now().skillPt, gone).toBe(430);
          S.stopLive();
        }
      });

      it('줄이 하나도 안 보이면 고른 것이 없다고 하지 않는다', async () => {
        const g = await start('mine');
        g.open('training-skills');
        g.top(MINE, 305);
        g.open('other');
        g.open('training-skills');
        enter(g);
        g.pt(430);
        g.pt(430);
        expect(now().skillPt).toBe(305);
      });

      it('새로 들어올 때마다 누구의 화면인지 다시 본다: 앞에서 이 육성마였어도 남의 Pt를 적지 않는다', async () => {
        const g = await start('mine');
        enter(g);
        g.top(MINE, 305);
        enter(g);
        g.top('남의 고유 스킬', 430);
        expect(now().skillPt).toBe(305);
        // 아직 고유 스킬을 못 본 것도 같다
        const h = await start('mine');
        enter(h);
        h.top(MINE, 305);
        enter(h);
        h.top('모르는 스킬', 430);
        expect(now().skillPt).toBe(305);
        h.top(MINE, 430);
        expect(now().skillPt).toBe(430);
      });

      it('스킬 화면을 떠난 것을 못 봤는데 더 큰 값이 나오면 적지 않는다', async () => {
        const g = await start('mine');
        enter(g);
        g.top(MINE, 330);
        expect(now().skillPt).toBe(330);
        g.open('other');
        g.open('training-skills');
        g.top('남의 고유 스킬', 430);
        expect(now().skillPt).toBe(330);
      });

      it('앞 방문에서 이 육성마로 확인한 것은 뒤에 남의 화면을 봐도 되돌리지 않는다', async () => {
        const g = await start('mine');
        buy(g); // 아직 누구의 화면인지 모른 채 적었다
        g.top(MINE, 45);
        expect(now().skillPt).toBe(45);
        enter(g);
        g.top('남의 고유 스킬', 430);
        expect(now().skillPt).toBe(45);
        expect(S.ptSpent.value).toBe(false);
      });

      it('남의 목록 아래쪽의, 이 육성마의 고유와 이름이 같은 산 계승 고유로 본인이라고 하지 않는다', async () => {
        const { otherRunner } = await import('./skill-owner.ts');
        const g = await start('mine');
        enter(g);
        g.top(MINE, 430, 'done', 'low');
        expect(now().skillPt).toBe(305);
        g.top('남의 고유 스킬', 430);
        expect(otherRunner.value).toBe(true);
        expect(now().skillPt).toBe(305);
        // 그것만 보고 산 뒤의 값을 되돌릴 길을 버리지도 않는다
        g.open('training-hud');
        buy(g);
        g.top(MINE, 45, 'done', 'low');
        expect(now().skillPt).toBe(45);
        g.top('남의 고유 스킬', 45);
        expect(now().skillPt).toBe(305);
        expect(S.ptSpent.value).toBe(true);
      });

      it('산 뒤 확인 창 같은 화면만 거쳐 남의 화면이 나와도, 그 Pt를 산 뒤의 값으로 적지 않는다', async () => {
        const { otherRunner } = await import('./skill-owner.ts');
        const again = (g: Awaited<ReturnType<typeof connect>>) => {
          for (const kind of ['other', 'training-skills']) g.open(kind);
        };
        for (const pt of [430, 200]) {
          for (const seen of ['고유 스킬부터', '아래쪽부터']) {
            const g = await start('mine');
            buy(g);
            g.top(MINE, 45);
            expect(now().skillPt).toBe(45);
            again(g);
            if (seen === '아래쪽부터') g.pt(pt);
            g.top('남의 고유 스킬', pt);
            expect(otherRunner.value, `${pt} ${seen}`).toBe(true);
            expect(now().skillPt, `${pt} ${seen}`).toBe(45);
            expect(S.ptSpent.value).toBe(false);
            S.stopLive();
          }
        }
        // 이 육성마의 화면으로 돌아온 것이면 이어서 산 값도 적는다
        const g = await start('mine');
        buy(g);
        g.top(MINE, 45);
        again(g);
        g.top(MINE, 45);
        g.top(MINE, 20);
        g.buy('직선 가속');
        g.top(MINE, 20);
        expect(now().skillPt).toBe(20);
      });

      it('확인하지 못하고 적은 산 뒤의 값은, 나갔다 들어와 남의 화면인 것을 알아도 되돌린다', async () => {
        const g = await start('mine');
        buy(g);
        expect(now().skillPt).toBe(45);
        enter(g);
        g.top('남의 고유 스킬', 45);
        expect(now().skillPt).toBe(305);
        expect(S.ptSpent.value).toBe(true);
      });

      it('누구의 화면인지 모르거나 남의 화면이면 적지 않는다', async () => {
        const g = await start('mine');
        enter(g);
        g.pt(430);
        g.pt(430);
        expect(now().skillPt).toBe(305);
        g.top('남의 고유 스킬', 430);
        expect(now().skillPt).toBe(305);
        S.stopLive();
        const other = await start(); // 육성마를 모른다
        enter(other);
        other.top(MINE, 430);
        expect(now().skillPt).toBe(305);
      });

      it('끝낸 육성과, 멈췄다 이은 뒤 육성 화면에서 견주기 전에는 적지 않는다', async () => {
        const g = await start('mine');
        S.pauseLive(true);
        S.pauseLive(false);
        enter(g);
        g.top(MINE, 430);
        expect(now().skillPt).toBe(305);
        g.open('training-hud');
        g.hud(305);
        enter(g);
        g.top(MINE, 430);
        expect(now().skillPt).toBe(430);
        S.endSession();
        enter(g);
        g.top(MINE, 530);
        expect(now().skillPt).toBe(430);
      });

      it('스킬 화면을 보다가 멈췄다 이으면 처음부터 다시 본다', async () => {
        const g = await start('mine');
        enter(g);
        g.pt(430);
        S.pauseLive(true);
        S.pauseLive(false);
        g.open('training-skills');
        g.top(MINE, 430);
        expect(now().skillPt).toBe(305);
      });

      it('이은 뒤에 적은 값은 다른 육성인 것을 알면 새 기록으로 옮긴다', async () => {
        const g = await start('mine');
        const first = S.activeId.value!;
        const log = S.activeLog.value;
        S.pauseLive(true);
        S.pauseLive(false);
        g.open('training-hud');
        g.hud(305);
        enter(g);
        g.top(MINE, 430);
        S.splitResumed();
        await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
        await vi.waitFor(() => expect(S.state.value.turns).toHaveLength(1));
        expect(now().skillPt).toBe(430);
        await S.openSession(first);
        expect(S.activeLog.value).toEqual(log);
      });
    });

    it('이 육성마의 화면으로 알았으면 그대로 둔다', async () => {
      const g = await start('mine');
      buy(g);
      g.top('나의 고유 스킬', 45);
      g.top('남의 고유 스킬', 45);
      expect(now().skillPt).toBe(45);
      expect(S.ptSpent.value).toBe(false);
    });
  });

  it('산 뒤 스킬 화면의 Pt를 못 읽고 메인으로 나왔으면, 다시 들어가 고른 것을 산 뒤로 보지 않는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(45);
    g.buy('외장 탱크');
    g.pt();
    g.open('training-hud');
    g.hud(305, 0); // 메인의 Pt도 가려졌다
    g.open('training-skills');
    g.pt(45);
    expect(now().skillPt).toBe(305);
    expect(S.ptSpent.value).toBe(true);
    g.open('training-hud');
    g.hud(145);
    expect(now().skillPt).toBe(145);
    expect(S.ptSpent.value).toBe(false);
  });

  it('적은 뒤에도 육성 메인에서 읽은 값이 먼저이고, 가려지면 적은 값이 남는다', async () => {
    const g = await start();
    g.open('training-skills');
    g.pt(305);
    g.pt(20);
    g.buy('외장 탱크');
    g.pt(20); // 절반보다 많이 줄어도 확인된 값이다
    expect(now().skillPt).toBe(20);
    g.open('training-hud');
    g.hud(305, 0);
    expect(now().skillPt).toBe(20);
    expect(S.ptSpent.value).toBe(false);
    g.hud(25);
    expect(now().skillPt).toBe(25);
    g.hud(60, 2, '클래식급 4월 후반', 'h2');
    expect(S.state.value.turns.map((t) => t.skillPt)).toEqual([25, 60]);
  });

  it('다른 기록을 열었거나 끝낸 육성이면 적지 않는다', async () => {
    const g = await start();
    const id = S.activeId.value!;
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buy('외장 탱크');
    await S.startSession({});
    g.pt(145);
    expect(S.state.value.turns).toEqual([]);
    await S.openSession(id);
    expect(now().skillPt).toBe(305);
    g.open('training-skills');
    g.pt(305);
    g.pt(145);
    g.buy('직선 가속');
    S.endSession();
    g.pt(145);
    expect(now().skillPt).toBe(305);
  });
});

describe('아키카와 이사장의 우정(B10a)', () => {
  it('마지막으로 본 게이지를 육성 동안 기억해 공략 안내에 적는다. 다른 육성에는 쓰지 않는다', async () => {
    const D = (await import('./data.ts')) as unknown as Record<string, { value: unknown }>;
    const G = (await import('@uma/feature-guides/selectors')) as unknown as Record<
      string,
      { value: unknown }
    >;
    const O = await import('./overlay-state.ts');
    D['scenarios']!.value = [{ id: 'mujinto', nameKo: '무인도' }];
    G['scenarioGimmicks']!.value = [
      {
        key: 'mujinto/unique-lv-apr',
        id: 'unique-lv-apr',
        scenarioId: 'mujinto',
        name: '고유 스킬 Lv업: 팬 7만·이사장 우정',
        timing: { kind: 'turns', from: 49, to: 55 },
        choices: ['팬 7만 이상', '아키카와 이사장 우정 게이지 초록'],
        hiddenChoices: [],
        deadline: true,
        reason: '',
        memo: null,
        source: null,
        checkedAt: null,
        origin: 'default',
        defaultChanged: false,
      },
    ];
    const hud = (dateText: string, key: string) =>
      S.append(
        {
          kind: 'hud',
          dateText,
          turnsLeft: null,
          stats: [900, 700, 800, 400, 600],
          skillPt: 100,
          moodText: null,
          energy: 80,
        },
        key,
      );
    const press = (turn: number, bond: number | null, band: string | null) =>
      S.recordMenu(
        {
          selected: 'speed',
          gains: [10, 0, 5, 0, 0],
          skillPt: 3,
          partners: [{ type: 'none', npc: 'director', bond, band, hint: null }],
        } as never,
        turn,
      );
    const shown = () => O.gimmickNow.value.map((c) => c.director);
    await S.startSession({ scenario: 'mujinto' });
    const id = S.activeId.value!;
    hud('시니어급 1월 전반', 'c:h1');
    expect(shown()).toEqual([undefined]);
    press(49, 45, 'blue');
    expect(shown()).toEqual(['short']);
    hud('시니어급 2월 후반', 'c:h2');
    expect(shown()).toEqual(['short']);
    press(52, 63, 'green');
    press(52, null, null);
    expect(shown()).toEqual(['met']);
    await S.startSession({ scenario: 'mujinto' });
    hud('시니어급 1월 전반', 'c:h1');
    expect(shown()).toEqual([undefined]);
    await S.openSession(id);
    expect(shown()).toEqual(['met']);
    D['scenarios']!.value = [];
    G['scenarioGimmicks']!.value = null;
  });
});

describe('패널이 이벤트 제목을 덮을 때(D85)', () => {
  it('몇 프레임 이어지면 알리고, 보던 선택지는 그대로 둔다. 육성 화면을 보기 전에는 알리지 않는다', async () => {
    const W = await import('./frame-watch.ts');
    W.stopFrameWatch();
    for (let i = 0; i < 5; i++) W.watchFrame('other', 'event');
    expect(W.cover.value).toBeNull();
    W.watchFrame('training-event', null);
    expect(W.eventHeld.value).toBe(true);
    W.watchFrame('other', 'event');
    expect(W.cover.value).toBeNull();
    W.watchFrame('other', 'event');
    W.watchFrame('other', 'event');
    expect(W.cover.value).toBe('event');
    expect(W.eventHeld.value).toBe(true);
    for (let i = 0; i < 3; i++) W.watchFrame('other', null);
    expect(W.cover.value).toBeNull();
    expect(W.eventHeld.value).toBe(false);
    W.stopFrameWatch();
  });

  it('육성을 하는 중에만 알린다: 육성 시작 화면이나 육성 밖의 화면에서 이어졌으면 아니다(D481)', async () => {
    const W = await import('./frame-watch.ts');
    const covered = (...before: Parameters<typeof W.watchFrame>[0][]) => {
      W.stopFrameWatch();
      for (const kind of before) W.watchFrame(kind, null);
      for (let i = 0; i < 5; i++) W.watchFrame('other', 'event');
      return W.cover.value;
    };
    // 앞 육성이 끝나고 다음 육성의 카드를 고르다 시작을 확인하는 화면
    expect(covered('training-hud', 'other', 'training-start')).toBeNull();
    expect(covered('training-hud', 'training-skills', 'factor-detail')).toBeNull();
    expect(covered('training-start', 'owned-cards')).toBeNull();
    // 이벤트가 뜰 때부터 제목이 덮여 있었다
    expect(covered('training-start', 'training-hud')).toBe('event');
    expect(covered('training-hud', 'other', 'other', 'other')).toBe('event');
    expect(covered('training-event')).toBe('event');
    // 덮인 확인 창이 서포트 상세로 읽혀도 육성 중이다
    expect(covered('training-hud', 'support-detail')).toBe('event');
    W.stopFrameWatch();
  });

  it('패널을 옮기는 중에 덮인 자리가 한두 프레임 늦게 와도 보던 선택지는 그대로다(D111)', async () => {
    const W = await import('./frame-watch.ts');
    W.stopFrameWatch();
    W.watchFrame('training-event', null);
    W.watchFrame('other', null);
    W.watchFrame('other', null);
    expect(W.eventHeld.value).toBe(true);
    for (let i = 0; i < 5; i++) W.watchFrame('other', 'event');
    expect(W.eventHeld.value).toBe(true);
    // 다음 화면을 알아보면 바로 지운다
    W.watchFrame('training-hud', null);
    expect(W.eventHeld.value).toBe(false);
    W.stopFrameWatch();
  });
});

describe('패널이 스탯 줄을 덮어 육성 화면을 못 알아볼 때(D102)', () => {
  it('육성 화면에서 이어졌을 때만 기억하고, 다른 화면으로 나갔으면 잊는다', async () => {
    const W = await import('./frame-watch.ts');
    W.stopFrameWatch();
    expect(W.readingFrom()).toBeNull();
    W.watchFrame('training-hud', null);
    W.watchFrame('other', null); // 패널이 열리는 중: 자리가 아직 오지 않음
    expect(W.readingFrom()).toBe('hud');
    for (let i = 0; i < 5; i++) W.watchFrame('other', 'hud');
    expect(W.cover.value).toBe('hud');
    expect(W.readingFrom()).toBe('hud');
    // 패널을 치웠는데 다른 화면이다
    for (let i = 0; i < 3; i++) W.watchFrame('other', null);
    expect(W.cover.value).toBeNull();
    expect(W.readingFrom()).toBeNull();
    W.watchFrame('training-hud', null);
    W.watchFrame('training-skills', null);
    expect(W.readingFrom()).toBeNull();
    W.stopFrameWatch();
  });
});

describe('[이 이벤트 저장] 요청(TRN-10)', () => {
  it('못 찾은 이벤트가 있을 때만 저장 대화상자를 연다(자동 저장 아님)', async () => {
    await S.startSession({});
    S.requestSaveEvent();
    expect(S.saveEventOpen.value).toBe(false);
    S.append({ kind: 'event', title: '처음 보는 이벤트', choices: ['A', 'B'] }, 'c1:event:e7');
    S.requestSaveEvent();
    expect(S.saveEventOpen.value).toBe(true);
    expect(S.myEventDraft.value).toMatchObject({ title: '처음 보는 이벤트' });
    expect(S.myEvents.value).toEqual([]);
    S.closeSaveEvent();
    expect(S.saveEventOpen.value).toBe(false);
  });

  it('다음 이벤트로 넘어가면 닫히고, 그 뒤 못 찾은 이벤트에서 저절로 다시 열리지 않는다(리뷰 #126)', async () => {
    await S.startSession({});
    S.append({ kind: 'event', title: '처음 보는 이벤트', choices: [] }, 'c1:event:e8');
    S.requestSaveEvent();
    expect(S.saveEventOpen.value).toBe(true);
    S.append({ kind: 'event', title: '또 다른 처음 이벤트', choices: [] }, 'c1:event:e9');
    expect(S.saveEventOpen.value).toBe(false);
    expect(S.saveEventFor.value).toBeNull();
    S.append({ kind: 'event', title: '세 번째 처음 이벤트', choices: [] }, 'c1:event:e10');
    expect(S.saveEventOpen.value).toBe(false);
  });

  it('내 기록으로 잘못 맞은 이벤트: [다른 이벤트] = 대조 안 함 + 새 저장 대화상자', async () => {
    await S.startSession({});
    S.myEvents.value = [
      {
        id: 'myev-x',
        title: '처음 보는 이벤트',
        choices: [],
        scenarioId: null,
        owner: { kind: 'unknown', id: null },
        trainee: null,
        picked: null,
        memo: '',
        savedAt: 'T',
        updatedAt: 'T',
      },
    ];
    S.append({ kind: 'event', title: '처음 보는 이벤트!', choices: [] }, 'c1:event:e11');
    expect(S.state.value.current?.myEventId).toBe('myev-x');
    S.notThisMyEvent();
    expect(S.state.value.current?.myEventId).toBeNull();
    expect(S.saveEventOpen.value).toBe(true);
    S.closeSaveEvent();
    S.myEvents.value = [];
  });
});

describe('저장한 뒤에는 그 기록으로 맞는다(D114)', () => {
  it('제목을 고쳐 저장해도, [다른 이벤트]로 뺀 뒤 새로 저장해도. 기록을 지우면 다시 못 찾은 이벤트다', async () => {
    await S.startSession({});
    S.append(
      { kind: 'event', title: '꽃짐메서 1페미지', choices: ['가나', '다라'] },
      'c1:event:e1',
    );
    const save = async (title: string) => {
      S.requestSaveEvent();
      expect(S.saveEventOpen.value).toBe(true);
      const d = S.myEventDraft.value!;
      return S.saveNewMyEvent({
        id: '',
        title,
        choices: d.choices,
        scenarioId: null,
        owner: d.owner,
        trainee: null,
        picked: null,
        memo: '',
        savedAt: '',
        updatedAt: '',
      });
    };
    const first = await save('전혀 다른 제목으로 고침');
    expect(S.state.value.current).toMatchObject({ myEventId: first.id, eventId: null });
    expect(S.saveEventOpen.value).toBe(false);
    S.notThisMyEvent();
    expect(S.state.value.current!.myEventId).toBeNull();
    const second = await save('꽃짐메서 1페미지');
    expect(S.state.value.current!.myEventId).toBe(second.id);
    await S.deleteMyEvent(second.id);
    await S.deleteMyEvent(first.id);
    expect(S.state.value.current!.myEventId).toBeNull();
    expect(S.myEventDraft.value).not.toBeNull();
  });
});

describe('저장소가 바깥에서 바뀔 때(백업 복원, 리뷰 15)', () => {
  it('내 저장은 그대로, 바깥 변경은 다시 읽고 예약 저장이 덮지 않는다', async () => {
    const { keyedStore } = await import('@uma/runtime');
    const { sessionsStore } = await import('./store.ts');
    await S.startSession({ trainee: '100101' });
    const id = S.activeId.value!;
    S.append({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, 'c1:hint:r1');
    await S.persistNow();
    await S.reloadFromStore();
    expect(S.activeLog.value.some((e) => e.key === 'c1:hint:r1')).toBe(true);
    // 복원: 같은 id에 다른 기록
    const restored = { ...(await keyedStore(sessionsStore).get(id))! };
    restored.updatedAt = '2000-01-01T00:00:00.000Z';
    restored.log = restored.log.filter((e) => e.key !== 'c1:hint:r1');
    await keyedStore(sessionsStore).put(id, restored);
    S.append({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, 'c1:hint:r2'); // 저장 예약
    await S.reloadFromStore();
    expect(S.activeLog.value.map((e) => e.key)).not.toContain('c1:hint:r1');
    expect(S.activeLog.value.map((e) => e.key)).not.toContain('c1:hint:r2');
    await new Promise((r) => setTimeout(r, 1700));
    expect((await keyedStore(sessionsStore).get(id))!.updatedAt).toBe('2000-01-01T00:00:00.000Z');
    // 지금 세션이 복원본에 없으면 닫는다
    await keyedStore(sessionsStore).delete(id);
    await S.reloadFromStore();
    expect(S.activeId.value).toBeNull();
  }, 10_000);
});

describe('저장한 이벤트의 버블 표시(TRN-10)', () => {
  const event = (title: string, key: string, choices = ['가나다', '라마바']) =>
    S.append({ kind: 'event', title, choices }, key);
  const rec = (title: string) => ({
    id: '',
    title,
    choices: [
      { label: '가나다', result: null },
      { label: '라마바', result: null },
    ],
    scenarioId: null,
    owner: { kind: 'unknown' as const, id: null },
    trainee: null,
    picked: null,
    memo: '',
    savedAt: '',
    updatedAt: '',
  });
  let off = () => {};
  /** 오버레이로 마지막에 보낸 이벤트 */
  const setup = async () => {
    const publish = vi.fn();
    let push: (s: { open: boolean; clickThrough: boolean }) => void = () => {};
    (platform as { overlay?: unknown }).overlay = {
      onState: (cb: typeof push) => {
        push = cb;
        return () => {};
      },
      publish,
    };
    const O = await import('./overlay-state.ts');
    off = O.wireOverlay()!;
    push({ open: true, clickThrough: false });
    await S.startSession({});
    S.screenKind.value = 'training-event';
    return {
      last: () =>
        publish.mock.calls.at(-1)![1] as {
          event: { title: string; saved?: boolean } | null;
          unknownEvent?: { title: string };
        },
    };
  };
  afterEach(async () => {
    off();
    delete (platform as { overlay?: unknown }).overlay;
    S.screenKind.value = null;
    for (const e of S.myEvents.value) await S.deleteMyEvent(e.id);
  });

  it('저장을 마치면 저장함으로 알리고, 게임으로 돌아와 같은 화면을 다시 읽어도 그대로다', async () => {
    const o = await setup();
    event('처음 보는 이벤트 하나', 'c1:event:s1');
    expect(o.last().unknownEvent).toEqual({ title: '처음 보는 이벤트 하나' });
    S.requestSaveEvent();
    await S.saveNewMyEvent(rec('처음 보는 이벤트 하나'));
    expect(o.last().event).toMatchObject({ title: '처음 보는 이벤트 하나', saved: true });
    event('처음 보는 이벤트 하나', 'c1:event:s2');
    expect(o.last().event).toMatchObject({ saved: true });
  });

  it('다른 이벤트를 지나 다시 만나면 보통의 내 기록이다', async () => {
    const o = await setup();
    event('처음 보는 이벤트 둘', 'c1:event:s3');
    S.requestSaveEvent();
    await S.saveNewMyEvent(rec('처음 보는 이벤트 둘'));
    event('전혀 다른 새 사건', 'c1:event:s4', ['사아자', '차카타']);
    expect(o.last().unknownEvent).toEqual({ title: '전혀 다른 새 사건' });
    event('처음 보는 이벤트 둘', 'c1:event:s5');
    expect(o.last().event).toMatchObject({ title: '처음 보는 이벤트 둘' });
    expect(o.last().event!.saved).toBeUndefined();
  });

  it('턴이 바뀐 뒤 다시 만나면 보통의 내 기록이다', async () => {
    const o = await setup();
    const hud = (dateText: string, turnsLeft: number, key: string) =>
      S.append(
        {
          kind: 'hud',
          dateText,
          turnsLeft,
          stats: [100, 90, 95, 80, 70],
          skillPt: 120,
          moodText: '보통',
          energy: 80,
        },
        key,
      );
    hud('주니어급 7월 전반', 59, 'c1:hud:s1');
    event('처음 보는 이벤트 넷', 'c1:event:s7');
    S.requestSaveEvent();
    await S.saveNewMyEvent(rec('처음 보는 이벤트 넷'));
    expect(o.last().event).toMatchObject({ saved: true });
    hud('주니어급 7월 후반', 58, 'c1:hud:s2');
    event('처음 보는 이벤트 넷', 'c1:event:s8');
    expect(o.last().event).toMatchObject({ title: '처음 보는 이벤트 넷' });
    expect(o.last().event!.saved).toBeUndefined();
  });

  it('취소하거나 저장에 실패하거나 기록을 지우면 못 찾은 이벤트로 남는다', async () => {
    const o = await setup();
    event('처음 보는 이벤트 셋', 'c1:event:s6');
    S.requestSaveEvent();
    S.closeSaveEvent();
    expect(o.last().unknownEvent).toEqual({ title: '처음 보는 이벤트 셋' });
    S.requestSaveEvent();
    // 저장소가 받지 않는 값: 저장 실패
    const bad = { ...rec('처음 보는 이벤트 셋'), owner: { kind: 'bogus', id: null } };
    const failed = await S.saveNewMyEvent(bad as never).then(
      () => false,
      () => true,
    );
    expect(failed).toBe(true);
    expect(o.last().unknownEvent).toEqual({ title: '처음 보는 이벤트 셋' });
    const saved = await S.saveNewMyEvent(rec('제목을 고쳐 저장'));
    expect(o.last().event).toMatchObject({ title: '제목을 고쳐 저장', saved: true });
    await S.deleteMyEvent(saved.id);
    expect(o.last().unknownEvent).toEqual({ title: '처음 보는 이벤트 셋' });
  });
});

describe('다른 우마무스메의 스킬 화면(D375)', () => {
  it('진행 중인 기록에 힌트와 배운 스킬을 적지 않고 알린다', async () => {
    const { buildSkillDictionary } = await import('@uma/domain/training');
    const D = (await import('./data.ts')) as unknown as Record<string, { value: unknown }>;
    const O = await import('./overlay-state.ts');
    D['skills']!.value = buildSkillDictionary([
      { id: '1', name: '남의 고유 스킬', cost: null },
      { id: '2', name: '나의 고유 스킬', cost: null },
      { id: '200762', name: '외장 탱크', cost: 180 },
    ]);
    D['catalog']!.value = {
      cards: [
        { id: 'other', skills: { unique: ['1'] } },
        { id: 'mine', skills: { unique: ['2'] } },
      ],
      card: () => undefined,
    };
    await S.startSession({ trainee: 'mine' });
    const src = { kind: 'video', label: 'v', frames: async function* () {}, stop: () => {} };
    await S.startLive(src as never);
    const o = pipelineOpts.at(-1)! as {
      onEvent(e: unknown): void;
      onFrame(i: unknown, s: unknown): void;
    };
    const look = (unique: string, visit: number) => {
      const key = (i: number) => `k${visit}:${i}`;
      const row = (i: number, name: string) => ({
        key: key(i),
        rect: [0, 0, 1, 1],
        name,
        sure: true,
      });
      o.onEvent({ type: 'screen', at: 0, kind: 'training-skills', profileId: 'p' });
      o.onEvent({
        type: 'training-skill-rows',
        at: 0,
        moving: false,
        rows: [row(0, unique), row(1, '외장 탱크')],
      });
      const line = { type: 'training-skill', at: 0, raw: [] };
      o.onEvent({ ...line, key: key(0), name: unique, hintLv: null, cost: null, acquired: true });
      o.onEvent({ ...line, key: key(1), name: '외장 탱크', hintLv: 3, cost: 126 });
      o.onFrame({ kind: 'training-skills', area: {} }, { processed: 1 });
    };
    look('남의 고유 스킬', 1);
    expect(S.activeLog.value.filter((e) => e.kind === 'skill-seen')).toEqual([]);
    expect(O.troubleNow.value).toBe('other');
    // 배운 것도 적지 않는다(확인·완료 창은 'other' 화면이다)
    o.onEvent({ type: 'screen', at: 0, kind: 'other', profileId: null });
    const bought = { type: 'training-skill', at: 0, raw: [], hintLv: null, cost: null };
    o.onEvent({ ...bought, key: 'learned1:0', name: '외장 탱크', acquired: true });
    expect(S.state.value.acquired).toEqual({});
    // 다시 이 육성마의 화면이면 적는다
    o.onEvent({
      type: 'training-hud',
      at: 0,
      key: 'h1',
      dateText: '클래식급 7월 전반',
      turnsLeft: 3,
      stats: [400, 300, 300, 200, 300],
      skillPt: 200,
      moodText: '보통',
      energy: 60,
    });
    expect(O.troubleNow.value).toBeNull();
    look('나의 고유 스킬', 2);
    expect(S.state.value.hints['200762']?.hintLv).toBe(3);
    // 스킬을 사지 않고 돌아오면 값이 그대로라 HUD 사건이 오지 않는다(D406)
    const main = () => o.onEvent({ type: 'screen', at: 0, kind: 'training-hud', profileId: 'p' });
    const seen = () => S.activeLog.value.filter((e) => e.kind === 'skill-seen').length;
    const mine = seen();
    main();
    look('남의 고유 스킬', 3);
    expect(seen()).toBe(mine);
    expect(O.troubleNow.value).toBe('other');
    // 그 화면의 스킬 Pt도 이 육성의 것이 아니다(B13)
    const pt = (skillPt: number) => {
      o.onEvent({ type: 'training-skill-rows', at: 0, moving: false, rows: [], skillPt });
      o.onFrame({ kind: 'training-skills', area: {} }, { processed: 1 });
    };
    pt(200);
    pt(5);
    o.onEvent({ ...bought, key: 'learned2:0', name: '외장 탱크', acquired: true });
    pt(5);
    expect(S.state.value.turns.at(-1)!.skillPt).toBe(200);
    // 확인 창은 메인이 아니다: 아직 풀지 않는다
    o.onEvent({ type: 'screen', at: 0, kind: 'other', profileId: null });
    expect(O.troubleNow.value).toBe('other');
    main();
    expect(O.troubleNow.value).toBeNull();
    look('나의 고유 스킬', 4);
    expect(seen()).toBeGreaterThan(mine);
    S.stopLive();
    D['skills']!.value = null;
    D['catalog']!.value = null;
  });
});

describe('다시 연결했을 때 다른 육성을 옛 기록에 섞지 않는다(TRN-18)', () => {
  const OLD = [420, 330, 380, 260, 300];
  /** 옛 기록보다 뒤 턴인데 두 스탯이 낮다 */
  const OTHER = [610, 280, 520, 240, 450];
  const LATER = [700, 520, 640, 350, 480];
  const APRIL = '클래식급 8월 전반';
  let clock = Date.now();
  const connect = async () => {
    clock = Date.now();
    await S.startLive({
      kind: 'video',
      label: 'v',
      frames: async function* () {},
      stop: () => {},
    } as never);
    const o = pipelineOpts.at(-1)!;
    const onEvent = o.onEvent as (e: unknown) => void;
    const onFrame = o.onFrame as (info: unknown, stats: unknown) => void;
    return {
      hud: (
        key: string,
        dateText: string | null,
        stats: (number | null)[],
        waiting: number[] = [],
      ) =>
        onEvent({
          type: 'training-hud',
          at: 0,
          key,
          dateText,
          turnsLeft: 8,
          stats,
          skillPt: 300,
          moodText: null,
          energy: 80,
          agree: { stats: stats.map((_, i) => (waiting.includes(i) ? 0 : 2)), skillPt: 2 },
        }),
      event: (key: string, title: string) =>
        onEvent({ type: 'training-event', at: 0, key, title, choices: ['가', '나'] }),
      /** director = 그 훈련에 있던 이사장의 게이지 */
      press: (selected: string, director?: readonly [bond: number, band: string]) =>
        onEvent({
          type: 'training-menu',
          at: 0,
          key: `menu-${selected}`,
          selected,
          gains: [20, 0, 9, 0, 0],
          skillPt: 5,
          failRate: 0,
          ...(director && {
            partners: [
              { type: 'none', npc: 'director', bond: director[0], band: director[1], hint: null },
            ],
          }),
        }),
      start: (key: string) =>
        onEvent({
          type: 'training-start',
          at: 0,
          key,
          trainee: [{ id: '107702', score: 0.85, count: 40 }],
          supports: [[], [], [], [], [], []],
          parents: [[], []],
        }),
      special: () =>
        onEvent({
          type: 'training-special',
          at: 0,
          key: 'special',
          gains: [30, 0, 0, 0, 0],
          skillPt: 20,
          buildPt: null,
        }),
      stay: (ms: number) => {
        for (const step of [0, ms]) {
          clock += step;
          const t = vi.spyOn(Date, 'now').mockReturnValue(clock);
          onFrame(
            { kind: 'training-hud', area: { x: 0, y: 0, width: 720, height: 1148 } },
            { processed: 1 },
          );
          t.mockRestore();
        }
      },
    };
  };
  const turns = () => S.state.value.turns.map((t) => t.turn);
  const titles = () => S.activeLog.value.flatMap((e) => (e.kind === 'event' ? [e.title] : []));
  /** 주니어 10월 후반(20턴)까지 하고 끊은 기록 */
  const begin = async () => {
    await S.startSession({ trainee: '100101' });
    const c = await connect();
    c.hud('h1', '주니어급 10월 후반', OLD);
    c.event('e1', '앞 육성의 이벤트');
    c.press('wit');
    c.stay(0);
    S.stopLive();
    return { first: S.activeId.value!, log: S.activeLog.value };
  };

  it.each([
    ['끊었다 연결', async () => {}],
    [
      '앱 재시작',
      async (first: string) => {
        await S.closeSession();
        await S.openSession(first);
      },
    ],
  ])('%s: 스탯 둘이 함께 줄었으면 그사이에 읽은 것까지 새 기록에 적는다', async (_, away) => {
    const { first, log } = await begin();
    await away(first);
    const c = await connect();
    // 턴을 읽기 전에 이벤트와 훈련을 먼저 읽었다
    c.event('e1', '새 육성의 이벤트');
    c.press('speed');
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    expect(S.activeId.value).not.toBe(first);
    expect(S.rolledFrom.value).toBe(first);
    expect(titles()).toEqual(['새 육성의 이벤트']);
    expect(S.state.value.menus[39]!.map((r) => r.selected)).toEqual(['speed']);
    expect(S.state.value.deck.trainee).toBeNull();
    const second = S.activeId.value!;
    // 이어서 읽어도 다시 갈라지지 않는다
    c.hud('h2', '클래식급 8월 후반', [630, 290, 540, 250, 460]);
    expect(turns()).toEqual([39, 40]);

    await S.openSession(first);
    expect(S.activeLog.value).toEqual(log);
    await S.openSession(second);
    S.stopLive();
  });

  it('[되돌리기]: 갈라진 뒤에 읽은 것도 모두 앞 기록에 붙고, 다시 갈라지지 않는다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.event('e1', '이어서 읽은 이벤트');
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    c.event('e2', '그다음 이벤트');
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(titles()).toEqual(['앞 육성의 이벤트', '이어서 읽은 이벤트', '그다음 이벤트']);
    expect(turns()).toEqual([20, 39]);
    c.hud('h2', '클래식급 8월 후반', OTHER);
    c.stay(3000);
    expect(S.activeId.value).toBe(first);
    expect(turns()).toEqual([20, 39, 40]);
    await S.closeSession();
    await S.openSession(first);
    expect(turns()).toEqual([20, 39, 40]);
    S.stopLive();
  });

  it('같은 육성이면 기다리지 않고 그대로 이어 적는다. 한 칸만 준 것은 잘못 읽은 것이다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.press('speed');
    c.hud('h1', '주니어급 11월 전반', [440, 330, 389, 26, 300]);
    expect(turns()).toEqual([20, 21]);
    c.hud('h2', '주니어급 11월 후반', [450, 330, 389, 260, 310]);
    expect(turns()).toEqual([20, 21, 22]);
    expect(S.activeId.value).toBe(first);
    expect(S.rolledFrom.value).toBeNull();
    S.stopLive();
  });

  it('턴을 못 읽었거나 값을 확인하지 못했으면 적지 않고 기다린다', async () => {
    const { first, log } = await begin();
    const c = await connect();
    c.hud('h1', null, OTHER);
    c.hud('h1', APRIL, OTHER, [1, 3]);
    expect(S.activeId.value).toBe(first);
    expect(S.activeLog.value).toEqual(log);
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    S.stopLive();
  });

  it('줄지 않아 이어 적었어도, 다른 육성인 것을 알면 다시 연결한 때부터 옮긴다', async () => {
    const { first, log } = await begin();
    const c = await connect();
    c.hud('h1', APRIL, LATER);
    c.press('speed');
    c.stay(0);
    c.event('e1', '새 육성의 이벤트');
    expect(S.activeId.value).toBe(first);
    S.splitResumed();
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(S.rolledFrom.value).toBe(first));
    expect(turns()).toEqual([39]);
    expect(titles()).toEqual(['새 육성의 이벤트']);
    expect(S.state.value.menus[39]).toHaveLength(1);
    // 한 번뿐이다
    const second = S.activeId.value;
    S.splitResumed();
    expect(S.activeId.value).toBe(second);
    await S.openSession(first);
    expect(S.activeLog.value).toEqual(log);
    S.stopLive();
  });

  it('다 읽기 전에 끝내거나 다시 멈췄다 이어도 제자리에 남는다', async () => {
    const { first, log } = await begin();
    const c = await connect();
    c.event('e1', '새 육성의 이벤트');
    // 견주기 전에 멈췄다 잇기
    S.pauseLive(true);
    S.pauseLive(false);
    // 세 칸만 읽었고 하나만 줄었다: 아직 모른다
    c.hud('h1', APRIL, [610, 280, 520, null, null]);
    expect(S.activeId.value).toBe(first);
    c.press('speed');
    c.stay(0);
    c.hud('h2', '클래식급 8월 후반', OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toEqual([39, 40]));
    expect(titles()).toEqual(['새 육성의 이벤트']);
    // 앞 턴에 누른 훈련은 앞 턴의 것이다
    expect(Object.keys(S.state.value.menus)).toEqual(['39']);
    await S.openSession(first);
    expect(S.activeLog.value).toEqual(log);
    S.stopLive();
  });

  it('다시 연결하고 바로 끝낸 기록은 끝난 채로 남고, 다음 육성은 새로 시작한다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.event('e1', '앞 육성의 마지막 이벤트');
    S.endSession();
    c.hud('h1', '주니어급 데뷔 이전', [90, 80, 85, 70, 80]);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toHaveLength(1));
    expect(S.state.value.ended).toBe(false);
    expect(titles()).toEqual([]);
    await S.openSession(first);
    expect(S.state.value.ended).toBe(true);
    expect(titles()).toEqual(['앞 육성의 이벤트', '앞 육성의 마지막 이벤트']);
    S.stopLive();
  });

  it('같은 턴의 같은 훈련에서 본 이사장의 게이지도 다시 연결한 뒤의 것만, 읽은 차례 그대로 옮긴다', async () => {
    const { directorBond } = await import('@uma/domain/training-advice');
    const [green, blue] = [[64, 'green'] as const, [40, 'blue'] as const];
    const OCT = '주니어급 10월 후반';
    const bond = () => directorBond(S.state.value.menus);
    const seen = () => S.state.value.menus[20]!.find((r) => r.selected === 'speed')?.director;
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    let c = await connect();
    c.hud('h1', OCT, OLD);
    c.press('speed', green);
    c.stay(0);
    expect(bond()).toBe('met');
    S.stopLive();
    c = await connect();
    c.hud('h1', OCT, OLD);
    for (const gauge of [green, blue, green]) {
      c.press('speed', gauge);
      c.stay(0);
    }
    expect(bond()).toBeNull();
    S.splitResumed();
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(seen()?.map((g) => g.bond)).toEqual([64, 40, 64]));
    expect(bond()).toBeNull();
    const second = S.activeId.value!;
    await S.openSession(first);
    expect(seen()?.map((g) => g.bond)).toEqual([64]);
    expect(bond()).toBe('met');
    await S.openSession(second);
    expect(bond()).toBeNull();
    S.stopLive();
  });

  it('멈췄다 이은 뒤 같은 화면(key)으로 온 것도 새 기록으로 옮긴다', async () => {
    const OCT = '주니어급 10월 후반';
    const seen = () => S.state.value.menus[20]?.find((r) => r.selected === 'speed')?.director;
    const bonds = () => seen()?.map((g) => g.bond);
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const c = await connect();
    c.hud('h1', OCT, OLD);
    c.event('e1', '앞 육성의 이벤트');
    c.press('speed', [64, 'green']);
    c.stay(0);
    const log = S.activeLog.value;
    S.pauseLive(true);
    S.pauseLive(false);
    // 한 칸만 올랐고, 한 칸은 가려져 앞 육성의 값이 그대로 온다
    c.hud('h1', OCT, [421, ...OLD.slice(1)], [4]);
    c.event('e1', '새 육성의 이벤트');
    for (const gauge of [
      [64, 'green'],
      [40, 'blue'],
      [64, 'green'],
    ] as const) {
      c.press('speed', gauge);
      c.stay(0);
    }
    expect(S.activeId.value).toBe(first);
    S.splitResumed();
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(bonds()).toEqual([64, 40, 64]));
    expect(turns()).toEqual([20]);
    expect(S.state.value.turns[0]!.stats).toEqual([421, ...OLD.slice(1, 4), null]);
    expect(titles()).toEqual(['새 육성의 이벤트']);
    const second = S.activeId.value!;
    await S.openSession(first);
    expect(S.activeLog.value).toEqual(log);
    expect(bonds()).toEqual([64]);
    await S.openSession(second);
    expect(turns()).toEqual([20]);
    expect(bonds()).toEqual([64, 40, 64]);
    S.stopLive();
  });

  it('멈췄다 이은 뒤 같은 화면(key)으로 온 것도 [되돌리기]하면 앞 기록에 붙는다', async () => {
    const OCT = '주니어급 10월 후반';
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    const c = await connect();
    c.hud('h1', OCT, OLD);
    S.pauseLive(true);
    S.pauseLive(false);
    c.hud('h1', OCT, [421, ...OLD.slice(1)], [4]);
    S.splitResumed();
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toEqual([20]));
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(S.state.value.turns.map((t) => [t.turn, t.stats])).toEqual([
      [20, [421, ...OLD.slice(1)]],
    ]);
    S.stopLive();
  });

  it('다시 연결한 뒤에 본 게이지가 앞과 같아도 옮긴다. [되돌리기]하면 모두 앞 기록에 붙는다', async () => {
    const { directorBond } = await import('@uma/domain/training-advice');
    const OCT = '주니어급 10월 후반';
    const bond = () => directorBond(S.state.value.menus);
    await S.startSession({ trainee: '100101' });
    const first = S.activeId.value!;
    let c = await connect();
    c.hud('h1', OCT, OLD);
    c.press('speed', [64, 'green']);
    c.stay(0);
    S.stopLive();
    c = await connect();
    c.hud('h1', OCT, OLD);
    c.press('speed', [64, 'green']);
    c.stay(0);
    S.splitResumed();
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(bond()).toBe('met'));
    c.press('speed', [40, 'blue']);
    c.stay(0);
    expect(bond()).toBeNull();
    await S.undoRollover();
    expect(S.activeId.value).toBe(first);
    expect(bond()).toBeNull();
    S.stopLive();
  });

  it('시작 화면을 본 뒤면 그 뒤에 읽은 것만 옮긴다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.event('e1', '앞 육성의 마지막 이벤트');
    c.start('d1');
    c.event('e2', '새 육성의 이벤트');
    // 시기를 못 읽었다: 아직 적지 않는다
    c.hud('h1', null, OTHER);
    expect(turns()).toEqual([20]);
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    expect(titles()).toEqual(['새 육성의 이벤트']);
    await S.openSession(first);
    expect(titles()).toEqual(['앞 육성의 이벤트', '앞 육성의 마지막 이벤트']);
    S.stopLive();
  });

  it('다시 연결한 뒤 고친 턴으로 견준다. 고친 것은 앞 기록에 남는다', async () => {
    const { first } = await begin();
    const c = await connect();
    S.setTurn(20, [420, 230, 280, 260, 300]);
    c.hud('h1', '주니어급 11월 전반', [440, 235, 290, 260, 300]);
    expect(S.activeId.value).toBe(first);
    expect(turns()).toEqual([20, 21]);
    S.stopLive();
  });

  it('같은 기록을 다시 열어도 앞 기록 전체를 옮기지 않는다', async () => {
    const { first, log } = await begin();
    const c = await connect();
    await S.openSession(first);
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    expect(titles()).toEqual([]);
    await S.openSession(first);
    expect(S.activeLog.value).toEqual(log);
    S.stopLive();
  });

  it('시기를 늦게 읽어도 누른 훈련과 섬 특훈이 새 기록의 턴에 남는다', async () => {
    const advice = await import('./advice/menu-reads.ts');
    const { first } = await begin();
    const c = await connect();
    c.press('speed');
    c.special();
    c.hud('h1', null, OTHER);
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(S.state.value.menus[39]).toHaveLength(1));
    expect(advice.specialGains.value).toMatchObject({ turn: 39, gains: [30, 0, 0, 0, 0] });
    S.stopLive();
  });

  it('[되돌리기]: 같은 턴에 눌러 본 훈련을 지우지 않고, 되돌리는 사이에 읽은 것도 붙인다', async () => {
    await begin();
    const c = await connect();
    // 잘못 읽어 갈라졌다
    c.hud('h1', '주니어급 10월 후반', [420, 230, 280, 260, 300]);
    c.stay(3000);
    await vi.waitFor(() => expect(S.rolledFrom.value).not.toBeNull());
    c.press('speed');
    c.stay(0);
    const undone = S.undoRollover();
    c.event('e3', '되돌리는 사이의 이벤트');
    await undone;
    expect(S.state.value.menus[20]!.map((r) => r.selected)).toEqual(['wit', 'speed']);
    expect(titles()).toEqual(['앞 육성의 이벤트', '되돌리는 사이의 이벤트']);
    S.stopLive();
  });

  it('멈췄다 이은 뒤 패널이 칸을 가려도 같은 육성은 그대로 이어 적는다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.hud('h1', '주니어급 11월 전반', [440, 330, 389, 260, 300]);
    S.pauseLive(true);
    S.pauseLive(false);
    // 가린 칸은 앞에 낸 값 그대로 온다
    c.hud('h2', '주니어급 11월 후반', [450, 330, 389, 260, 300], [2, 3, 4]);
    expect(turns()).toEqual([20, 21, 22]);
    expect(S.activeId.value).toBe(first);
    S.stopLive();
  });

  it('끝까지 견주지 못한 채 다음 육성이 시작되면, 이어 적은 턴은 앞 기록에 남는다', async () => {
    const { first } = await begin();
    const c = await connect();
    c.hud('h1', APRIL, [610, 340, 520, null, null]);
    c.hud('h2', '클래식급 8월 후반', [630, 345, 540, null, null]);
    c.event('e1', '앞 육성의 마지막 이벤트');
    c.hud('h3', '주니어급 데뷔 이전', [90, 80, 85, 70, 80]);
    c.stay(3000);
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(first));
    await vi.waitFor(() => expect(turns()).toHaveLength(1));
    expect(titles()).toEqual([]);
    await S.openSession(first);
    expect(turns()).toEqual([20, 39, 40]);
    S.stopLive();
  });

  it('다시 연결한 뒤 앞 기록의 것을 고친 것은 앞 기록에 남는다', async () => {
    const { first } = await begin();
    const key = S.activeLog.value.find((e) => e.kind === 'event')!.key;
    const c = await connect();
    S.rejectEntry(key);
    c.hud('h1', APRIL, OTHER);
    c.stay(3000);
    await vi.waitFor(() => expect(turns()).toEqual([39]));
    expect(S.activeLog.value.some((e) => e.kind === 'reject')).toBe(false);
    await S.openSession(first);
    expect(S.activeLog.value.some((e) => e.kind === 'reject')).toBe(true);
    S.stopLive();
  });
});

describe('구입장이 읽는 스냅숏(B19)', () => {
  const hud = (skillPt: number, at: number) =>
    S.append(
      {
        kind: 'hud',
        dateText: '클래식급 4월 전반',
        turnsLeft: 12,
        stats: [300, 200, 250, 150, 220],
        skillPt,
        moodText: null,
        energy: 80,
        agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 },
      },
      'b19:h1',
      at,
    );
  const ask = () => intents.send('training.getBudgetSnapshot', {});
  let off = () => {};
  beforeAll(async () => {
    const data = await import('./data.ts');
    // 이름을 맞추지 않는 시험이라 빈 사전이면 된다
    data.tiers.value = { byId: () => undefined, lower: () => [], family: () => [] } as never;
    data.skills.value = { byId: () => undefined, match: () => null } as never;
    off = intents.register('training', {
      'training.getBudgetSnapshot': feature.intents!['training.getBudgetSnapshot']!,
    });
  });
  afterAll(async () => {
    off();
    const data = await import('./data.ts');
    data.tiers.value = null;
    data.skills.value = null;
  });

  it('내용이 바뀌면 revision이, 다른 기록을 열면 generation이 커진다', async () => {
    await S.startSession({});
    hud(305, 1000);
    const a = await ask();
    expect(a).toMatchObject({
      version: 1,
      activeId: S.activeId.value,
      ptState: 'confirmed',
      points: 305,
      observedAt: 1000,
    });
    expect(await ask()).toEqual(a);
    hud(145, 2000);
    const b = await ask();
    expect(b).toMatchObject({ points: 145, generation: a.generation });
    expect(b.revision).toBeGreaterThan(a.revision);
    await S.startSession({});
    const c = await ask();
    expect(c.generation).toBeGreaterThan(b.generation);
    expect(c).toMatchObject({ ptState: 'pending', points: null });
    await S.closeSession();
    expect(await ask()).toMatchObject({ activeId: null, ptState: 'unlinked', points: null });
  });

  it('배운 뒤 Pt를 다시 읽기 전에는 늦은 값이고, 구입장에도 보내지 않는다', async () => {
    const got: { points?: number }[] = [];
    const stop = intents.register('skill-budget', {
      'skillBudget.importCandidates': async (p) => {
        got.push(p);
        return { added: 0, updated: 0, unknown: [] };
      },
    });
    await S.startSession({});
    hud(0, 1000);
    // 힌트 없이 Pt만 있어도 보낸다. 0도 값이다
    await S.sendToBudget(false);
    const from = () =>
      ask().then(({ activeId, generation, revision }) => ({ activeId, generation, revision }));
    expect(got).toEqual([{ hints: [], mode: 'merge', open: false, points: 0, from: await from() }]);
    hud(305, 2000);
    S.append(
      { kind: 'skill-seen', name: '외장 탱크', hintLv: null, cost: null, acquired: true },
      'b19:learned1:0',
      3000,
    );
    expect(await ask()).toMatchObject({ ptState: 'stale', points: 305 });
    // 보낼 힌트가 없어도 구입장이 지금 육성으로 바꿔 보게 한다
    await S.sendToBudget(false);
    expect(got[1]).toEqual({ hints: [], mode: 'merge', open: false, from: await from() });
    stop();
  });

  it('배운 직후 앱을 다시 켜도 늦은 값이고, 새로 읽으면 지금 값이다', async () => {
    const { sessionsStore } = await import('./store.ts');
    const log = [
      {
        kind: 'hud',
        dateText: '클래식급 4월 전반',
        turnsLeft: 12,
        stats: [300, 200, 250, 150, 220],
        skillPt: 305,
        moodText: null,
        energy: 80,
        agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 },
        key: 'b19:h1',
        seq: 1,
        at: 1000,
      },
      {
        kind: 'skill-seen',
        name: '외장 탱크',
        hintLv: null,
        cost: null,
        acquired: true,
        key: 'b19:learned1:0',
        seq: 2,
        at: 3000,
      },
    ] as never;
    // 이 모듈이 본 적 없는 기록을 여는 것은 앱을 다시 켠 것과 같다
    await getStorage()
      .keyed(sessionsStore)
      .put('trn-restart', {
        id: 'trn-restart',
        createdAt: '2027-01-02T00:00:00.000Z',
        updatedAt: '2027-01-02T00:00:00.000Z',
        log,
        summary: { trainee: null, supports: [], lastTurn: 31, stats: [], hints: 0, ended: false },
      });
    await S.openSession('trn-restart');
    expect(S.ptSpent.value).toBe(true);
    expect(await ask()).toMatchObject({ ptState: 'stale', points: 305 });
    hud(145, 4000);
    expect(await ask()).toMatchObject({ ptState: 'confirmed', points: 145 });
  });
});
