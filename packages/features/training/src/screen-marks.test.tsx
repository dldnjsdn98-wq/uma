// @vitest-environment jsdom
/** 추천을 게임 화면 위에 보이기(T26): 버블과 늘 같은지, 테두리와 한 줄이 함께 뜨지 않는지, 옛 자리에 남지 않는지 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type * as CaptureNs from '@uma/capture';
import type * as ShellNs from '@uma/feature-shell/selectors';
import {
  buildEventIndex,
  buildSkillDictionary,
  entryFromRecognition,
  latestTurn,
} from '@uma/domain/training';
import type { BubbleLine, OverlayOutline, Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import type { TrainingEventsFile } from '@uma/schema/data';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type { AdviceSpots } from './advice/on-screen.ts';
import type * as MenuNs from './advice/menu-reads.ts';
import type * as OnScreenNs from './advice/on-screen-state.ts';
import type * as SpotsNs from './advice/spots.ts';
import { cover, eventHeld, stalled, watchFrame } from './frame-watch.ts';
import { m } from './messages.ts';
import type { OverlaySnapshot } from './overlay-model.ts';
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
    loadFailed: signal({ base: false, events: false }),
    races: signal([]),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: () => undefined, support: () => undefined, supportName: () => undefined },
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
vi.mock('@uma/feature-shell/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  const real = await orig<typeof ShellNs>();
  return { ...real, appSettings: signal({ ...real.appSettings.value, showPreview: true }) };
});

/** 안드로이드가 그려 둔 것 */
const native = {
  outlines: [] as readonly OverlayOutline[],
  line: null as BubbleLine | null,
  /** 받은 한 줄 모두 */
  lines: [] as (BubbleLine | null)[],
  canDraw: true,
  /** 지우기도 실패함 */
  stuck: false,
  /** 테두리와 한 줄이 함께 떠 있던 적이 있는지 */
  both: false,
  lost: () => {},
  bubble: (_open: boolean) => {},
};
const look = () => (native.both ||= native.outlines.length > 0 && !!native.line);
let bubble: OverlaySnapshot | null = null;
const overlay = {
  onState: (cb: (s: unknown) => void) => {
    native.bubble = (open) => {
      if (!open) native.line = null;
      cb({ open, clickThrough: false });
    };
    native.bubble(true);
    return () => {};
  },
  publish: (_: string, d: OverlaySnapshot) => void (bubble = d),
  setOutlines: async (list: readonly OverlayOutline[]) => {
    if (native.stuck) return false;
    const ok = !list.length || native.canDraw;
    native.outlines = ok ? list : [];
    look();
    return ok;
  },
  setBubbleLine: async (line: BubbleLine | null) => {
    native.line = line;
    native.lines.push(line);
    look();
    return true;
  },
  onOutlinesLost: (cb: () => void) => {
    native.lost = cb;
    return () => {};
  },
};
const platform = {
  kind: 'android',
  capabilities: new Set(),
  has: () => false,
  info: { appVersion: '0', os: 'test' },
  overlay,
} as unknown as Platform;

let S: typeof StateNs;
let M: typeof MenuNs;
let P: typeof SpotsNs;
let O: typeof OnScreenNs;
const logs: string[] = [];

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform });
  await storage.register((await import('./index.ts')).default.storage!);
  S = await import('./state.ts');
  M = await import('./advice/menu-reads.ts');
  P = await import('./advice/spots.ts');
  O = await import('./advice/on-screen-state.ts');
  (await import('./overlay-state.ts')).wireOverlay();
  (await import('./screen-marks.ts')).wireScreenMarks();
});

const readHud = (x: object = {}) =>
  S.append(
    {
      kind: 'hud',
      dateText: '클래식급 4월 전반',
      turnsLeft: 8,
      stats: [600, 500, 550, 300, 400],
      skillPt: 100,
      moodText: '양호',
      energy: 80,
      ...x,
    },
    `${S.live.value!.conn}:hud:1`,
  );
/** 근성에 우정 훈련이 떠 추천이 근성이 된다 */
const pressGuts = () =>
  M.noteTrainingMenu(
    {
      selected: 'guts',
      gains: [0, 0, 5, 20, 0],
      skillPt: 3,
      failRate: 0,
      partners: [{ type: 'guts', bond: 100, band: 'orange', hint: false, friendship: true }],
    } as unknown as Parameters<typeof M.noteTrainingMenu>[0],
    latestTurn(S.state.value)!.turn,
  );
