// @vitest-environment jsdom
/**
 * 훈련 비교를 처음부터 끝까지(TRN-13 2단계): 실기기 캡처 → 인식기 → `state.ts` → 비교 → 패널의 표.
 * 글자 인식 엔진만 바꿔 넣는다(시기 글자). 숫자는 인식기가 캡처에서 읽는다
 */
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import sharp from 'sharp';
import type * as CaptureNs from '@uma/capture';
import type { FrameSource, NormRect, RecognitionEvent } from '@uma/capture';
import type { BubbleLine, OverlayOutline, Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import type { TrainingEventsFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type { RgbaImage } from '@uma/vision';
import truth from '../../../../../fixtures/capture/tablet/truth-121.json';
import truth130 from '../../../../../fixtures/capture/tablet/truth-130.json';
import truth148 from '../../../../../fixtures/capture/tablet/truth-148.json';
import events from '../../../../../fixtures/capture/tablet/truth.json';
import { watchFrame } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { OverlayView } from '../Overlay.tsx';
import type { OverlaySnapshot } from '../overlay-model.ts';
import type * as StateNs from '../state.ts';

vi.mock('../data.ts', async () => {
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
vi.mock('@uma/workers/vision', async () => {
  const { localAnalyzer } = await import('@uma/capture');
  const { createFrameAnalyzer } = await import('@uma/vision');
  return {
    absoluteAssetBase: (b: string) => b,
    frameAnalyzerClient: () =>
      localAnalyzer(
        createFrameAnalyzer({
          matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
          templates: async () => [],
        }),
      ),
  };
});
/** 가짜 글자 인식이 돌려주는 시기 */
const BEFORE_DEBUT = '주니어급 데뷔 이전';
const screenDate = vi.hoisted(() => ({
  text: '주니어급 데뷔 이전',
  /** 조각마다 다르게 읽을 때 */
  read: null as ((image: { width: number; height: number }) => string) | null,
}));
vi.mock('@uma/workers/ocr', () => ({
  ocrEngine: () => ({
    recognize: async (image: { width: number; height: number }) => {
      const text = screenDate.read?.(image) ?? screenDate.text;
      return { text, confidence: 95, lines: [], words: [] };
    },
    dispose: async () => {},
  }),
}));
/** 파이프라인이 `state.ts`에 넘기는 곳. 같은 사건을 다시 보내 볼 때 쓴다 */
const pipe = vi.hoisted(() => ({
  send: (_: unknown): void => {},
  done: Promise.resolve(),
  events: [] as unknown[],
}));
vi.mock('@uma/capture', async (orig) => {
  const real = await orig<typeof CaptureNs>();
  return {
    ...real,
    createCapturePipeline: (o: Parameters<typeof real.createCapturePipeline>[0]) => {
      const onEvent = (e: RecognitionEvent) => {
        pipe.events.push(e);
        o.onEvent(e);
      };
      pipe.send = o.onEvent as typeof pipe.send;
      const p = real.createCapturePipeline({
        ...o,
        onEvent,
        sampler: { fps: 3, skipSimilar: false },
      });
      // 캡처를 다 읽은 뒤에도 연결은 그대로 둔다
      return Object.assign(Object.create(p) as typeof p, {
        run: () => {
          pipe.done = p.run().then(() => undefined);
          return new Promise<never>(() => {});
        },
      });
    },
  };
});
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const stats = { speed: 1850, stamina: 1200, power: 1700, guts: 1300, wit: 1300 };
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal({ stats }) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalList: signal([]) };
});

const STILL = '109701';
const DIR = path.resolve(import.meta.dirname, '../../../../../fixtures/capture/tablet');
const TRAININGS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(DIR, name))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

