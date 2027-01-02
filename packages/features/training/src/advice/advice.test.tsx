// @vitest-environment jsdom
/** 추천 행동(TRN-13): 실제 공략 데이터, 언제 보이고 숨는지, 오버레이에 보내는 값과 표시 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import type * as CaptureNs from '@uma/capture';
import type * as ShellNs from '@uma/feature-shell/selectors';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import type { Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import type { GuideFile, ScenarioEvent, TrainingEventsFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import truth from '../../../../../fixtures/capture/tablet/truth-121.json';
import truth130 from '../../../../../fixtures/capture/tablet/truth-130.json';
import scenarioEvents from '../../../../data/generated/events/scenario.json';
import cm40 from '../../../../data/generated/guides/cm40/campaign.json';
import { cover, eventHeld, stalled, watchFrame } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { OverlayView } from '../Overlay.tsx';
import { CompareTable } from './CompareTable.tsx';
import { isOverlaySnapshot, type OverlaySnapshot } from '../overlay-model.ts';
import type * as StateNs from '../state.ts';
import type * as AdviceNs from './advice-state.ts';
import type * as MenuNs from './menu-reads.ts';
import { latestTurn } from '@uma/domain/training';
import { ADVICE_GROUPS, type TrainingMenuRead } from '@uma/domain/training-advice';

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
vi.mock('@uma/feature-shell/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  const real = await orig<typeof ShellNs>();
  return { ...real, appSettings: signal({ ...real.appSettings.value, showPreview: false }) };
});
vi.mock('@uma/feature-import/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  return { ...(await orig<object>()), liveFound: signal({ running: false, count: 0 }) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalList: signal([]) };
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
let M: typeof MenuNs;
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
  M = await import('./menu-reads.ts');
  (await import('../overlay-state.ts')).wireOverlay();
  profile = (await import('@uma/feature-goal/selectors')).activeGoalProfile as typeof profile;
  targets = (await import('@uma/feature-guides/selectors')).activeGuideTargets as typeof targets;
});

const setGoal = (runner: string | null) => {
  profile.value = { goal: goal(runner), index: {}, skills: [] } as unknown as GoalProfile;
  targets.value = targetsOf(runner);
};
/** 비교 표는 행을 누르면 나온다(T30) */
const openCompare = () => {
  const row = screen.queryByRole('button', { name: new RegExp(`^${m.advice.compare.row}`) });
  if (row) fireEvent.click(row);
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
  await S.settings.update(({ advice: _a, adviceOff: _o, ...rest }) => rest);
  S.stopLive();
  for (const r of [...S.records.value]) await S.removeSession(r.id);
});

