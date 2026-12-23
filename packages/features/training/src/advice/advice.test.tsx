// @vitest-environment jsdom
/** 추천 행동(TRN-13): 실제 공략 데이터, 언제 보이고 숨는지, 오버레이에 보내는 값과 표시 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import type * as CaptureNs from '@uma/capture';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import type { Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import type { GuideFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import cm40 from '../../../../data/generated/guides/cm40/campaign.json';
import { cover, eventHeld, stalled, watchFrame } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { OverlayView } from '../Overlay.tsx';
import { isOverlaySnapshot, type OverlaySnapshot } from '../overlay-model.ts';
import type * as StateNs from '../state.ts';
import type * as AdviceNs from './advice-state.ts';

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
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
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
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});

/** 스틸 인 러브 */
const STILL = '109701';
const goal = (runnerCardId: string | null) => ({
  target: { kind: 'competition' as const, competitionId: 'cm40' },
  pace: '3' as const,
  runnerCardId,
});
const targetsOf = (runner: string | null) =>
  guideTargetsFor([cm40 as unknown as GuideFile], goal(runner));

const published: OverlaySnapshot[] = [];
let S: typeof StateNs;
let A: typeof AdviceNs;
let profile: Signal<GoalProfile | null>;
let targets: Signal<GuideTargets | null>;

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  const platform = {
    kind: 'web',
    capabilities: new Set(),
    has: () => false,
    info: { appVersion: '0', os: 'test' },
    overlay: {
      onState: (cb: (s: unknown) => void) => (cb({ open: true, clickThrough: false }), () => {}),
      publish: (_: string, d: OverlaySnapshot) => void published.push(d),
    },
  } as unknown as Platform;
  initRuntime({ storage, platform });
  await storage.register((await import('../index.ts')).default.storage!);
  S = await import('../state.ts');
  A = await import('./advice-state.ts');
  (await import('../overlay-state.ts')).wireOverlay();
  profile = (await import('@uma/feature-goal/selectors')).activeGoalProfile as typeof profile;
  targets = (await import('@uma/feature-guides/selectors')).activeGuideTargets as typeof targets;
});

const setGoal = (runner: string | null) => {
  profile.value = { goal: goal(runner), index: {}, skills: [] } as unknown as GoalProfile;
  targets.value = targetsOf(runner);
};
/** HUD를 읽어 적음 */
const readHud = (x: object = {}, n = 1) =>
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
    `${S.live.value!.conn}:hud:${n}`,
  );
const kinds = () => A.adviceNow.value.map((a) => a.kind);

beforeEach(async () => {
  await S.startSession({ trainee: STILL });
  await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
  setGoal(STILL);
  readHud();
  watchFrame('training-hud', null);
});
afterEach(async () => {
  cleanup();
  cover.value = null;
  stalled.value = false;
  eventHeld.value = false;
  await A.setAdviceOn(true);
  S.stopLive();
  for (const r of [...S.records.value]) await S.removeSession(r.id);
});

describe('1월 챔피언스 미팅 CLASSIC 선입, 스틸 인 러브', () => {
  it('공략의 목표에 가장 모자란 스탯과 다음을 낸다', () => {
    expect(A.adviceNow.value).toEqual([
      expect.objectContaining({
        kind: 'stat-gap',
        title: '스피드가 가장 모자람',
        reason: '1,250 남음, 다음은 파워',
      }),
    ]);
  });
  it('다른 우마무스메를 키우거나 모르면, 목표에 주자가 없으면 내지 않는다', () => {
    S.editDeck({ trainee: '100101' });
    expect(kinds()).toEqual([]);
    S.editDeck({ trainee: null });
    expect(kinds()).toEqual([]);
    S.editDeck({ trainee: STILL });
    expect(kinds()).toEqual(['stat-gap']);
    setGoal(null);
    expect(kinds()).toEqual([]);
  });
  it('목표나 공략이 없으면 내지 않는다', () => {
    targets.value = null;
    expect(kinds()).toEqual([]);
    profile.value = null;
    expect(kinds()).toEqual([]);
  });
});