const box = (n: number): AdviceSpots['spots'][number] => ({
  rect: [n / 10, 0.8, 0.1, 0.1],
  tag: [n / 10, 0.78, 0.1, 0.02],
});
const spots = (
  screen: AdviceSpots['screen'],
  n: number,
  key = 'k',
  kind: Parameters<typeof P.onSpots>[2] = S.screenKind.value,
) =>
  P.onSpots(
    { key, screen, spots: Array.from({ length: n }, (_, i) => box(i)), avoid: [] },
    S.live.value!.conn,
    kind,
  );
const BUTTONS: NonNullable<AdviceSpots['soft']> = [[0.1, 0.8, 0.2, 0.1]];
/** 메뉴도 선택지도 없는 프레임 하나. soft = 육성 메인의 단추를 보았음 */
const frame = (
  kind: 'training-hud' | 'training-skills' | 'other',
  soft = false,
  on: 'hud' | null = null,
) => {
  S.screenKind.value = kind;
  P.onSpots(
    { key: 'k', screen: null, spots: [], avoid: [], ...(soft ? { soft: BUTTONS } : {}) },
    S.live.value!.conn,
    kind,
  );
  watchFrame(kind, on);
  P.watchLeft(kind, !!on, latestTurn(S.state.value)?.turn ?? null);
};
/** 네이티브의 답까지 기다린다 */
const settle = () => vi.advanceTimersByTimeAsync(10);
/** 지금 화면 위의 것: 테두리의 왼쪽 자리(0~)와 표시, 또는 한 줄 */
const seen = async () => {
  await settle();
  const [o] = native.outlines;
  return o ? `${Math.round(o.rect.x * 10)} ${o.label}` : (native.line?.text ?? null);
};
const bubblePick = () => bubble?.advice?.find((a) => a.role === 'pick')?.title;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'info').mockImplementation((x: string) => void logs.push(x));
  native.canDraw = true;
  native.both = false;
  await S.startSession({ trainee: '109701' });
  await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
  readHud();
  S.screenKind.value = 'training-hud';
  watchFrame('training-hud', null);
  P.watchLeft('training-hud', false, latestTurn(S.state.value)!.turn);
});
afterEach(async () => {
  expect(native.both).toBe(false);
  cleanup();
  cover.value = null;
  stalled.value = false;
  eventHeld.value = false;
  await S.settings.update(({ advice: _a, adviceOff: _o, adviceOnScreen: _s, ...rest }) => rest);
  S.stopLive();
  expect(await seen()).toBeNull();
  for (const r of [...S.records.value]) await S.removeSession(r.id);
  vi.useRealTimers();
});