describe('1월 챔피언스 미팅 CLASSIC 선입, 스틸 인 러브', () => {
  it('공략의 목표에 가장 모자란 스탯과 다음을 낸다', () => {
    expect(A.adviceNow.value).toEqual([
      expect.objectContaining({
        kind: 'stat-gap',
        title: '스피드가 가장 모자라요',
        reason: '1,250 남았어요. 다음은 파워',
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
  it('고친 적성을 추천이 쓰고, 고친 것이 없으면 카드의 적성 그대로다(T25)', async () => {
    const data = await import('../data.ts');
    const cards = (await import('../../../../data/generated/cards.json')).default.items;
    const card = cards.find((c) => c.id === STILL)!;
    data.catalog.value = { card: () => card, support: () => undefined } as never;
    try {
      expect(A.adviceInput.value!.aptitudes).toEqual(card.aptitudes);
      S.setAptitudes(STILL, { dirt: 7 });
      expect(A.adviceInput.value!.aptitudes).toEqual({ ...card.aptitudes, dirt: 7 });
      S.setAptitudes(STILL, {});
      expect(A.adviceInput.value!.aptitudes).toEqual(card.aptitudes);
    } finally {
      data.catalog.value = null;
    }
  });
  it('패널이 턴·스탯을 덮어도 덮이기 직전에 읽은 값으로 그대로 보인다', () => {
    cover.value = 'hud';
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('패널이 목표 칸을 덮어 그 뒤로 읽지 못해도 이번 턴의 레이스 추천은 남고, 턴이 바뀌면 없다', async () => {
    const data = await import('../data.ts');
    const { items } = (await import('../../../../data/generated/races.json')).default;
    const cards = (await import('../../../../data/generated/cards.json')).default.items;
    const card = cards.find((c) => c.id === STILL);
    data.races.value = items as unknown as typeof data.races.value;
    data.catalog.value = { card: () => card, support: () => undefined } as never;
    try {
      const at = { dateText: '클래식급 5월 전반', turnsLeft: 6 };
      const goal = { text: '팬을 5000명 모은다', status: 'short', fansLeft: 3752 };
      readHud({ ...at, goal }, 2);
      watchFrame('training-hud', null);
      expect(A.adviceNow.value[0]).toMatchObject({ kind: 'race', role: 'pick' });
      // 덮인 HUD는 목표 칸 없이 온다
      for (let i = 0; i < 5; i++) watchFrame('training-hud', 'hud');
      readHud(at, 2);
      readHud(at, 3);
      expect(cover.value).toBe('hud');
      expect(A.adviceNow.value[0]).toMatchObject({
        kind: 'race',
        reason: expect.stringContaining('3,752명') as string,
      });
      watchFrame('training-hud', null);
      readHud({ dateText: '클래식급 5월 후반', turnsLeft: 5 }, 4);
      expect(kinds()).not.toContain('race');
    } finally {
      data.races.value = [];
      data.catalog.value = null;
    }
  });
  it('이번 턴이 출주표에 있으면 그 레이스가 추천이고, 지우면 없다', async () => {
    const data = await import('../data.ts');
    const { items } = (await import('../../../../data/generated/races.json')).default;
    data.races.value = items as unknown as typeof data.races.value;
    const { id, nameKo } = items[0]!;
    try {
      readHud({ energy: 30 });
      S.setRaceEntries([{ turn: 31, raceId: id }]); // 클래식급 4월 전반
      expect(A.adviceNow.value.slice(0, 2)).toMatchObject([
        {
          kind: 'race',
          role: 'pick',
          title: m.advice.race.named(nameKo),
          reason: m.advice.race.entry,
        },
        { kind: 'rest', role: 'alt' },
      ]);
      S.setRaceEntries([{ turn: 32, raceId: id }]);
      expect(A.adviceNow.value[0]).toMatchObject({ kind: 'rest', role: 'pick' });
    } finally {
      data.races.value = [];
    }
  });
  it('육성 목적이 인자작이면 목표 스탯을 쓰지 않는다. 추천의 ⓘ에 그렇다고 적는다', () => {
    expect(kinds()).toEqual(['stat-gap']);
    S.setPurpose('factor');
    expect(kinds()).toEqual([]);
    readHud({ energy: 30 });
    expect(A.adviceNow.value).toMatchObject([
      { kind: 'rest', help: expect.stringContaining(m.advice.factorRun) as string },
    ]);
    S.setPurpose('main');
    expect(kinds()).toEqual(['rest', 'stat-gap']);
  });
  it('육성 목적을 바꾸면 훈련 추천의 순서가 바뀌고, 되돌리면 돌아온다', () => {
    const turn = latestTurn(S.state.value)!.turn;
    const read = { gains: [30, 0, 0, 0, 0], skillPt: 2, failRate: 0 };
    M.noteTrainingMenu({ ...read, selected: 'speed' }, turn);
    M.noteTrainingMenu({ ...read, selected: 'wit', gains: [5, 0, 0, 0, 5], skillPt: 9 }, turn);
    const pick = () => A.adviceNow.value.find((a) => a.role === 'pick')?.title;
    const filled = () => A.compareNow.value!.rows.map((r) => r.status === 'read' && r.fill);
    expect(pick()).toBe('스피드');
    expect(filled()[0]).toBe(30);
    S.setPurpose('factor');
    expect(pick()).toBe('지능');
    expect(filled()[0]).toBeNull();
    S.setPurpose('main');
    expect(pick()).toBe('스피드');
    expect(filled()[0]).toBe(30);
  });
  it('받은 힌트를 살 Pt가 모자라면 스킬 Pt가 훈련과 선택지의 이유가 된다. Pt가 넉넉하면 아니다', async () => {
    const data = await import('../data.ts');
    const { choiceNow } = await import('../overlay-state.ts');
    const { buildEventIndex, buildSkillDictionary } = await import('@uma/domain/training');
    const skills = buildSkillDictionary([{ id: '203781', name: '충동', cost: 180 }]);
    const choice = (index: number, value: number) => ({
      index,
      label: null,
      kind: 'choice',
      outcomes: [{ when: null, rewards: [{ type: 'skillPt', value }], raw: [] }],
    });
    const event = { id: 'e1', nameKo: '다른 이벤트', step: null, condition: null, jpRef: null };
    const items = [{ ...event, choices: [choice(0, 10), choice(1, 30)] }];
    const file = { items } as unknown as TrainingEventsFile;
    const index = buildEventIndex({ supports: [{ id: '30001', file }] });
    data.skills.value = skills;
    data.tiers.value = {
      byId: (id: string) => skills.byId(id),
      family: (id: string) => [id],
      lower: () => [],
    } as never;
    data.deckEvents.value = { key: 'k', index, attribution: '' } as never;
    profile.value = {
      goal: goal(null),
      index: { 203781: 0 },
      skills: [{ grade: 'required' }],
    } as unknown as GoalProfile;
    try {
      const press = () => {
        const turn = latestTurn(S.state.value)!.turn;
        const read = { gains: [0, 0, 0, 9, 0], failRate: 0 };
        M.noteTrainingMenu({ ...read, selected: 'guts', skillPt: 3 }, turn);
        M.noteTrainingMenu({ ...read, selected: 'wit', skillPt: 8 }, turn);
      };
      const pick = () => A.adviceNow.value.find((a) => a.role === 'pick')?.title;
      S.setHint('203781', 1); // Lv1: 162 Pt, 상태 할인까지 144
      press();
      expect(pick()).toBe('지능');
      readHud({ skillPt: 162 });
      expect(pick()).toBeUndefined();
      readHud({ skillPt: 100 });
      S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, 'e9');
      expect(choiceNow.value).toEqual({ choiceIndex: 1, reason: m.choice.pointsShort(30) });
      readHud({ skillPt: 162 });
      expect(choiceNow.value).toBeNull();
    } finally {
      data.deckEvents.value = null;
      data.skills.value = null;
      data.tiers.value = null;
    }
  });
  it('이벤트 선택지 추천도 육성 목적을 따른다: 본육성은 모자란 스탯, 인자작은 못 받은 힌트', async () => {
    const data = await import('../data.ts');
    const { choiceNow } = await import('../overlay-state.ts');
    const { buildEventIndex } = await import('@uma/domain/training');
    const choice = (index: number, reward: object) => ({
      index,
      label: null,
      kind: 'choice',
      outcomes: [{ when: null, rewards: [reward], raw: [] }],
    });
    const event = {
      id: 'e1',
      nameKo: '다른 이벤트',
      step: null,
      condition: null,
      jpRef: null,
      choices: [
        choice(0, { type: 'stat', stat: 'speed', value: 20 }),
        // 목표의 필수·핵심이 아닌 스킬
        choice(1, { type: 'skillHint', skillId: '1', nameKo: '좋은 출발', hintLv: 1 }),
      ],
    };
    const file = { items: [event] } as unknown as TrainingEventsFile;
    const index = buildEventIndex({ supports: [{ id: '30001', file }] });
    data.deckEvents.value = { key: 'k', index, attribution: '' } as never;
    try {
      S.editDeck({ supports: ['30001'] });
      S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, 'e9');
      expect(choiceNow.value).toMatchObject({ choiceIndex: 0 });
      S.setPurpose('factor');
      expect(choiceNow.value).toEqual({
        choiceIndex: 1,
        reason: m.choice.hint("'좋은 출발'"),
      });
      S.setPurpose('main');
      expect(choiceNow.value).toMatchObject({ choiceIndex: 0 });
    } finally {
      data.deckEvents.value = null;
    }
  });
  it('무인도의 책·사진집: 이번 턴의 추천이 정한 것을 이벤트까지 기억한다(T28)', async () => {
    const data = await import('../data.ts');
    const { choiceNow, noChoiceNow } = await import('../overlay-state.ts');
    const { buildEventIndex } = await import('@uma/domain/training');
    const index = buildEventIndex({
      supports: [],
      scenario: scenarioEvents.items as unknown as ScenarioEvent[],
    });
    data.deckEvents.value = { key: 'k', index, attribution: '' } as never;
    const press = (state: 'ready' | 'none') =>
      M.noteTrainingMenu(
        {
          selected: 'speed',
          gains: [9, 0, 0, 0, 0],
          skillPt: 3,
          failRate: 0,
          // 80이 더 오르면 다음 특훈권의 선에 닿는다
          island: { gain: 50, left: 30, goal: 'ticket', evalTurns: 6 },
          islandSpecial: { state, friends: state === 'ready' ? 1 : null, hint: false },
        },
        latestTurn(S.state.value)!.turn,
      );
    let n = 0;
    const show = () => {
      // 외출하면 훈련 메뉴의 값이 지워지고 이벤트 화면이 된다
      S.screenKind.value = 'training-event';
      M.clearTrainingMenu();
      S.append(
        {
          kind: 'event',
          title: '터커 씨의 포상!',
          choices: ['무인도 개척에 도움이 될 것 같은 책', '트레센섬의 멋진 사진집'],
        },
        `tucker${n++}`,
      );
    };
    const next = (dateText: string) => {
      S.screenKind.value = 'training-hud';
      readHud({ dateText }, ++n + 10);
      watchFrame('training-hud', null);
    };
    try {
      press('ready');
      show();
      const keep = { choiceIndex: 1, reason: m.choice.buildKept };
      expect(choiceNow.value).toEqual(keep);
      await A.setAdviceGroup('scenario', false);
      expect(choiceNow.value).toBeNull();
      expect(noChoiceNow.value).toBe(m.choice.none.unclear);
      await A.setAdviceGroup('scenario', true);
      expect(choiceNow.value).toEqual(keep);
      // 다음 턴에 훈련을 눌러 보지 않고 외출하면 앞 턴의 답을 쓰지 않는다
      next('클래식급 4월 후반');
      show();
      expect(choiceNow.value).toBeNull();
      expect(noChoiceNow.value).toBe(m.choice.none.unread.build);
      next('클래식급 5월 전반');
      press('none');
      show();
      expect(choiceNow.value).toEqual({ choiceIndex: 0, reason: m.choice.build(80) });
      // 메뉴를 나온 뒤 메인에서 계획 달성을 읽었으면 그 턴에 기억한 답을 쓰지 않는다. 눌러 보라고도 하지 않는다
      const islandMain = { left: null, goal: null, done: true, raceGain: null };
      for (const [dateText, state] of [
        ['클래식급 5월 후반', 'none'],
        ['클래식급 6월 전반', 'ready'],
        ['클래식급 7월 전반', null],
      ] as const) {
        next(dateText);
        if (state) press(state);
        M.clearTrainingMenu();
        readHud({ dateText, islandMain }, ++n + 10);
        show();
        expect(choiceNow.value).toBeNull();
        expect(noChoiceNow.value).toBe(m.choice.none.unclear);
      }
      // 규칙이 말하지 않는 턴에는 눌러 보라고 하지 않는다
      next('시니어급 7월 전반');
      show();
      expect(noChoiceNow.value).toBe(m.choice.none.unclear);
    } finally {
      S.screenKind.value = null as never;
      data.deckEvents.value = null;
    }
  });
  it('선택지의 우정도: 훈련에서 다 찬 것을 본 카드는 세지 않고, 우정 추천을 끄면 보지 않는다', async () => {
    const data = await import('../data.ts');
    const { choiceNow, noChoiceNow } = await import('../overlay-state.ts');
    const { buildEventIndex } = await import('@uma/domain/training');
    const choice = (index: number, value: number) => ({
      index,
      label: null,
      kind: 'choice',
      outcomes: [{ when: null, rewards: [{ type: 'bond', target: '시험 카드', value }], raw: [] }],
    });
    const event = { id: 'e1', nameKo: '다른 이벤트', step: null, condition: null, jpRef: null };
    const items = [{ ...event, choices: [choice(0, 5), choice(1, 15)] }];
    const file = { items } as unknown as TrainingEventsFile;
    const index = buildEventIndex({ supports: [{ id: '30001', file }] });
    const catalog = data.catalog.value;
    data.deckEvents.value = { key: 'k', index, attribution: '' } as never;
    data.catalog.value = {
      card: () => undefined,
      support: (id: string) => ({
        name: id === '30001' ? '시험 카드' : id,
        type: id === '30001' ? 'speed' : 'power',
        hintSkills: [],
        eventSkills: [],
      }),
    } as never;
    try {
      S.editDeck({ supports: ['30001', '2', '3', '4', '5', '6'] });
      const show = (key: string) =>
        S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, key);
      show('e9');
      const told = { choiceIndex: 1, reason: m.choice.bond('시험 카드', 10) };
      expect(choiceNow.value).toEqual(told);
      expect(noChoiceNow.value).toBeNull();
      await A.setAdviceGroup('bond', false);
      expect(choiceNow.value).toBeNull();
      await A.setAdviceGroup('bond', true);
      expect(choiceNow.value).toEqual(told);
      const turn = latestTurn(S.state.value)!.turn;
      const partners = [{ type: 'speed', bond: 90, band: 'orange', hint: false }] as never;
      M.noteTrainingMenu(
        { selected: 'speed', gains: [9, 0, 0, 0, 0], skillPt: 3, failRate: 0, partners },
        turn,
      );
      expect(choiceNow.value).toBeNull();
      expect(noChoiceNow.value).toBe(m.choice.none.unclear);
      // 훈련을 마쳐 메뉴가 비워져도 기억한다
      M.clearTrainingMenu();
      expect(choiceNow.value).toBeNull();
    } finally {
      data.deckEvents.value = null;
      data.catalog.value = catalog;
    }
  });
  it('이번 턴의 기믹이 권하는 행동이 추천이 된다. 사용자가 고친 값을 따르고 추천 선택을 모두 숨기면 없다', async () => {
    const guides = await import('@uma/feature-guides/selectors');
    const list = guides.scenarioGimmicks as unknown as Signal<unknown>;
    const { scenarios } = await import('../data.ts');
    const { items } = (await import('../../../../data/generated/scenarios.json')).default;
    scenarios.value = items as unknown as typeof scenarios.value;
    const gimmick = (x: object = {}) => ({
      key: 'k',
      scenarioId: 'larc',
      name: '내 기믹',
      timing: { kind: 'turns', from: 31, to: 31 }, // 클래식급 4월 전반
      choices: ['쉬기'],
      actions: [{ kind: 'rest' }],
      ...x,
    });
    const top = () => A.adviceNow.value.find((a) => a.role === 'pick');
    try {
      S.editDeck({ trainee: STILL, scenario: 'larc' });
      readHud({ energy: 60 }, 1);
      list.value = [gimmick()];
      expect(top()).toMatchObject({ kind: 'rest', reason: '공략이 권하는 때예요: 내 기믹' });
      list.value = [gimmick({ timing: { kind: 'turns', from: 32, to: 33 } })];
      expect(top()).toBeUndefined();
      list.value = [gimmick({ choices: [] })];
      expect(top()).toBeUndefined();
      list.value = [gimmick({ actions: [] })];
      expect(top()).toBeUndefined();
    } finally {
      list.value = null;
      scenarios.value = [];
    }
  });
  it('무인도 건설 계획 카드는 덱의 편성만 보이고, 새 계획의 발전 Pt를 읽으면 숨는다(B11)', async () => {
    const guides = await import('@uma/feature-guides/selectors');
    const list = guides.scenarioGimmicks as unknown as Signal<unknown>;
    const data = await import('../data.ts');
    const { gimmickNow } = await import('../overlay-state.ts');
    const { mergeGimmicks, EMPTY_GIMMICK_EDITS } = await import('@uma/domain/guides');
    const { items } = (await import('../../../../data/generated/scenarios.json')).default;
    const file = await import('../../../../data/generated/guides/scenario-gimmicks.json');
    const types = ['speed', 'speed', 'power', 'power', 'wit', 'friend'];
    data.scenarios.value = items as unknown as typeof data.scenarios.value;
    data.catalog.value = {
      card: () => undefined,
      support: (id: string) => ({ type: types[Number(id)], hintSkills: [], eventSkills: [] }),
    } as never;
    list.value = mergeGimmicks(file.default.items as never, EMPTY_GIMMICK_EDITS);
    const cards = () =>
      gimmickNow.value.filter((c) => c.key === 'mujinto/plan-4').map((c) => [c.deck, c.choices]);
    const own = [
      '스피드 2·파워 2 덱',
      ['파워·근성 4(본능), 스피드 3(본능)', '33551(선바다): 파워·근성 4(본능) / 스피드 3(본능)'],
    ];
    const plan = { left: null, goal: null, done: true, raceGain: null };
    try {
      S.editDeck({ scenario: 'mujinto', supports: ['0', '1', '2', '3', '4', '5'] });
      // 평가회 턴에 읽은 것은 지난 계획이다
      readHud({ dateText: '클래식급 6월 후반', islandMain: plan }, 1);
      expect(cards()).toEqual([own]);
      readHud({ dateText: '클래식급 7월 전반' }, 2);
      expect(cards()).toEqual([own]);
      // 한 장이라도 모르면 모두 보인다
      S.editDeck({ supports: ['0', '1', '2', '3', '4', null] });
      expect(cards()).toEqual([[undefined, expect.objectContaining({ length: 4 })]]);
      S.editDeck({ supports: ['0', '1', '2', '3', '4', '5'] });
      const next = { left: 300, goal: 'ticket', done: false, raceGain: null };
      readHud({ dateText: '클래식급 7월 전반', islandMain: next }, 3);
      expect(cards()).toEqual([]);
    } finally {
      list.value = null;
      data.catalog.value = null;
      data.scenarios.value = [];
    }
  });
  it('이미 골라 숨긴 건설 계획은 사용자가 고친 행동도 권하지 않는다(B11)', async () => {
    const guides = await import('@uma/feature-guides/selectors');
    const list = guides.scenarioGimmicks as unknown as Signal<unknown>;
    const data = await import('../data.ts');
    const { gimmickNow } = await import('../overlay-state.ts');
    const { items } = (await import('../../../../data/generated/scenarios.json')).default;
    data.scenarios.value = items as unknown as typeof data.scenarios.value;
    list.value = [
      {
        key: 'mujinto/plan-3',
        id: 'plan-3',
        origin: 'edited',
        scenarioId: 'mujinto',
        name: '건설 계획 3',
        timing: { kind: 'turns', from: 24, to: 27 },
        choices: ['파워'],
        actions: [{ kind: 'training', stat: 'power' }],
      },
    ];
    const island = { gain: null, left: null, goal: null, done: null, evalTurns: null };
    const press = (x: object, turn: number) => {
      const base = { skillPt: 3, failRate: 0, partners: [] };
      M.menuReads.value = (['speed', 'power'] as const).map((selected) => ({
        ...base,
        selected,
        gains: ['speed', 'stamina', 'power', 'guts', 'wit'].map((s) => (s === selected ? 9 : 0)),
        island: { ...island, ...x },
        turn,
        frame: null,
      }));
    };
    const card = () => gimmickNow.value.some((c) => c.key === 'mujinto/plan-3');
    /** [카드가 보이는지, 계획의 행동이 추천에 들어갔는지] */
    const shown = () => [
      card(),
      A.adviceInput.value!.gimmicks!.length > 0,
      JSON.stringify(A.adviceNow.value).includes('건설 계획 3'),
    ];
    try {
      S.editDeck({ scenario: 'mujinto' });
      const main = { left: 300, goal: 'ticket', done: false, raceGain: null };
      // 평가회 턴에 보이는 것은 지난 계획이다
      readHud({ dateText: '주니어급 12월 후반', islandMain: main }, 1);
      press({}, 24);
      expect(shown()).toEqual([true, true, true]);
      readHud({ dateText: '클래식급 1월 전반' }, 2);
      press({}, 25);
      expect(shown()).toEqual([true, true, true]);
      // 앞 턴에 눌러 본 훈련이 아직 남아 있으면 지난 계획의 값이다
      press({ gain: 65, left: 20, goal: 'plan' }, 24);
      expect(shown().slice(0, 2)).toEqual([true, true]);
      press({ gain: 65, evalTurns: 11 }, 25);
      expect(shown()).toEqual([false, false, false]);
      // 한 번 본 근거는 훈련 메뉴를 나와 값이 지워져도, 다시 눌러 못 읽어도 이 턴 안에서는 남는다
      M.clearTrainingMenu();
      expect(shown()).toEqual([false, false, false]);
      press({}, 25);
      expect(shown()).toEqual([false, false, false]);
      // 새 턴에는 다시 본다
      readHud({ dateText: '클래식급 1월 후반' }, 3);
      press({}, 26);
      expect(shown()).toEqual([true, true, true]);
      readHud({ dateText: '클래식급 1월 후반', islandMain: main }, 4);
      expect(shown()).toEqual([false, false, false]);
      // 앞 육성의 근거와 남은 훈련은 새 육성의 같은 턴에 쓰지 않는다
      readHud({ dateText: '클래식급 2월 전반' }, 5);
      press({ gain: 65 }, 27);
      expect(shown()).toEqual([false, false, false]);
      const first = S.activeId.value!;
      await S.startSession({ trainee: STILL, scenario: 'mujinto' });
      await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
      readHud({ dateText: '클래식급 2월 전반' }, 6);
      watchFrame('training-hud', null);
      press({}, 27);
      expect(shown()).toEqual([true, true, true]);
      // 훈련이 남아 있는 채 같은 턴의 다른 기록을 열어도 같다
      const second = S.activeId.value!;
      await S.openSession(first);
      press({ gain: 65 }, 27);
      expect(card()).toBe(false);
      await S.openSession(second);
      expect(card()).toBe(true);
    } finally {
      list.value = null;
      data.scenarios.value = [];
    }
  });
  it('시나리오를 바꾸면 남아 있는 무인도의 값은 보이지 않는다(B11)', async () => {
    const data = await import('../data.ts');
    const { items } = (await import('../../../../data/generated/scenarios.json')).default;
    data.scenarios.value = items as unknown as typeof data.scenarios.value;
    try {
      readHud({ dateText: '주니어급 12월 후반' }, 1);
      M.noteTrainingMenu(
        {
          selected: 'wit',
          gains: [0, 0, 0, 0, 9],
          skillPt: 3,
          failRate: 0,
          island: { gain: 90, left: 0, goal: 'plan', done: false, evalTurns: null },
        },
        24,
      );
      S.editDeck({ scenario: 'mujinto' });
      expect(A.scenarioNow.value).toMatchObject({ evalTurns: 0 });
      S.editDeck({ scenario: 'ura' });
      expect(A.scenarioNow.value).toBeNull();
    } finally {
      data.scenarios.value = [];
    }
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
  describe('패널이 스탯 칸을 덮은 채 턴이 넘어가면(D350)', () => {
    /** 덮여서 앞의 값을 그대로 낸 HUD */
    const covered = (dateText: string, n: number) =>
      readHud(
        { dateText, moodText: null, energy: null, agree: { stats: [0, 0, 0, 0, 0], skillPt: 0 } },
        n,
      );
    const frames = (n: number, ...f: Parameters<typeof watchFrame>) => {
      for (let i = 0; i < n; i++) watchFrame(...f);
    };
    beforeEach(() => {
      readHud({ agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 } });
      watchFrame('training-hud', null);
    });

    it('덮은 프레임이 얼마 안 됐어도, 레이스처럼 모르는 화면으로 나가도 앞 턴의 값으로 추천하지 않는다', () => {
      expect(kinds()).toEqual(['stat-gap']);
      frames(4, 'other', null);
      covered('클래식급 4월 후반', 2);
      frames(1, 'training-hud', 'hud');
      expect(kinds()).toEqual([]);
      frames(4, 'training-hud', 'hud');
      expect(kinds()).toEqual([]);
      frames(4, 'other', null);
      expect(kinds()).toEqual([]);
      frames(1, 'training-hud', null);
      expect(kinds()).toEqual(['stat-gap']);
    });

    it('오버레이와 진행 탭에서 지난 턴 값으로 구별하고, 읽으면 그대로 보인다', async () => {
      const { TurnStats } = await import('../TurnStats.tsx');
      const last = () => published.at(-1)!;
      expect(last().turn!.carried).toBeUndefined();
      covered('클래식급 4월 후반', 2);
      frames(4, 'training-hud', 'hud');
      expect(last().turn).toMatchObject({
        stats: [600, 500, 550, 300, 400],
        carried: { stats: [true, true, true, true, true], skillPt: true },
      });
      const { rerender } = render(<OverlayView snap={last()} clickThrough={false} />);
      expect(screen.getByText('(600)')).toBeTruthy();
      // 안내는 하나만
      expect(screen.getByText(m.carried.help)).toBeTruthy();
      expect(screen.queryByText(m.live.cover.hud)).toBeNull();
      const app = render(<TurnStats />);
      expect(app.getAllByText(m.carried.label)).toHaveLength(6);
      app.unmount();
      readHud({ dateText: '클래식급 4월 후반', agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 } }, 2);
      frames(1, 'training-hud', null);
      expect(last().turn!.carried).toBeUndefined();
      rerender(<OverlayView snap={last()} clickThrough={false} />);
      expect(screen.queryByText(m.carried.help)).toBeNull();
    });

    it('같은 턴에서 잠깐 가려진 것은 그대로다', () => {
      covered('클래식급 4월 전반', 1);
      frames(5, 'training-hud', 'hud');
      expect(published.at(-1)!.turn!.carried).toBeUndefined();
      expect(kinds()).toEqual(['stat-gap']);
    });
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
    // 아직 눌러 본 훈련이 없다: 다음에 할 일이 맨 위의 제목이다(T30)
    expect(snap.wait).toBe('press');
    expect(card.querySelector('h1')!.textContent).toBe(m.advice.say.wait.press);
    expect(card.textContent).toContain('스피드가 가장 모자라요');
  });
  describe('가져오기가 같은 화면을 함께 읽는 동안(안드로이드, D471)', () => {
    let importing: Signal<{ running: boolean; count: number }>;
    beforeEach(async () => {
      const { liveFound } = await import('@uma/feature-import/selectors');
      importing = liveFound as typeof importing;
      importing.value = { running: true, count: 0 };
    });
    afterEach(() => void (importing.value = { running: false, count: 0 }));
    const title = () => {
      cleanup();
      render(<OverlayView snap={published.at(-1)!} clickThrough={false} />);
      return screen.queryByRole('heading', { level: 1 })?.textContent ?? null;
    };

    it('육성을 읽는 중이면 훈련을 눌러 보라고 한다', () => {
      expect(title()).toBe(m.advice.say.wait.press);
    });
    it('가져오기만 쓰는 중이거나 끝난 육성이면 눌러 보라고도, 연결하라고도 하지 않는다', () => {
      S.stopLive();
      expect(title()).toBeNull();
      // 가져오기가 끝나면 전처럼 연결하라고 한다
      importing.value = { running: false, count: 0 };
      expect(title()).toBe(m.panel.off);
      importing.value = { running: true, count: 0 };
      S.endSession();
      expect(title()).toBeNull();
    });
    it('육성을 끝냈으면 연결이 남아 있어도 말하지 않는다', () => {
      S.endSession();
      expect(title()).toBeNull();
    });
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

describe('훈련 비교(2단계): 실기기 캡처의 정답 값', () => {
  type Menu = (typeof truth.menus)['tablet_train_b_speed.jpg'];
  const menus = Object.entries(truth.menus as Record<string, Menu>);
  const menu = (set: 'a' | 'b', stat: string) =>
    menus.find(([k]) => k === `tablet_train_${set}_${stat}.jpg`)![1];
  const press = (set: 'a' | 'b', ...stats: string[]) => {
    for (const stat of stats) {
      const x = menu(set, stat);
      note({
        selected: x.selected as TrainingMenuRead['selected'],
        gains: x.gains,
        skillPt: x.gainSkillPt,
        failRate: x.failRate,
      });
    }
  };
  const note = (r: TrainingMenuRead) =>
    M.noteTrainingMenu(r, latestTurn(S.state.value)?.turn ?? null);
  const ALL = ['speed', 'stamina', 'power', 'guts', 'wit'];
  const seenNow = () => M.menuReads.value.map((x) => x.selected);
  const hudOf = (set: 'a' | 'b', n: number) => {
    const { stats, skillPt, turnsLeft, hp, mood } = menu(set, 'speed');
    readHud(
      { dateText: '주니어급 데뷔 이전', turnsLeft, stats, skillPt, energy: hp, moodText: mood },
      n,
    );
    watchFrame('training-hud', null);
  };
  const seen = () =>
    A.compareNow.value?.rows.filter((r) => r.status !== 'unseen').map((r) => r.stat) ?? [];
  beforeEach(async () => {
    S.stopLive();
    await S.startSession({ trainee: STILL });
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
    hudOf('b', 2);
  });

  it('두 개를 눌러 본 뒤부터 견주고, 모자란 스탯은 비교가 대신한다', () => {
    press('b', 'speed');
    expect(A.compareNow.value).toBeNull();
    expect(kinds()).toEqual(['rest', 'stat-gap']);
    press('b', ...ALL.slice(1));
    expect(
      A.compareNow.value!.rows.map((r) => r.status === 'read' && [r.fill, r.failRate]),
    ).toEqual([
      [20, 3],
      [18, 1],
      [24, 2],
      [29, 4],
      [13, 0],
    ]);
    expect(A.compareNow.value!.most).toEqual(['guts']);
    // 지능만 실패율이 0%라 훈련이 추천이고, 체력이 낮아 휴식이 대안이다
    expect(A.adviceNow.value.map((a) => [a.role, a.title])).toEqual([
      ['pick', '지능'],
      ['alt', '휴식'],
    ]);
  });
  it('상한에 걸려 다 오르지 않는 수에 줄을 긋고, 적힌 수는 그대로 둔다(T31)', () => {
    press('b', 'speed', 'wit');
    const [speed] = A.compareNow.value!.rows;
    const table = () => {
      cleanup();
      render(<CompareTable compare={A.compareNow.value!} />);
      return [...document.querySelectorAll('s')].map((x) => x.textContent);
    };
    expect(table()).toEqual([]);
    const { stats } = latestTurn(S.state.value)!;
    readHud(
      { dateText: null, energy: 100, stats, statCaps: [stats[0], 1200, 1200, 1200, 1200] },
      2,
    );
    const gains = speed!.status === 'read' ? speed!.gains : [];
    expect(A.compareNow.value!.rows[0]).toMatchObject({ gains });
    expect(table()[0]).toBe(String(gains[0]));
    expect(screen.getAllByText(m.advice.compare.capped, { exact: false }).length).toBeGreaterThan(
      0,
    );
  });
  it('목표의 주자가 아니면 상승량과 실패율만 보인다', () => {
    S.editDeck({ trainee: '100101' });
    press('b', 'speed', 'wit');
    expect(A.compareNow.value).toMatchObject({
      most: [],
      rows: [{ fill: null, failRate: 3 }, {}, {}, {}, {}],
    });
  });
  it('누른 훈련을 모두 못 읽어 목표 칸이 없으면 모자란 스탯을 그대로 알린다', () => {
    readHud({ energy: 100 }, 2);
    for (const selected of ['speed', 'wit'] as const)
      note({ selected, gains: [5, 0, 0, 0, 1], skillPt: 6, failRate: null });
    expect(seen()).toEqual(['speed', 'wit']);
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('패널이 덮은 동안에도 그대로다', () => {
    press('b', 'speed', 'wit');
    for (let i = 0; i < 5; i++) watchFrame('other', 'hud');
    expect(seen()).toEqual(['speed', 'wit']);
  });
  it('턴이 바뀌면 비운다. 새 턴의 값은 턴 글자보다 먼저 와도 남는다', () => {
    press('b', 'speed', 'wit');
    watchFrame('training-hud', null);
    expect(seen()).toEqual(['speed', 'wit']);
    press('a', 'guts'); // 같은 프레임에서 메뉴를 먼저 읽음
    readHud({ dateText: '주니어급 데뷔 이전', turnsLeft: 7, stats: [140, 141, 160, 107, 113] }, 3);
    watchFrame('training-hud', null);
    expect(M.menuReads.value.map((x) => x.selected)).toEqual(['guts']);
    press('a', 'power');
    expect(seen()).toEqual(['power', 'guts']);
  });
  it.each([
    ['덮었다고 정하기 전인 한 프레임', ['hud']],
    ['덮었다고 정하기 전인 두 프레임', ['hud', 'hud']],
    ['화면을 못 알아본 프레임', [null]],
  ] as const)(
    '%s에 읽은 지난 턴의 훈련은 새 턴의 비교와 기록에 남지 않는다(D249)',
    (_name, frames) => {
      readHud({ dateText: '클래식급 4월 전반', turnsLeft: 8 }, 10);
      watchFrame('training-hud', null);
      press('b', 'speed');
      for (const on of frames) watchFrame(on ? 'training-hud' : 'other', on);
      expect(cover.value).toBeNull();
      expect(seenNow()).toEqual(['speed']);
      watchFrame('other', null); // 훈련 연출
      readHud({ dateText: '클래식급 4월 후반', turnsLeft: 7 }, 11);
      watchFrame('training-hud', null);
      expect(seenNow()).toEqual([]);
      const { turn } = latestTurn(S.state.value)!;
      expect(S.state.value.menus[turn]).toBeUndefined();
    },
  );
  it('덮인 채 메뉴를 나왔을 때: 턴을 읽을 수 있으면 두고, 아니면 비운다(D147)', () => {
    const left = (date: boolean, turns: boolean, turn: number) => {
      press('b', 'speed', 'wit');
      M.leftTrainingMenu({ date, turns }, turn);
      return M.menuReads.value.length;
    };
    expect(left(true, true, 4)).toBe(2);
    // 데뷔 전에는 남은 턴도 보여야 턴을 안다
    expect(left(true, false, 4)).toBe(0);
    expect(left(true, false, 30)).toBe(2);
    expect(left(false, true, 30)).toBe(0);
  });
  it('이벤트를 보았거나, 멈췄거나, 다시 연결했거나, 다른 육성이면 비운다', async () => {
    const back = () => watchFrame('training-hud', null);
    for (const leave of [
      () => watchFrame('training-event', null),
      () => (S.pauseLive(true), S.pauseLive(false)),
      async () => {
        S.stopLive();
        await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
      },
      () => S.startSession({ trainee: STILL }),
    ]) {
      press('b', 'speed', 'wit');
      expect(M.menuReads.value).toHaveLength(2);
      await leave();
      back();
      expect(M.menuReads.value).toEqual([]);
    }
  });
  it('끄거나 이벤트 화면이면 숨는다', async () => {
    press('b', 'speed', 'wit');
    S.screenKind.value = 'training-event';
    expect(A.compareNow.value).toBeNull();
    S.screenKind.value = 'training-hud';
    expect(A.compareNow.value).not.toBeNull();
    await A.setAdviceOn(false);
    expect(A.compareNow.value).toBeNull();
  });
  it('버블: 추천한 훈련의 오르는 양을 싣고, 추천이 없으면 다음에 할 일을 싣는다(T30)', async () => {
    readHud({ energy: 100 }, 2);
    expect(published.at(-1)).toMatchObject({ wait: 'press' });
    expect('gains' in published.at(-1)!).toBe(false);
    // 훈련을 권하는 종류를 모두 끄면 눌러 보라고 하지 않는다
    for (const g of ['stats', 'bond', 'hints', 'scenario', 'skills'] as const)
      await A.setAdviceGroup(g, false);
    expect('wait' in published.at(-1)!).toBe(false);
    for (const g of ['stats', 'bond', 'hints', 'scenario', 'skills'] as const)
      await A.setAdviceGroup(g, true);
    press('b', 'speed', 'guts');
    const snap = published.at(-1)!;
    const pick = A.planNow.value!.pick!;
    expect(pick.kind).toBe('training');
    const stat = pick.kind === 'training' ? pick.facts.stat : '';
    expect(snap.gains).toEqual(menu('b', stat).gains);
    expect('wait' in snap).toBe(false);
    // 목표 레이스의 날에는 훈련을 눌러 보라고 하지 않는다
    readHud({ dateText: '클래식급 4월 후반', turnsLeft: 0, energy: 100 }, 4);
    watchFrame('training-hud', null);
    expect(published.at(-1)!.wait).toBe('race');
  });
  it('비교 표만 끄면 추천은 그대로고 모자란 스탯이 돌아오며, 읽은 값은 계속 기록한다(D169)', async () => {
    press('b', 'speed', 'guts');
    expect(kinds()).toEqual(['rest', 'training']);
    await A.setAdviceGroup('compare', false);
    expect(A.compareNow.value).toBeNull();
    expect('compare' in published.at(-1)!).toBe(false);
    expect(kinds()).toEqual(['rest', 'training', 'stat-gap']);
    press('b', 'wit');
    expect(M.menuReads.value).toHaveLength(3);
    // 끈 동안 누른 것도 켜면 바로 보인다
    await A.setAdviceGroup('compare', true);
    expect(seen()).toEqual(['speed', 'guts', 'wit']);
  });
  it('패널: 훈련마다 한 줄, 안 본 훈련과 못 읽은 훈련은 글자로 적는다', () => {
    press('b', 'speed', 'guts');
    note({ selected: 'wit', gains: [5, 0, 0, 0, null], skillPt: 6, failRate: 0 });
    const snap = published.at(-1)!;
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(isOverlaySnapshot(snap)).toBe(true);
    expect(snap.event).toBeNull();
    render(<OverlayView snap={snap} clickThrough={false} />);
    openCompare();
    const rows = screen.getAllByRole('row').map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ['훈련', '스피', '스태', '파워', '근성', '지능', 'Pt', '목표', '실패'],
      ['스피', '17', '0', '3', '0', '0', '10', '20', '3%'],
      ['스태', '안 봄'],
      ['파워', '안 봄'],
      ['근성', '5', '0', '6', '18', '0', '11', '29', '4%'],
      ['지능', '못 읽음'],
    ]);
    expect(screen.getByText('근성이')).toBeTruthy();
    expect(screen.getByText(m.advice.compare.mostReason)).toBeTruthy();
  });
});

describe('비교 표의 섬 특훈 줄(무인도)', () => {
  const turnNow = () => latestTurn(S.state.value)?.turn ?? null;
  const menu = (
    selected: TrainingMenuRead['selected'],
    state: 'ready' | 'none' = 'ready',
  ): TrainingMenuRead => ({
    selected,
    gains: [5, 0, 6, 18, 0],
    skillPt: 6,
    failRate: 4,
    islandSpecial: { state, friends: 0, hint: false },
  });
  const special = { gains: [32, 24, 32, 18, 34], skillPt: 45, buildPt: 88 };
  const table = () => {
    cleanup();
    render(<OverlayView snap={published.at(-1)!} clickThrough={false} />);
    openCompare();
    return screen.queryAllByRole('row').map((r) => [...r.children].map((c) => c.textContent));
  };
  const last = () => table().at(-1);

  it('눌러 봤으면 상승량과 스킬 Pt, 목표를 채우는 양을 훈련 아래에 보인다. 실패율은 0%라고 쓰지 않는다', () => {
    M.noteTrainingMenu(menu('guts'), turnNow());
    expect(table()).toEqual([]);
    M.noteSpecial(special, turnNow());
    // 훈련 하나와 섬 특훈이면 표가 나온다
    expect(table()).toHaveLength(7);
    expect(last()).toEqual(['섬 특훈', '32', '24', '32', '18', '34', '45', '140', '-실패율 없음']);
    expect(isOverlaySnapshot(published.at(-1)!)).toBe(true);
    // 가장 많이 채우는 것은 훈련끼리만 견준다
    M.noteTrainingMenu({ ...menu('wit'), gains: [5, 0, 0, 0, 8] }, turnNow());
    expect(A.compareNow.value!.most).toEqual(['guts']);
    expect(table() && screen.getByText(m.advice.compare.mostTraining)).toBeTruthy();
  });
  it("'시나리오'를 끄면 눌러 봤어도 줄이 없다", async () => {
    M.noteTrainingMenu(menu('guts'), turnNow());
    M.noteTrainingMenu(menu('wit'), turnNow());
    M.noteSpecial(special, turnNow());
    await A.setAdviceGroup('scenario', false);
    expect(last()![0]).toBe('지능');
    await A.setAdviceGroup('scenario', true);
    expect(last()![0]).toBe('섬 특훈');
  });
  it('특훈권이 있는데 안 눌러 봤으면 짧게만, 없으면 줄이 없다', () => {
    M.noteTrainingMenu(menu('guts'), turnNow());
    M.noteTrainingMenu(menu('wit'), turnNow());
    expect(last()).toEqual(['섬 특훈', '눌러 보면 나와요']);
    M.noteTrainingMenu(menu('wit', 'none'), turnNow());
    expect(last()![0]).toBe('지능');
  });
  it('못 읽은 칸은 같은 턴에 다시 읽으면 채우고, 턴이 바뀌면 비운다', () => {
    M.noteTrainingMenu(menu('guts'), turnNow());
    M.noteSpecial({ ...special, gains: [32, null, 32, 18, 34] }, turnNow());
    expect(last()).toEqual(['섬 특훈', '못 읽음']);
    M.noteSpecial({ ...special, gains: [null, 24, 32, 18, 34], skillPt: null }, turnNow());
    expect(last()!.slice(0, 3)).toEqual(['섬 특훈', '32', '24']);
    M.leftTrainingMenu({ date: false, turns: false }, turnNow());
    expect(M.specialGains.value).toBeNull();
    M.noteSpecial({ ...special, gains: [32, 24, 32, 18, null] }, turnNow());
    // 턴 글자보다 먼저 온 새 턴의 값은 남기고, 앞 턴에서 이은 칸은 버린다
    M.noteSpecial({ ...special, gains: [null, 1, 2, 3, 4] }, turnNow());
    readHud({ dateText: '클래식급 4월 후반', turnsLeft: 7 }, 90);
    watchFrame('training-hud', null);
    expect(M.specialGains.value).toMatchObject({ gains: [null, 1, 2, 3, 4], turn: turnNow() });
    watchFrame('other', null);
    readHud({ dateText: '클래식급 5월 전반', turnsLeft: 6 }, 91);
    watchFrame('training-hud', null);
    expect(M.specialGains.value).toBeNull();
  });
});

describe('우정·힌트·시나리오(3단계)', () => {
  const face = { type: 'power', bond: 30, band: 'blue', hint: false } as const;
  const menu = (
    selected: TrainingMenuRead['selected'],
    x: Partial<TrainingMenuRead> = {},
  ): TrainingMenuRead => ({
    selected,
    gains: [5, 0, 6, 18, 0],
    skillPt: 6,
    failRate: 4,
    ...x,
  });
  const note = (r: TrainingMenuRead) =>
    M.noteTrainingMenu(r, latestTurn(S.state.value)?.turn ?? null);
  const full = {
    partners: [face, { ...face, type: 'wit' as const, hint: true }, { ...face, band: null }],
    hintButtons: [true, false, null, true, false],
    island: { gain: 75, left: 0, evalTurns: 3 },
  };
  const rowNames = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.children[0]!.textContent);

  it('눌러 본 훈련의 이유를 알리고, 목표가 없어도 보인다', () => {
    profile.value = null;
    targets.value = null;
    note(menu('guts', full));
    expect(A.adviceNow.value).toEqual([
      expect.objectContaining({
        kind: 'training',
        title: '근성',
        reason: '우정 쌓을 서포트 2명 이상, 실패 4%예요',
      }),
    ]);
  });
  it('비교 표의 이름 옆에 붙고, 칸 수는 그대로다. 안 눌러 본 훈련의 우정은 추측하지 않는다', () => {
    note(menu('guts', full));
    note(menu('wit'));
    const snap = published.at(-1)!;
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(isOverlaySnapshot(snap)).toBe(true);
    render(<OverlayView snap={snap} clickThrough={false} />);
    openCompare();
    expect(rowNames()).toEqual([
      '스피, 힌트!',
      '스태',
      '파워',
      '근성, 우정 쌓을 서포트 2명 이상, 힌트2+!',
      '지능, 우정 모름?',
    ]);
    expect(screen.getAllByRole('columnheader')).toHaveLength(9);
    expect(screen.getByText('발전 Pt 근성 +75 (앞으로 0), 평가회까지 3턴')).toBeTruthy();
  });
  it('종류마다 따로 끈다', async () => {
    note(menu('guts', full));
    note(menu('wit'));
    await A.setAdviceGroup('bond', false);
    expect(A.compareNow.value!.rows[3]!.marks).toMatchObject({ bond: 0, hint: true });
    await A.setAdviceGroup('hints', false);
    expect(A.compareNow.value!.rows.some((r) => r.marks)).toBe(false);
    expect(A.scenarioNow.value).not.toBeNull();
    await A.setAdviceGroup('scenario', false);
    expect(A.scenarioNow.value).toBeNull();
    expect('scenario' in published.at(-1)!).toBe(false);
  });
  it('무인도 값은 하나만 눌렀거나 훈련 비교를 꺼도 보인다', async () => {
    await A.setAdviceGroup('compare', false);
    await A.setAdviceGroup('bond', false);
    await A.setAdviceGroup('stats', false);
    note(menu('guts', full));
    const snap = published.at(-1)!;
    expect('compare' in snap || 'advice' in snap).toBe(false);
    render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.getByText('발전 Pt 근성 +75 (앞으로 0), 평가회까지 3턴')).toBeTruthy();
  });
  it('[섬 특훈] 단추는 훈련마다가 아니라 이번 턴에 마지막으로 읽은 것을 쓴다', () => {
    const special = () => M.menuReads.value.at(-1)!.islandSpecial;
    const ready = { state: 'ready', friends: 2, hint: null } as const;
    note(menu('speed', { islandSpecial: ready }));
    note(menu('guts', { islandSpecial: { state: 'ready', friends: null, hint: true } }));
    expect(special()).toEqual({ state: 'ready', friends: 2, hint: true });
    const none = { state: 'none', friends: null, hint: null } as const;
    note(menu('wit', { islandSpecial: none }));
    // 단추가 가려진 채 앞의 훈련을 다시 눌러도 옛 값으로 돌아가지 않는다
    note(menu('speed', {}));
    expect(special()).toEqual(none);
  });
  it('같은 훈련을 누른 채 [섬 특훈] 단추가 늦게 읽혀도 쓴다', () => {
    const ready = { state: 'ready', friends: 2, hint: null } as const;
    note(menu('speed', {}));
    note(menu('speed', { islandSpecial: ready }));
    expect(M.menuReads.value.at(-1)!.islandSpecial).toEqual(ready);
  });
  it('같은 턴에 가려진 채 다시 누르면 앞서 읽은 값을 쓴다', () => {
    note(menu('guts', full));
    note(menu('guts', { gains: [6, 0, 6, 18, 0], hintButtons: [null, true, null, false, null] }));
    expect(M.menuReads.value).toHaveLength(1);
    expect(M.menuReads.value[0]).toMatchObject({
      gains: [6, 0, 6, 18, 0],
      partners: full.partners,
      island: full.island,
      hintButtons: [true, true, null, false, false],
    });
  });
  it('다시 누른 훈련의 테두리가 옅어져도 앞서 본 우정을 지우지 않고, 턴이 바뀌면 비운다(D201)', () => {
    const none = [false, false, false, false, false];
    const lit = (on: boolean) =>
      menu('guts', {
        partners: [
          { ...face, type: 'guts', band: 'orange', friendship: on },
          { ...face, friendship: false },
        ],
        friendshipButtons: on ? [true, false, false, true, false] : none,
      });
    note(lit(true));
    note(lit(false));
    expect(M.menuReads.value[0]).toMatchObject({
      partners: [{ friendship: true }, { friendship: false }],
      friendshipButtons: [true, false, false, true, false],
    });
    expect(A.adviceNow.value.map((a) => a.title)).toEqual([
      '근성',
      '스피드 눌러 보기',
      '스피드가 가장 모자라요',
    ]);
    watchFrame('training-hud', null);
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    watchFrame('training-hud', null);
    expect(M.menuReads.value).toEqual([]);
    note(lit(false));
    expect(M.menuReads.value[0]!.friendshipButtons).toEqual(none);
    expect(A.adviceNow.value.some((a) => a.reason.includes('우정 훈련'))).toBe(false);
  });
  it('같은 턴에 가려진 채 다시 누르면 못 읽은 칸만 앞의 값으로 채운다(D225)', () => {
    note(menu('speed', { ...full, gains: [17, 0, 3, 0, 0], failRate: 3 }));
    note(
      menu('speed', {
        gains: [18, 0, null, 0, 0],
        skillPt: null,
        failRate: null,
        partners: [
          { ...face, band: null, bond: null, hint: null },
          { ...full.partners[1]!, type: null },
          full.partners[2]!,
        ],
        island: { gain: null, left: null, evalTurns: null },
      }),
    );
    expect(M.menuReads.value).toHaveLength(1);
    expect(M.menuReads.value[0]).toMatchObject({
      gains: [18, 0, 3, 0, 0],
      skillPt: 6,
      failRate: 3,
      partners: full.partners,
      island: full.island,
    });
    note(menu('wit'));
    expect(A.compareNow.value!.rows[0]).toMatchObject({ status: 'read', failRate: 3 });
  });
  it('무인도의 남은 양은 목표와 짝으로 잇고, 채웠으면 잇지 않는다(D225)', () => {
    const island = (x: object) =>
      menu('guts', { island: { gain: 60, evalTurns: 3, ...x } as never });
    const now = () => M.menuReads.value[0]!.island;
    note(island({ left: 30, goal: 'plan', done: false }));
    note(island({ left: null, goal: null, done: null }));
    expect(now()).toEqual({ gain: 60, left: 30, goal: 'plan', done: false, evalTurns: 3 });
    note(island({ left: 30, goal: null }));
    expect(now()).toMatchObject({ left: 30, goal: 'plan' });
    note(island({ left: 10, goal: null }));
    expect(now()).toMatchObject({ left: 10, goal: null });
    note(island({ left: null, goal: null, done: true }));
    expect(now()).toMatchObject({ left: null, goal: null, done: true });
  });
  it('새 턴의 것으로 밝혀지면 이어 쓴 상승량·실패율도 버린다(D225)', () => {
    note(menu('guts', full));
    watchFrame('training-hud', null);
    note(menu('guts', { gains: [null, 0, 9, 20, 0], skillPt: null, failRate: null }));
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    watchFrame('training-hud', null);
    expect(M.menuReads.value[0]).toMatchObject({
      gains: [null, 0, 9, 20, 0],
      skillPt: null,
      failRate: null,
    });
    // 이 턴에 다시 누르면 이 턴에 읽은 값만 잇는다
    note(menu('guts', { gains: [4, 0, null, 20, 0], failRate: 5, skillPt: null }));
    expect(M.menuReads.value[0]).toMatchObject({
      gains: [4, 0, 9, 20, 0],
      skillPt: null,
      failRate: 5,
    });
  });
  it('턴 글자보다 먼저 온 새 턴의 값에는 앞 턴의 우정이 섞이지 않는다', () => {
    note(menu('guts', full));
    watchFrame('training-hud', null);
    note(menu('guts', { hintButtons: [false, false, false, false, true] }));
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    watchFrame('training-hud', null);
    const [read] = M.menuReads.value;
    expect(read!.hintButtons).toEqual([false, false, false, false, true]);
    expect('partners' in read! || 'island' in read!).toBe(false);
  });
  it('APK 130 캡처의 정답 값: 우정 훈련은 눌렀든 안 눌렀든 추천에 나온다', async () => {
    await A.setAdviceGroup('scenario', false);
    const names = ['스피드', '스태미나', '파워', '근성', '지능'];
    let seen = 0;
    for (const [file, { island, ...x }] of Object.entries(truth130.menus)) {
      M.clearTrainingMenu();
      note({ ...x, ...(island ? { island } : {}) } as TrainingMenuRead);
      const told = A.adviceNow.value
        .filter((a) => a.kind === 'press' || a.reason.includes('우정 훈련'))
        .flatMap((a) => a.title.replace(' 눌러 보기', '').split(', '));
      const want = names.filter((_, k) => x.friendshipButtons[k]);
      expect(told.sort(), file).toEqual(want.sort());
      seen += want.length;
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('턴이 바뀌면 함께 사라진다', () => {
    note(menu('guts', full));
    watchFrame('training-hud', null);
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    watchFrame('training-hud', null);
    expect(kinds()).toEqual(['stat-gap']);
  });
  it('새 칸이 하나도 없으면(옛 기록·인식 실패) 기록도 표도 전과 같다', () => {
    note(menu('guts'));
    note(menu('wit'));
    expect(Object.keys(M.menuReads.value[0]!).sort()).toEqual(
      ['failRate', 'frame', 'gains', 'selected', 'skillPt', 'turn'].sort(),
    );
    expect(Object.keys(A.compareNow.value!).sort()).toEqual(['most', 'rows']);
    expect(A.compareNow.value!.rows.some((r) => 'marks' in r)).toBe(false);
    // 우정·힌트는 말하지 않고, 두 훈련의 상승량만 견준다
    expect(A.adviceNow.value.map((a) => a.reason)).toEqual([
      '모자란 스탯을 29만큼 채우지만 실패 4%예요',
    ]);
    const { container } = render(<OverlayView snap={published.at(-1)!} clickThrough={false} />);
    openCompare();
    expect(rowNames()).toEqual(['스피', '스태', '파워', '근성', '지능']);
    expect(container.querySelector('.training-compare--marked')).toBeNull();
  });
  it('전에 저장한 설정은 그대로 읽히고 새 종류는 켜져 있다', async () => {
    const { settingsStore } = await import('../store.ts');
    const old = { activeId: null, clickThrough: false, advice: true, adviceOff: ['stats'] };
    expect(settingsStore.schema.parse(old)).toEqual(old);
    await S.settings.update((s) => ({ ...s, adviceOff: ['stats'] }));
    expect([...A.adviceOff.value]).toEqual(['stats']);
  });
});

describe('보일 추천 고르기', () => {
  const open = async () => {
    const { LiveBar } = await import('../LiveBar.tsx');
    render(<LiveBar />);
    fireEvent.click(screen.getByRole('button', { name: m.advice.choose }));
  };
  const box = (g: keyof typeof m.advice.groups) =>
    screen.getByRole<HTMLInputElement>('checkbox', { name: m.advice.groups[g] });
  const main = () => screen.getByRole('switch', { name: m.advice.toggle });
  const isOn = () => main().getAttribute('aria-checked') === 'true';

  it('기본은 모두 켜짐. 하나를 끄면 바로 반영되고 오버레이도 따른다', async () => {
    readHud({ energy: 30 });
    expect(published.at(-1)!.advice!.map((a) => a.kind)).toEqual(['rest', 'stat-gap']);
    await open();
    for (const g of ADVICE_GROUPS) expect(box(g).checked).toBe(true);
    // 계승 인자 선택(TRN-16)은 화면을 읽을 수 있을 때까지 숨긴다
    expect(screen.queryByRole('switch', { name: m.inherit.setting })).toBeNull();
    fireEvent.click(box('condition'));
    await waitFor(() => expect(kinds()).toEqual(['stat-gap']));
    expect(published.at(-1)!.advice!.map((a) => a.kind)).toEqual(['stat-gap']);
    expect(S.settings.value.value.adviceOff).toEqual(['condition']);
  });
  it('모두 끄면 [추천 보기]가 꺼지고, 다시 켜면 모두 켜진다', async () => {
    await open();
    for (const g of ADVICE_GROUPS) {
      fireEvent.click(box(g));
      await waitFor(() => expect(box(g).checked).toBe(false));
    }
    expect(isOn()).toBe(false);
    expect(kinds()).toEqual([]);
    // 하나만 다시 켤 수도 있다
    fireEvent.click(box('events'));
    await waitFor(() => expect(isOn()).toBe(true));
    fireEvent.click(box('events'));
    await waitFor(() => expect(isOn()).toBe(false));
    fireEvent.click(main());
    await waitFor(() => expect(kinds()).toEqual(['stat-gap']));
    expect(box('condition').checked).toBe(true);
  });
  it('[추천 보기]를 껐다 켜도 고른 것은 남는다', async () => {
    await A.setAdviceGroup('stats', false);
    await open();
    fireEvent.click(main());
    await waitFor(() => expect(isOn()).toBe(false));
    expect(box('stats').disabled).toBe(true);
    fireEvent.click(main());
    await waitFor(() => expect(isOn()).toBe(true));
    expect(box('stats').checked).toBe(false);
    expect(box('events').checked).toBe(true);
  });
  it('예전 설정(칸 없음)은 모두 켜짐으로, 모르는 종류는 무시하고 남긴다', async () => {
    const { settingsStore } = await import('../store.ts');
    const old = { activeId: null, clickThrough: false, advice: true };
    expect(settingsStore.schema.parse(old)).toEqual(old);
    expect(A.adviceOff.value.size).toBe(0);
    await S.settings.update((s) => ({ ...s, adviceOff: ['future'] }));
    expect(A.adviceOff.value.size).toBe(0);
    await A.setAdviceGroup('stats', false);
    expect(S.settings.value.value.adviceOff).toEqual(['future', 'stats']);
  });
});

describe("'인식 진단'의 추천 줄", () => {
  const lines: string[] = [];
  let spy: ReturnType<typeof vi.spyOn>;
  const diagnose = async (on: boolean) => {
    const { appSettings } = await import('@uma/feature-shell/selectors');
    const mocked = appSettings as Signal<typeof appSettings.value>;
    mocked.value = { ...mocked.value, showPreview: on };
  };
  beforeEach(() => {
    lines.length = 0;
    spy = vi.spyOn(console, 'info').mockImplementation((x: string) => void lines.push(x));
  });
  afterEach(async () => {
    await diagnose(false);
    spy.mockRestore();
  });
  const press = (selected: 'speed' | 'wit', skillPt: number) =>
    M.noteTrainingMenu(
      { selected, gains: STAT_GAINS[selected], skillPt, failRate: 0 },
      latestTurn(S.state.value)!.turn,
    );
  const STAT_GAINS = { speed: [30, 0, 0, 0, 0], wit: [0, 0, 0, 0, 9] };
  const isSettings = (l: string) => l.startsWith('UmaCapture advice settings ');
  const dropSettings = () => lines.splice(0, lines.length, ...lines.filter((l) => !isSettings(l)));
  const settingsLines = () => lines.filter(isSettings);

  it('끈 종류와 레이스 자료의 수를 연결할 때와 바뀔 때만 남긴다(D502)', async () => {
    const data = await import('../data.ts');
    await A.setAdviceGroup('race', false);
    expect(settingsLines()).toEqual([]);
    try {
      await diagnose(true);
      const first = 'UmaCapture advice settings on=1 off=race races=0';
      expect(settingsLines()).toEqual([first]);
      // 추천이나 화면이 바뀌어도, 같은 것을 다시 꺼도 더 남기지 않는다
      readHud({ energy: 30 });
      await A.setAdviceGroup('race', false);
      await S.settings.update((s) => ({ ...s, clickThrough: !s.clickThrough }));
      expect(settingsLines()).toEqual([first]);
      data.races.value = [{}, {}] as never;
      await A.setAdviceGroup('events', false);
      // 모르는 종류의 글은 적지 않는다
      await S.settings.update((s) => ({ ...s, adviceOff: [...s.adviceOff!, '모르는 글'] }));
      await A.setAdviceOn(false);
      await A.setAdviceOn(true);
      expect(settingsLines().slice(1)).toEqual([
        'UmaCapture advice settings on=1 off=race races=2',
        'UmaCapture advice settings on=1 off=race,events races=2',
        'UmaCapture advice settings on=0 off=race,events races=2',
        'UmaCapture advice settings on=1 off=race,events races=2',
      ]);
      // 연결이 없으면 남기지 않고, 다시 연결하면 설정이 그대로여도 한 번 남긴다
      lines.length = 0;
      S.stopLive();
      await A.setAdviceGroup('events', true);
      expect(settingsLines()).toEqual([]);
      await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
      expect(settingsLines()).toEqual(['UmaCapture advice settings on=1 off=race races=2']);
    } finally {
      data.races.value = [];
    }
  });

  it('꺼져 있으면 남기지 않고, 켜면 추천이 바뀔 때마다 한 번 남긴다', async () => {
    press('speed', 5);
    press('wit', 5);
    expect(lines).toEqual([]);
    await diagnose(true);
    dropSettings();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^UmaCapture advice turn=31 pick=speed:fill,fail=0/);
    // 같은 추천이면 다시 남기지 않는다: 값만 바뀌거나, 이벤트 화면에 가렸다 돌아와도
    readHud({ skillPt: 101 });
    eventHeld.value = true;
    expect(A.planNow.value).toBeNull();
    eventHeld.value = false;
    expect(lines).toHaveLength(1);
    readHud({ energy: 30 });
    expect(lines).toHaveLength(2);
    // 한글이 없다: 이유의 글과 이름은 넣지 않는다
    for (const l of lines) expect(l).toMatch(/^UmaCapture [\x20-\x7e]+$/);
  });
  it('설정이 그대로여도 다시 연결하거나 진단을 껐다 켜면 한 번 더 남긴다(D502)', async () => {
    const line = 'UmaCapture advice settings on=1 off=race races=0';
    await A.setAdviceGroup('race', false);
    await diagnose(true);
    expect(settingsLines()).toEqual([line]);
    const session = S.activeId.value;
    S.stopLive();
    expect(settingsLines()).toEqual([line]);
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
    // 같은 육성을 이어도 연결이 새것이면 남긴다
    expect(S.activeId.value).toBe(session);
    expect(settingsLines()).toEqual([line, line]);
    await diagnose(false);
    expect(settingsLines()).toHaveLength(2);
    await diagnose(true);
    expect(settingsLines()).toEqual([line, line, line]);
  });
  it('턴이 막 바뀌어 앞 턴의 훈련이 남아 있는 사이에는 남기지 않는다', async () => {
    press('speed', 5);
    press('wit', 5);
    await diagnose(true);
    lines.length = 0;
    readHud({ dateText: '클래식급 4월 후반', turnsLeft: 7 }, 2);
    expect(M.menuReads.value.map((r) => r.turn)).toEqual([31, 31]);
    expect(lines).toEqual([]);
    M.clearTrainingMenu();
    expect(lines).toEqual(['UmaCapture advice turn=32 pick=n alt=n']);
  });
  it('이벤트는 그 화면이 떠 있을 때만 남긴다', async () => {
    const data = await import('../data.ts');
    const { buildEventIndex } = await import('@uma/domain/training');
    const choice = (index: number, value: number) => ({
      index,
      label: null,
      kind: 'choice',
      outcomes: [{ when: null, rewards: [{ type: 'stat', stat: 'speed', value }], raw: [] }],
    });
    const event = { id: 's1-e1', nameKo: '다른 이벤트', step: null, condition: null, jpRef: null };
    const items = [{ ...event, choices: [choice(0, 5), choice(1, 20)] }];
    const file = { items } as unknown as TrainingEventsFile;
    const index = buildEventIndex({ supports: [{ id: '30001', file }] });
    data.deckEvents.value = { key: 'k', index, attribution: '' } as never;
    const events = () => lines.filter((l) => l.includes('event='));
    try {
      await diagnose(true);
      S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, 'e9');
      expect(events()).toEqual([]);
      S.screenKind.value = 'training-event';
      expect(events()).toEqual(['UmaCapture advice event=s1-e1 choice=2 why=stat']);
      // 견줬는데 권하지 못하면 그 까닭을 부호로
      const even = [{ ...items[0]!, choices: [choice(0, 5), choice(1, 5)] }];
      const next = buildEventIndex({ supports: [{ id: '30001', file: { items: even } as never }] });
      data.deckEvents.value = { key: 'k2', index: next, attribution: '' } as never;
      expect(events().at(-1)).toBe('UmaCapture advice event=s1-e1 choice=n why=same');
    } finally {
      S.screenKind.value = null;
      data.deckEvents.value = null;
    }
  });
});