describe('보이고 숨는 때', () => {
  it('이벤트 화면에서는 선택지가 먼저라 숨는다', () => {
    S.screenKind.value = 'training-event';
    expect(kinds()).toEqual([]);
    S.screenKind.value = 'other';
    eventHeld.value = true;
    expect(kinds()).toEqual([]);
    S.screenKind.value = 'training-hud';
    eventHeld.value = false;
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('패널이 턴·스탯을 덮어도 덮이기 직전에 읽은 값으로 그대로 보인다', () => {
    cover.value = 'hud';
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('프레임 순서: 덮음 → 보임, 이벤트 → 다시 덮음 → 숨음, HUD를 읽으면 → 보임', () => {
    const frames = (n: number, ...f: Parameters<typeof watchFrame>) => {
      for (let i = 0; i < n; i++) watchFrame(...f);
    };
    frames(1, 'other', null); // 패널이 열리는 중
    expect(kinds()).toEqual(['stat-gap']);
    frames(5, 'other', 'hud');
    expect(cover.value).toBe('hud');
    expect(kinds()).toEqual(['stat-gap']);
    // 이벤트가 지나가면 턴이 넘어갔을 수 있다. 덮인 HUD는 새로 읽은 것이 아니다
    frames(1, 'training-event', null);
    expect(kinds()).toEqual([]);
    frames(5, 'training-hud', 'hud');
    expect(cover.value).toBe('hud');
    expect(kinds()).toEqual([]);
    frames(1, 'training-hud', null);
    expect(kinds()).toEqual(['stat-gap']);
    // 힌트·스킬 습득 화면도 같다
    for (const kind of ['training-hint', 'training-skills'] as const) {
      frames(1, kind, null);
      frames(5, 'other', 'hud');
      expect(kinds()).toEqual([]);
      frames(1, 'training-hud', null);
      expect(kinds()).toEqual(['stat-gap']);
    }
  });
  it('덮인 채 턴만 새로 읽으면 앞 턴의 값을 새 턴의 것으로 쓰지 않는다', () => {
    for (let i = 0; i < 5; i++) watchFrame('training-hud', 'hud');
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    expect(kinds()).toEqual([]);
    watchFrame('training-hud', null);
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('읽은 적 없이 덮였으면 없다', async () => {
    S.stopLive();
    await S.startSession({ trainee: STILL });
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
    for (let i = 0; i < 5; i++) watchFrame('training-hud', 'hud');
    expect(cover.value).toBe('hud');
    expect(kinds()).toEqual([]);
  });
  it('멈췄거나, 화면이 오지 않거나, 연결이 끊기면 숨는다', () => {
    S.pauseLive(true);
    expect(kinds()).toEqual([]);
    S.pauseLive(false);
    expect(kinds()).toEqual([]); // 멈춘 사이 턴이 지났을 수 있다
    watchFrame('training-hud', null);
    expect(kinds()).toEqual(['stat-gap']);
    stalled.value = true;
    expect(kinds()).toEqual([]);
    stalled.value = false;
    S.stopLive();
    expect(kinds()).toEqual([]);
  });
  it('다시 연결하면 새로 읽을 때까지 끊기 전의 값을 쓰지 않는다', async () => {
    S.stopLive();
    await new Promise((r) => setTimeout(r, 2)); // 연결 접두어는 시각이다
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
    watchFrame('training-hud', null);
    expect(kinds()).toEqual([]);
    readHud();
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('끝난 육성에서는 숨는다', () => {
    S.endSession();
    expect(kinds()).toEqual([]);
  });
  it('끄면 숨고, 설정이 남는다', async () => {
    await A.setAdviceOn(false);
    expect(kinds()).toEqual([]);
    expect(S.settings.value.value.advice).toBe(false);
  });
});

describe('오버레이·버블', () => {
  it('같은 추천을 보내고 맨 위에 그린다. 이벤트 칸은 바뀌지 않는다', () => {
    const snap = published.at(-1)!;
    expect(snap.advice).toEqual(A.adviceNow.value);
    expect(isOverlaySnapshot(snap)).toBe(true);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(snap.event).toBeNull();
    expect('unknownEvent' in snap).toBe(false);
    const { container } = render(<OverlayView snap={snap} clickThrough={false} />);
    const card = screen.getByRole('region', { name: m.advice.title });
    expect(container.querySelector('.training-overlay__body')!.firstElementChild).toBe(card);
    expect(card.textContent).toMatch(/^추천/);
    expect(card.textContent).toContain('스피드가 가장 모자람');
  });
  it('추천이 없으면 칸도 자리도 없다(옛 값도 그대로 그린다)', () => {
    S.endSession();
    const snap = published.at(-1)!;
    expect('advice' in snap).toBe(false);
    render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.queryByRole('region', { name: m.advice.title })).toBeNull();
  });
});

it('육성 도우미의 스위치로 끈다', async () => {
  const { LiveBar } = await import('../LiveBar.tsx');
  render(<LiveBar />);
  fireEvent.click(screen.getByRole('switch', { name: m.advice.toggle }));
  await waitFor(() => expect(kinds()).toEqual([]));
});