describe('추천을 게임 화면 위에 보이기(T26)', () => {
  it('훈련이 아닌 추천은 버블 카드의 제목과 같은 말로 한 줄이다. 없으면 없다', async () => {
    expect(await seen()).toBeNull();
    readHud({ energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    expect(bubblePick()).toBe('휴식');
    spots('menu', 5); // 메뉴에서도 휴식에는 두를 단추가 없다
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
  });

  it('켜진 양호실은 추천이 없으면 대안이라고 적고, 있으면 까닭 뒤에 붙인다(T31)', async () => {
    readHud({ infirmary: true });
    expect(await seen()).toBe('대안: 양호실, 상태 이상');
    expect(native.line?.detail).toBe(m.advice.infirmary.lit);
    readHud({ infirmary: true, energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%, 양호실도 켜짐');
    readHud({ infirmary: false, energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
  });

  it('같은 추천이면 체력이 조금 다르게 읽혀도 글을 바꾸지 않는다. 많이 다르면 바꾼다', async () => {
    readHud({ energy: 35 });
    expect(await seen()).toBe('추천: 휴식, 체력 35%');
    native.lines = [];
    for (const energy of [36, 34, 37]) {
      readHud({ energy });
      expect(await seen()).toBe('추천: 휴식, 체력 35%');
    }
    // 둘째 줄의 체력도 한 줄과 같은 값이다
    expect(native.line?.detail).toContain('체력 35%');
    expect(native.lines).toEqual([]);
    readHud({ energy: 48 });
    expect(await seen()).toBe('추천: 휴식, 체력 48%');
    expect(native.line?.detail).toContain('체력 48%');
  });

  it('훈련이 추천이면 메뉴에서는 그 단추에 두르고, 메뉴를 나오면 한 줄이다', async () => {
    pressGuts();
    expect(bubblePick()).toBe('근성');
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    frame('training-hud', true); // [돌아간다]
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
    spots('menu', 3); // 그 단추의 자리를 모른다
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
  });

  it('그리지 못하면 한 줄로 대신하고, 다시 보내 그려지면 한 줄을 지운다', async () => {
    native.canDraw = false;
    pressGuts();
    spots('menu', 5);
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
    native.canDraw = true;
    // 네이티브는 그린 것과 한 줄이 스치듯 겹칠 수 있다: 답을 받아야 한 줄을 지운다
    await vi.advanceTimersByTimeAsync(600);
    expect(await seen()).toBe('3 추천');
    expect(native.line).toBeNull();
    native.both = false;
  });

  it('테두리를 지우지 못하면 지워질 때까지 한 줄을 보이지 않는다', async () => {
    pressGuts();
    spots('menu', 5);
    await settle();
    native.stuck = true;
    frame('training-hud', true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(native.line).toBeNull();
    native.stuck = false;
    await vi.advanceTimersByTimeAsync(400);
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
  });

  it('네이티브가 스스로 지웠다가 다시 그릴 수 있게 되면 다시 보낸다(D67)', async () => {
    pressGuts();
    spots('menu', 5);
    await settle();
    native.outlines = [];
    native.lost();
    expect(await seen()).toBe('3 추천');
  });

  it('턴이 지나면 옛 추천이 남지 않는다', async () => {
    pressGuts();
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    for (let i = 0; i < 3; i++) watchFrame('training-hud', null);
    readHud({ dateText: '클래식급 4월 후반', turnsLeft: 7 });
    watchFrame('training-hud', null);
    expect(bubblePick()).toBeUndefined();
    expect(await seen()).toBeNull();
  });

  it('멈추면 지우고, 다시 시작해도 새 자리가 오기 전에는 옛 자리에 두르지 않는다', async () => {
    pressGuts();
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    S.pauseLive(true);
    expect(await seen()).toBeNull();
    S.pauseLive(false);
    readHud();
    watchFrame('training-hud', null);
    pressGuts();
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
  });

  it('다른 훈련을 고르는 동안 자리를 잠깐 잃어도 한 줄로 바뀌지 않는다', async () => {
    pressGuts();
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    native.lines = [];
    spots(null, 0);
    expect(await seen()).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    spots(null, 0); // 피할 자리만 바뀌어 다시 와도 이어서 기다린다
    await vi.advanceTimersByTimeAsync(400);
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    await vi.advanceTimersByTimeAsync(5000);
    expect(native.lines.filter((x) => x)).toEqual([]);
    // 메뉴를 나온 채 육성 화면이 이어지면, 메인의 단추를 모르는 배치여도 1.5초 뒤에는 한 줄이다. 프레임이 더 오지 않아도 된다
    frame('training-hud');
    await vi.advanceTimersByTimeAsync(1400);
    expect(native.line).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
  });

  it('추천이 바뀌었거나 테두리를 그리지 못했으면 기다리지 않는다', async () => {
    pressGuts();
    spots('menu', 5);
    expect(await seen()).toBe('3 추천');
    M.clearTrainingMenu();
    readHud({ energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    readHud();
    pressGuts();
    native.canDraw = false;
    spots(null, 0);
    spots('menu', 5);
    await settle();
    spots('menu', 3); // 그 단추만 가려졌다
    expect(await seen()).toBe('추천: 근성, 우정 훈련');
  });

  describe('방금 누른 훈련을 다시 권하지 않는다(D395)', () => {
    beforeEach(async () => {
      pressGuts();
      spots('menu', 5);
      expect(await seen()).toBe('3 추천');
      native.lines = [];
    });
    const quiet = () => native.lines.every((x) => !x);

    it('33턴: 위쪽 칸이 남은 채 메뉴가 사라지고, 그 뒤 못 알아보는 화면이 이어진다', async () => {
      frame('training-hud');
      await vi.advanceTimersByTimeAsync(381);
      for (let i = 0; i < 4; i++) {
        frame('other');
        await vi.advanceTimersByTimeAsync(400);
      }
      expect(quiet()).toBe(true);
    });

    it('39턴: 연출 뒤 결과 화면에 위쪽 칸이 다시 보여도, 새 턴이 될 때까지 조용하다', async () => {
      frame('training-hud');
      await vi.advanceTimersByTimeAsync(400);
      for (let i = 0; i < 3; i++) {
        frame('other');
        await vi.advanceTimersByTimeAsync(300);
      }
      frame('training-hud');
      await vi.advanceTimersByTimeAsync(5000);
      frame('training-hud');
      await settle();
      expect(quiet()).toBe(true);
      readHud({ dateText: '클래식급 4월 후반', turnsLeft: 7, energy: 30 });
      frame('training-hud', true);
      expect(await seen()).toBe('추천: 휴식, 체력 30%');
    });

    it('[돌아간다]로 메인에 오면 바로 한 줄이다. 스친 화면이 있었으면 메인이 이어진 뒤에', async () => {
      frame('training-hud', true);
      expect(await seen()).toBe('추천: 근성, 우정 훈련');
      spots('menu', 5);
      expect(await seen()).toBe('3 추천');
      frame('other');
      frame('training-hud', true);
      expect(await seen()).toBeNull();
      await vi.advanceTimersByTimeAsync(800);
      expect(await seen()).toBe('추천: 근성, 우정 훈련');
    });

    it('훈련 뒤의 이벤트가 끝나고 앞 턴의 값이 남은 화면에서도 조용하다', async () => {
      for (let i = 0; i < 2; i++) frame('other');
      spots('event', 2, 'e9', 'training-event');
      frame('training-hud');
      await vi.advanceTimersByTimeAsync(3000);
      expect(quiet()).toBe(true);
    });

    it('패널이 위쪽 칸을 덮었어도 메인으로 돌아오면 한 줄이고, 못 알아보게 되면 기다리지 않는다', async () => {
      frame('training-hud');
      frame('other', false, 'hud');
      await vi.advanceTimersByTimeAsync(2000);
      expect(quiet()).toBe(true);
      frame('training-hud', true, 'hud');
      expect(await seen()).toBe('추천: 근성, 우정 훈련');
    });

    it('단추를 모르는 배치에서 스킬 화면을 보고 와도 메인이 이어지면 한 줄이다', async () => {
      readHud({ energy: 30 });
      frame('training-hud');
      for (let i = 0; i < 3; i++) frame('training-skills');
      frame('training-hud');
      await vi.advanceTimersByTimeAsync(1500);
      expect(await seen()).toBe('추천: 휴식, 체력 30%');
    });

    it('다시 메뉴를 열면 바로 두른다', async () => {
      frame('other');
      frame('other');
      spots('menu', 5);
      expect(await seen()).toBe('3 추천');
    });
  });

  it('20턴: 메인에서 확인 창의 [OK]를 누른 뒤 잠깐 보이는 메인에서는 다시 권하지 않는다', async () => {
    readHud({ energy: 30 });
    frame('training-hud', true);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    for (let i = 0; i < 3; i++) frame('other');
    expect(await seen()).toBeNull();
    frame('training-hud', true);
    await vi.advanceTimersByTimeAsync(400);
    expect(await seen()).toBeNull();
    frame('other');
    // 취소하고 돌아왔으면 다시 보인다
    frame('training-hud', true);
    await vi.advanceTimersByTimeAsync(800);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
  });

  it('메인에서 쉰 뒤의 결과 화면이나 이벤트 뒤에도 다시 권하지 않는다. 메인의 단추가 이어져야 보인다', async () => {
    readHud({ energy: 30 });
    frame('training-hud', true);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    for (let i = 0; i < 3; i++) frame('other');
    frame('training-hud');
    await vi.advanceTimersByTimeAsync(5000);
    expect(await seen()).toBeNull();
    frame('training-hud', true);
    expect(await seen()).toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    // 못 알아본 화면이 짧게 지나고 바로 이벤트
    frame('other');
    S.screenKind.value = 'training-event';
    watchFrame('training-event', null);
    P.watchLeft('training-event', false, latestTurn(S.state.value)!.turn);
    frame('training-hud');
    await vi.advanceTimersByTimeAsync(5000);
    expect(await seen()).toBeNull();
  });

  it('눌러 볼 훈련이 둘 이상이면 눌러 보기를 앞에 둔다: 큰 글자에서 뒤가 잘린다', async () => {
    M.noteTrainingMenu(
      {
        selected: 'wit',
        gains: [0, 0, 0, 0, 5],
        skillPt: 3,
        failRate: 0,
        friendshipButtons: [true, false, false, true, false],
      },
      latestTurn(S.state.value)!.turn,
    );
    expect(bubblePick()).toBe('스피드, 근성 눌러 보기');
    expect(await seen()).toBe('추천: 눌러 보기 스피드, 근성');
  });

  it('못 알아보는 화면이 이어지면 지우고, 육성 메인으로 돌아오면 다시 보인다. 버블은 그대로다', async () => {
    const other = (n: number, on: 'hud' | null = null) => {
      S.screenKind.value = 'other';
      for (let i = 0; i < n; i++) watchFrame('other', on);
    };
    readHud({ energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    other(2); // 스친 것
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    other(1);
    expect(await seen()).toBeNull();
    expect(bubblePick()).toBe('휴식');
    S.screenKind.value = 'training-hud';
    watchFrame('training-hud', null);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    other(10, 'hud'); // 버블이나 패널이 덮었다
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
  });

  it('화면이 오지 않거나, [추천 보기]나 이 설정을 끄면 바로 지우고, 켜면 돌아온다', async () => {
    readHud({ energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    stalled.value = true;
    expect(await seen()).toBeNull();
    stalled.value = false;
    await O.setOnScreenOn(false);
    expect(await seen()).toBeNull();
    expect(bubblePick()).toBe('휴식');
    await O.setOnScreenOn(true);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    await S.settings.update((s) => ({ ...s, advice: false }));
    expect(await seen()).toBeNull();
  });

  it('버블을 닫았다 다시 띄우면 한 줄도 다시 보낸다', async () => {
    readHud({ energy: 30 });
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
    native.bubble(false);
    expect(await seen()).toBeNull();
    native.bubble(true);
    expect(await seen()).toBe('추천: 휴식, 체력 30%');
  });

  it('진단을 켜면 바뀔 때마다 한 줄 남긴다. 글자는 적지 않는다', async () => {
    logs.length = 0;
    pressGuts();
    await settle();
    spots('menu', 5);
    await settle();
    expect(logs.filter((x) => x.startsWith('UmaCapture onscreen'))).toEqual([
      'UmaCapture onscreen line=nospot pick=guts',
      'UmaCapture onscreen outline=menu:4 pick=guts',
    ]);
  });
});

describe('이벤트의 선택지에 두르기(T26)', () => {
  const TITLE = '비 오는 날의 산책길';
  const A = '함께 달려 보자';
  const B = '오늘은 푹 쉬자';
  const choice = (index: number, label: string, value: number) => ({
    index,
    label,
    kind: 'choice',
    outcomes: [{ when: null, rewards: [{ type: 'energy', value }], raw: [] }],
  });
  beforeEach(async () => {
    const data = await import('./data.ts');
    const event = { id: 'e1', nameKo: TITLE, step: null, condition: null, jpRef: null };
    const file = {
      items: [{ ...event, choices: [choice(0, A, -10), choice(1, B, 20)] }],
    } as unknown as TrainingEventsFile;
    data.skills.value = buildSkillDictionary([]);
    data.deckEvents.value = {
      key: 'k',
      index: buildEventIndex({ supports: [{ id: '30001', file }] }),
      attribution: '',
    } as never;
    S.screenKind.value = 'training-event';
    watchFrame('training-event', null);
  });
  afterEach(async () => {
    (await import('./data.ts')).deckEvents.value = null;
  });
  /** 인식기의 사건 그대로 */
  const open = (...choices: string[]) => openAs('e1', ...choices);
  const openAs = (id: string, ...choices: string[]) => {
    const { key, body } = entryFromRecognition({
      type: 'training-event',
      at: 0,
      key: id,
      title: TITLE,
      titleRaw: [TITLE],
      choices,
      votes: { title: 2, total: 2 },
      energy: 40,
    })!;
    S.append(body, `${S.live.value!.conn}:${key}`);
  };
  const front = () => bubble?.event?.choices[0];

  it('버블의 맨 앞 선택지를 화면에서 찾아 두른다. 화면의 순서가 달라도 글자를 따라간다', async () => {
    open(A, B);
    spots('event', 2, 'e1');
    expect(front()).toMatchObject({ label: B, advice: expect.any(String) as string });
    expect(await seen()).toBe('1 추천');
    open(B, A);
    expect(await seen()).toBe('0 추천');
  });

  it('덱에서 정한 선택지가 있으면 추천 대신 그것이고, 표시도 버블과 같다', async () => {
    S.editDeck({ supports: ['30001'] });
    S.append(
      {
        kind: 'plan-choices',
        choices: [{ cardId: '30001', eventId: 'e1', choiceIndex: 0, skillIds: [] }],
      },
      'p1',
    );
    open(A, B);
    spots('event', 2, 'e1');
    expect(front()).toMatchObject({ label: A, planned: expect.any(Object) as object });
    expect(await seen()).toBe(`0 ${m.planned.mark}`);
  });

  it('새 이벤트 화면이 떴는데 아직 읽지 못했으면 앞 이벤트의 선택지를 보이지 않는다', async () => {
    open(A, B);
    expect(await seen()).toBe(`추천: ${B}`);
    P.onEventScreen();
    // 시각을 넘긴다: 같은 때에 읽은 것은 지금 화면의 것으로 본다
    await vi.advanceTimersByTimeAsync(5);
    P.onEventScreen();
    expect(await seen()).toBeNull();
    open(A, B);
    expect(await seen()).toBe(`추천: ${B}`);
  });

  it('다른 이벤트의 자리면 두르지 않고 한 줄이고, 화면을 나오면 지운다', async () => {
    open(A, B);
    spots('event', 2, 'e0');
    expect(await seen()).toBe(`추천: ${B}`);
    spots('event', 2, 'e1');
    expect(await seen()).toBe('1 추천');
    spots(null, 0, 'e1');
    S.screenKind.value = 'other';
    for (let i = 0; i < 3; i++) watchFrame('other', null);
    expect(await seen()).toBeNull();
  });

  it('선택지를 눌러 단추가 사라지면 이벤트가 이어져도 다시 권하지 않는다', async () => {
    open(A, B);
    spots('event', 2, 'e1');
    expect(await seen()).toBe('1 추천');
    spots(null, 0, 'e1');
    expect(await seen()).toBeNull();
    open(A, B); // 체력을 읽어 같은 이벤트가 다시 온다
    spots(null, 0, 'e1');
    expect(await seen()).toBeNull();
    spots(null, 0, 'e2');
    await settle();
    openAs('e2', A, B);
    expect(await seen()).toBe(`추천: ${B}`);
  });

  it('화면을 벗어나지 않고 다음 이벤트로 바뀌면 새 이벤트를 읽을 때까지 지운다', async () => {
    open(A, B);
    spots('event', 2, 'e1');
    expect(await seen()).toBe('1 추천');
    spots(null, 0, 'e2');
    expect(await seen()).toBeNull();
    openAs('e2', A, B);
    expect(await seen()).toBe(`추천: ${B}`);
    // 읽는 자리만 바뀌어 같은 key로 다시 와도 그대로다
    await settle();
    spots(null, 0, 'e2');
    expect(await seen()).toBe(`추천: ${B}`);
    spots('event', 2, 'e2');
    expect(await seen()).toBe('1 추천');
  });
});

describe("설정 '게임 화면 위에 표시'", () => {
  const open = async (kind: 'android' | 'web') => {
    const { AdviceSettings } = await import('./advice/AdviceSettings.tsx');
    Object.assign(platform, { kind });
    render(<AdviceSettings />);
    fireEvent.click(screen.getByRole('button', { name: m.advice.choose }));
    return screen.queryByRole('switch', { name: m.onScreen.setting });
  };

  it('안드로이드에만 있고, 저장한 값에 칸이 없으면 켜져 있다', async () => {
    expect(S.settings.value.value).not.toHaveProperty('adviceOnScreen');
    const toggle = await open('android');
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle!);
    await settle();
    expect(O.onScreenOn.value).toBe(false);
    cleanup();
    expect(await open('web')).toBeNull();
    Object.assign(platform, { kind: 'android' });
  });
});