let S: typeof StateNs;
let snap: OverlaySnapshot | null = null;
/** 게임 화면 위에 그려 둔 테두리(T26) */
let drawn: readonly OverlayOutline[] = [];
/** 버블 옆 한 줄 */
let said: BubbleLine | null = null;

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  const platform = {
    kind: 'android',
    capabilities: new Set(),
    has: () => false,
    info: { appVersion: '0', os: 'test' },
    overlay: {
      onState: (cb: (s: unknown) => void) => (cb({ open: true, clickThrough: false }), () => {}),
      publish: (_: string, d: OverlaySnapshot) => (snap = d),
      setOutlines: async (list: readonly OverlayOutline[]) => {
        drawn = list;
        return true;
      },
      setBubbleLine: async (line: BubbleLine | null) => {
        said = line;
        return true;
      },
      onOutlinesLost: () => () => {},
    },
  } as unknown as Platform;
  initRuntime({ storage, platform });
  await storage.register((await import('../index.ts')).default.storage!);
  S = await import('../state.ts');
  (await import('../overlay-state.ts')).wireOverlay();
  (await import('../screen-marks.ts')).wireScreenMarks();
  const { activeGoalProfile } = await import('@uma/feature-goal/selectors');
  (activeGoalProfile as Signal<GoalProfile | null>).value = {
    goal: { runnerCardId: STILL },
    index: {},
    skills: [],
  } as unknown as GoalProfile;
}, 30_000);
beforeEach(() => S.startSession({ trainee: STILL }));
afterEach(async () => {
  screenDate.text = BEFORE_DEBUT;
  screenDate.read = null;
  cleanup();
  S.stopLive();
  for (const r of [...S.records.value]) await S.removeSession(r.id);
});

/**
 * 캡처마다 두 프레임씩(인식기는 두 번 같아야 낸다) 실제 파이프라인으로 읽는다. 마지막 캡처는 우정 테두리가 없다는 것이 정해질
 * 때까지 둔다(D201: 다섯 번, 1.5초)
 */
async function read(...names: string[]): Promise<void> {
  const last = names.at(-1)!;
  await play([...names.flatMap((n) => [n, n]), last, last, last, last].map((name) => ({ name })));
}
/** 스피드와 스태미나를 읽은 마지막 사건 */
const lastMenus = (events: RecognitionEvent[]) =>
  (['speed', 'stamina'] as const).map((stat) =>
    events.findLast((e) => e.type === 'training-menu' && e.selected === stat)!,
  );
/** 프레임 하나씩. panel·bubble = 그때 우리 창이 덮은 자리(0~1) */
async function play(
  frames: { name: string; panel?: NormRect; bubble?: NormRect }[],
): Promise<void> {
  const { arraySource } = await import('@uma/capture');
  const loaded = new Map<string, RgbaImage>();
  for (const { name } of frames) if (!loaded.has(name)) loaded.set(name, await load(name));
  let windows: NormRect[] = [];
  const source: FrameSource = arraySource(
    frames.map((f) => async () => {
      windows = [f.panel, f.bubble].flatMap((r) => (r ? [r] : []));
      return loaded.get(f.name)!;
    }),
    { intervalMs: 400 },
  );
  // 캡처가 끝난 것을 화면 공유가 끝난 것으로 알리지 않는다
  const { onEnded: _, ...open } = source;
  await S.startLive({ ...open, occlusions: () => windows } as FrameSource);
  await pipe.done;
}
const set = (k: 'a' | 'b') => TRAININGS.map((t) => `tablet_train_${k}_${t}.jpg`);
const table = () => {
  cleanup();
  render(<OverlayView snap={snap} clickThrough={false} />);
  const row = screen.queryByRole('button', { name: new RegExp(`^${m.advice.compare.row}`) });
  if (row) fireEvent.click(row);
  return screen
    .queryAllByRole('row')
    .slice(1)
    .map((r) => [...r.children].map((c) => c.textContent));
};
const SHORT = ['스피', '스태', '파워', '근성', '지능'];
/** 이름 옆 표시: 그림을 보고 센 덱 서포트 수와 `!`(모두 파란 게이지, 정답은 capture-check의 training-partners) */
const bond = (n: number, hint = false) =>
  `, 우정 쌓을 서포트 ${n}명${hint ? ', 힌트' : ''}${n}${hint ? '!' : ''}`;
const MARKS = {
  a: ['', '', '', bond(1, true), bond(2)],
  b: [bond(1), bond(1), bond(1), bond(2), ''],
};
/** 정답의 상승량과 실패율(목표에는 모두 한참 모자라 채우는 양 = 상승량의 합) */
const want = (k: 'a' | 'b') =>
  set(k).map((name, i) => {
    const t = truth.menus[name as keyof typeof truth.menus];
    const sum = t.gains.reduce((a, b) => a + b, 0);
    return [
      SHORT[i]! + MARKS[k][i]!,
      ...t.gains.map(String),
      String(t.gainSkillPt),
      String(sum),
      `${t.failRate}%`,
    ];
  });

describe('훈련 비교: 실기기 캡처에서 표까지', () => {
  it.each(['a', 'b'] as const)(
    '%s 세트: 다섯 훈련을 차례로 누르면 정답과 같은 표가 나온다',
    async (k) => {
      await read(...set(k));
      expect(table()).toEqual(want(k));
      // 기록에는 턴마다 하나로 모아 남긴다(D169)
      const kept = S.activeLog.value.filter((e) => e.kind !== 'deck' && e.kind !== 'hud');
      expect(kept.map((e) => e.kind)).toEqual(['menu']);
    },
    30_000,
  );

  it('우정과 무인도 값이 추천까지 이어진다(3단계)', async () => {
    const { setAdviceGroup } = await import('./advice-state.ts');
    await setAdviceGroup('condition', false);
    await read(...set('b'));
    expect(snap!.scenario).toEqual({
      kind: 'island',
      // 남는 Pt는 그 훈련을 한 뒤의 값이라 상승량과 더하면 모두 같다
      gains: [84, 66, 78, 78, 60].map((gain, i) => ({
        stat: TRAININGS[i],
        gain,
        left: 116 - gain,
        goal: 'ticket', // 모두 파란 줄
      })),
      done: false,
      evalTurns: 8,
    });
    expect(snap!.advice!.map((a) => [a.title, a.reason])).toEqual([
      ['근성', '우정 쌓을 서포트 2명, 실패 4%, 모자란 근성을 가장 많이 채워요'],
      ['파워', '실패율은 2%로 더 낮지만 쌓을 우정이 적어요'],
    ]);
    await setAdviceGroup('condition', true);
  }, 30_000);

  /** 캡처 한 장만 읽었을 때의 [추천, 대안]. 체력과 의욕의 추천은 껐다 */
  /** 섬 특훈의 우정이 0명이면 추천하지 않지만, 이번 훈련으로 특훈권이 버려지면 대안에 둔다(08·09, D370) */
  const TOLD: Record<string, string[]> = {
    'tablet_menu130_01.jpg': ['스피드'],
    'tablet_menu130_05.jpg': [],
    'tablet_menu130_08.jpg': ['스피드', '섬 특훈'],
    'tablet_menu130_09.jpg': ['스태미나', '섬 특훈'],
    'tablet_menu130_10.jpg': ['근성'],
    // 체력 추천을 꺼도 실패율 38%인 훈련은 권하지 않는다(D495)
    'tablet_menu130_11.jpg': [],
    'tablet_menu130_14.jpg': ['스태미나'],
    'tablet_menu130_16.jpg': [],
    'tablet_menu130_18.jpg': ['스피드'],
    'tablet_menu130_19.jpg': ['스피드 눌러 보기'],
    'tablet_menu130_22.jpg': [],
    'tablet_menu130_23.jpg': ['스태미나'],
    'tablet_menu130_24.jpg': ['스태미나 눌러 보기'],
    'tablet_menu130_25.jpg': ['섬 특훈', '스피드'],
    'tablet_menu130_26.jpg': ['섬 특훈', '스태미나 눌러 보기'],
    'tablet_menu130_27.jpg': ['섬 특훈', '스피드 눌러 보기'],
  };
  /** 특훈권이 있을 때 단추의 `우정 n명`(적지 않은 캡처는 0명이거나 특훈권이 없음) */
  const SPECIAL_FRIENDS: Record<string, number> = {
    'tablet_menu130_18.jpg': 2,
    'tablet_menu130_19.jpg': 2,
    'tablet_menu130_23.jpg': 1,
    'tablet_menu130_24.jpg': 1,
    'tablet_menu130_25.jpg': 3,
    'tablet_menu130_26.jpg': 2,
    'tablet_menu130_27.jpg': 2,
  };
  it.each(Object.entries(truth130.menus))(
    'APK 130 %s: 우정 훈련·쌓을 서포트·무인도 값이 추천까지 이어진다',
    async (name, want) => {
      const { setAdviceGroup } = await import('./advice-state.ts');
      const names = ['스피드', '스태미나', '파워', '근성', '지능'];
      await setAdviceGroup('condition', false);
      // 남은 턴이 데뷔 전보다 많은 캡처가 있어, 쌓는 시기 안의 날짜로 읽힌 것으로 둔다
      screenDate.text = '주니어급 7월 전반';
      await read(name);
      const advice = snap!.advice ?? [];
      const turn = advice.filter((a) => a.role);
      expect(turn.map((a) => a.title)).toEqual(TOLD[name]);
      // 25는 우정이 3명이어서고, 나머지는 다음 특훈권이 가까워서다
      const special = turn.find((a) => a.kind === 'special');
      const { friendship, expiring } = m.advice.special;
      if (special) expect(special.reason).toBe(name.includes('_25') ? friendship(3) : expiring);
      const { menuReads } = await import('./menu-reads.ts');
      expect(menuReads.value.at(-1)?.islandSpecial?.friends ?? 0).toBe(SPECIAL_FRIENDS[name] ?? 0);
      // 친구 카드는 이 캡처에 없다
      const low = want.partners.filter(
        (p) => p.type !== 'none' && !p.friendship && ['blue', 'green'].includes(p.band),
      ).length;
      const pressed = names[TRAININGS.indexOf(want.selected as (typeof TRAININGS)[number])];
      const row = advice.find((a) => a.kind === 'training' && a.title === pressed);
      // 이유는 40자에 맞춰 줄지만 ⓘ에는 모두 남는다
      const told = TOLD[name]!.length > 0;
      expect(!!row?.help.includes(m.advice.training.help.bond)).toBe(told && low >= 2);
      const { island } = want;
      expect(snap!.scenario).toEqual(
        island
          ? {
              kind: 'island',
              gains: [
                { stat: want.selected, gain: island.gain, left: island.left, goal: island.goal },
              ],
              done: island.done,
              evalTurns: island.evalTurns,
            }
          : undefined,
      );
      await setAdviceGroup('condition', true);
    },
    30_000,
  );

  it('섬 특훈을 고른 화면에서 상승량과 발전 Pt가 표의 줄까지 이어진다', async () => {
    const name = 'tablet_island148_17_special.jpg';
    await read(name);
    const t = truth148.islandSpecial[name];
    const { specialGains, noteTrainingMenu } = await import('./menu-reads.ts');
    const got = specialGains.value!;
    const gains = t.gains.map((g, i) => g + t.extraGains[i]!);
    expect(got).toMatchObject({
      gains,
      skillPt: t.skillPt + t.extraSkillPt,
      buildPt: t.buildPt,
    });
    noteTrainingMenu(
      { selected: 'speed', gains: [10, 0, 0, 0, 0], skillPt: 5, failRate: 0 },
      got.turn,
    );
    expect(table().at(-1)!.slice(0, 7)).toEqual([
      '섬 특훈',
      ...gains.map(String),
      String(got.skillPt),
    ]);
  }, 30_000);

  it('두 세트를 이어 읽으면 뒤의 턴 것만 남는다', async () => {
    await read(...set('a'), ...set('b').slice(0, 2));
    expect(table()).toEqual([
      ...want('b').slice(0, 2),
      ['파워', '안 봄'],
      ['근성', '안 봄'],
      ['지능', '안 봄'],
    ]);
  }, 30_000);

  it('못 읽은 칸이 나중에 읽히면(같은 key) 그 줄이 채워진다', async () => {
    await read(...set('b').slice(0, 2));
    const sent = (pipe.events as RecognitionEvent[]).findLast((e) => e.type === 'training-menu')!;
    // 다 읽은 뒤에 일부가 가려진 채 다시 와도 읽은 값은 남는다(D225)
    pipe.send({ ...sent, failRate: null });
    expect(table().slice(0, 2)).toEqual(want('b').slice(0, 2));
    // 처음부터 못 읽었으면 나중에 읽은 값으로 채운다
    const { menuReads } = await import('./menu-reads.ts');
    menuReads.value = menuReads.value.filter((x) => x.selected !== sent.selected);
    pipe.send({ ...sent, failRate: null });
    expect(table()[1]).toEqual(['스태' + bond(1), '못 읽음']);
    pipe.send(sent);
    expect(table().slice(0, 2)).toEqual(want('b').slice(0, 2));
  }, 30_000);

  it('새 육성인지 기다리는 동안에는 비우고 받지 않으며, 넘어간 뒤에는 받는다', async () => {
    await read(...set('b').slice(0, 2));
    const events = pipe.events as RecognitionEvent[];
    const menus = lastMenus(events);
    const hud = events.findLast((e) => e.type === 'training-hud')!;
    const fresh = { ...hud, turnsLeft: 11, stats: [80, 81, 82, 60, 70], skillPt: 120 };
    const agree = { stats: [2, 2, 2, 2, 2], skillPt: 2 };
    pipe.send({ ...fresh, key: 'h8', agree });
    menus.forEach(pipe.send);
    const gains = [32, 24, 32, 18, 34];
    pipe.send({ type: 'training-special', at: 0, key: 'm9:special', gains, skillPt: 45 });
    expect(table()).toEqual([]);
    const before = S.activeId.value;
    pipe.send({ ...fresh, key: 'h9', skillPt: 121, agree });
    await vi.waitFor(() => expect(S.activeId.value).not.toBe(before));
    await vi.waitFor(() => expect(S.state.value.turns).not.toHaveLength(0));
    S.editDeck({ trainee: STILL });
    watchFrame('training-hud', null);
    menus.forEach(pipe.send);
    expect(table().slice(0, 2)).toEqual(want('b').slice(0, 2));
    // 기다리는 동안 받은 섬 특훈도 넘어간 뒤에 보인다
    expect(table().at(-1)!.slice(0, 6)).toEqual(['섬 특훈', ...gains.map(String)]);
  }, 30_000);

  it('기다리는 중에 사용자가 새 육성을 시작하면 바로 다시 받는다', async () => {
    await read(...set('b').slice(0, 2));
    const events = pipe.events as RecognitionEvent[];
    const menus = lastMenus(events);
    const hud = events.findLast((e) => e.type === 'training-hud')!;
    const agree = { stats: [2, 2, 2, 2, 2], skillPt: 2 };
    const fresh = { ...hud, turnsLeft: 11, stats: [80, 81, 82, 60, 70], skillPt: 120, agree };
    S.endSession();
    pipe.send({ ...fresh, key: 'h8' });
    await S.startNextRun();
    S.editDeck({ trainee: STILL });
    watchFrame('training-hud', null);
    // 그 뒤로 HUD가 바뀌지 않아도(사건이 오지 않아도) 받는다
    menus.forEach(pipe.send);
    expect(table().slice(0, 2)).toEqual(want('b').slice(0, 2));
  }, 30_000);

  describe('패널이 떠 있는 채 메뉴를 나왔을 때(D147)', () => {
    const [speed, stamina] = set('b') as [string, string];
    const MAIN = 'tablet_hud_left05.jpg';
    const times = (n: number, name: string, panel?: NormRect) =>
      Array.from({ length: n }, () => ({ name, ...(panel ? { panel } : {}) }));
    const pressed = [...times(2, stamina), ...times(2, speed)];
    /** 모아 둔 훈련 수(표는 턴이 바뀐 것을 알면 그 전에도 숨는다) */
    const seen = async () => (await import('./menu-reads.ts')).menuReads.value.length;

    it.each<[string, NormRect]>([
      ['시기와 남은 턴', [0.1, 0, 0.85, 0.3]],
      ['스탯', [0.1, 0.55, 0.85, 0.2]],
      ['화면을 알아보는 자리만', [0.1, 0.45, 0.85, 0.2]],
    ])(
      '%s을(를) 덮으면: 메뉴에서는 두고, 나온 지 세 프레임째에 비운다',
      async (_name, panel) => {
        const run = async (frames: Parameters<typeof play>[0]) => {
          await play([...pressed, ...times(4, speed, panel), ...frames]);
          const n = await seen();
          S.stopLive();
          await S.startSession({ trainee: STILL });
          return n;
        };
        expect(await run([])).toBe(2);
        expect(await run(times(2, MAIN, panel))).toBe(2);
        expect(await run([...times(2, MAIN, panel), ...times(2, speed, panel)])).toBe(2);
        expect(await run(times(3, MAIN, panel))).toBe(0);
      },
      30_000,
    );
    it('버블이 [돌아간다]까지 덮어도 화살표가 없어진 것으로 안다. 잠깐 안 보이는 것으로는 비우지 않는다(D235)', async () => {
      const panel: NormRect = [0.1, 0, 0.85, 0.3];
      const bubble: NormRect = [0.005, 0.91, 0.071, 0.045];
      const both = (n: number, name: string) =>
        times(n, name, panel).map((f) => ({ ...f, bubble }));
      const run = async (frames: Parameters<typeof play>[0]) => {
        await play([...pressed, ...both(4, speed), ...frames]);
        const n = await seen();
        S.stopLive();
        await S.startSession({ trainee: STILL });
        return n;
      };
      expect(await run([])).toBe(2);
      expect(await run([...both(2, MAIN), ...both(2, speed)])).toBe(2);
      expect(await run(both(3, MAIN))).toBe(0);
    }, 30_000);
    it('턴을 읽을 수 있는 자리에 떠 있으면 메뉴에서 비우지 않는다', async () => {
      await play([...pressed, ...times(4, speed, [0.1, 0.2, 0.85, 0.3])]);
      expect(await seen()).toBe(2);
    }, 30_000);
  });

  it('비교 표를 꺼도 읽은 훈련은 기록에 계속 적는다(D169)', async () => {
    const { setAdviceGroup } = await import('./advice-state.ts');
    await setAdviceGroup('compare', false);
    await read(...set('b').slice(0, 2));
    expect(table()).toEqual([]);
    expect(Object.values(S.state.value.menus).flat()).toHaveLength(2);
    await setAdviceGroup('compare', true);
    expect(table().slice(0, 2)).toEqual(want('b').slice(0, 2));
  }, 30_000);

  it('끝낸 육성에서는 받지 않는다', async () => {
    await read(...set('b').slice(0, 2));
    const { menuReads } = await import('./menu-reads.ts');
    const sent = (pipe.events as RecognitionEvent[]).findLast((e) => e.type === 'training-menu')!;
    S.endSession();
    expect(table()).toEqual([]);
    const before = menuReads.value;
    pipe.send({ ...sent, selected: 'wit' });
    expect(menuReads.value).toBe(before);
  }, 30_000);
});

describe('추천을 게임 화면 위에: 실기기 캡처에서 setOutlines까지(T26)', () => {
  /** 그려 둔 테두리의 가운데(0~1)와 표시 */
  const at = () => drawn.map(({ rect: r, label }) => [r.x + r.w / 2, r.y + r.h / 2, label]);

  it('추천한 훈련의 단추에 두르고, 육성 메인으로 나오면 지운다', async () => {
    await read(...set('b'));
    const pick = snap?.advice?.find((a) => a.role === 'pick');
    expect(pick?.title).toBe('지능');
    // 다섯째 단추. 캡처를 보고 적은 자리
    expect(at()).toEqual([[expect.closeTo(0.718, 2), expect.closeTo(0.82, 1), m.advice.pick]]);
    S.stopLive();
    drawn = [];
    await play(
      [...set('b').flatMap((n) => [n, n]), 'tablet_hud_left04.jpg'].map((name) => ({ name })),
    );
    expect(drawn).toEqual([]);
    const spots = pipe.events.filter((e) => (e as RecognitionEvent).type === 'training-spots');
    expect(spots.at(-1)).toMatchObject({ screen: null });
  }, 30_000);

  it('메인에서 읽은 단추 자리가 한 줄까지 이어진다(D393)', async () => {
    S.setRaceEntries([{ turn: 17, raceId: '1' }]);
    screenDate.text = '주니어급 9월 전반';
    await play(Array.from({ length: 6 }, () => ({ name: 'tablet_main152_race_gain.jpg' })));
    const spots = pipe.events.findLast(
      (e): e is Extract<RecognitionEvent, { type: 'training-spots' }> =>
        (e as RecognitionEvent).type === 'training-spots',
    );
    expect(spots?.soft).toHaveLength(14);
    await vi.waitFor(() => expect(said?.text).toMatch(/^추천: 레이스/));
    expect(said?.soft).toEqual(spots!.soft);
  }, 30_000);

  it('덱에서 정한 선택지에 두르고, 다른 화면으로 가면 지운다', async () => {
    const data = await import('../data.ts');
    const { buildEventIndex, buildSkillDictionary } = await import('@uma/domain/training');
    const file = (await import('../../../../data/generated/events/support/20089.json')).default;
    const { title, choices } = events.events['tablet_event_support_sr.jpg'];
    const { id } = file.items.find((e) => e.nameKo === title)!;
    data.skills.value = buildSkillDictionary([]);
    data.deckEvents.value = {
      key: 'k',
      index: buildEventIndex({
        supports: [{ id: '20089', file: file as unknown as TrainingEventsFile }],
      }),
      attribution: '',
    } as never;
    try {
      S.editDeck({ supports: ['20089'] });
      S.append({
        kind: 'plan-choices',
        choices: [{ cardId: '20089', eventId: id, choiceIndex: 1, skillIds: [] }],
      });
      // 글자 인식만 흉내 낸다: 제목 띠는 넓고, 선택지는 위에서부터 차례로 읽는다
      let n = 0;
      screenDate.read = ({ width }) =>
        width > 700 ? title : width === 500 ? choices[n++ % 2]! : '';
      const event = Array.from({ length: 5 }, () => ({ name: 'tablet_event_support_sr.jpg' }));
      await play(event);
      expect(snap?.event?.choices[0]).toMatchObject({ label: choices[1] });
      // 둘째 단추
      expect(at()).toEqual([[expect.closeTo(0.5, 2), expect.closeTo(0.647, 2), m.planned.mark]]);
      S.stopLive();
      n = 0;
      await play([...event, { name: 'tablet_skill_top.jpg' }]);
      expect(drawn).toEqual([]);
    } finally {
      data.deckEvents.value = null;
      data.skills.value = null;
    }
  }, 30_000);
});
