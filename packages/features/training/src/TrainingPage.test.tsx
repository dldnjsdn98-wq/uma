// @vitest-environment jsdom
/**
 * 육성 도우미 화면의 지금 동작을 고정한다(탭·표·대화상자가 상태를 어떻게 보이고 고치는지).
 * 상태는 실제 `state.ts`를 쓰고, 데이터·캡처·다른 기능 selector만 바꿔 넣는다.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type { FeaturePageProps } from '@uma/schema';
import type { TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import type { CaptureSourceInfo } from '@uma/capture';
import type { Platform } from '@uma/platform';
import type { ComponentType } from 'preact';
import type { Signal } from '@preact/signals';
import type * as ImportNs from '@uma/feature-import/selectors';
import type * as CaptureNs from '@uma/capture';
import type * as StateNs from './state.ts';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { isFactorRun } from '@uma/domain/training';
import { toast } from '@uma/ui';
import { m } from './messages.ts';

const nameOf = (id: string) => `카드${id}`;

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const { buildEventIndex, buildSkillDictionary } = await import('@uma/domain/training');
  const event = (id: string, nameKo: string): TrainingEvent => ({
    id,
    nameKo,
    step: id.endsWith('2') ? 2 : null,
    condition: null,
    jpRef: null,
    choices: [
      {
        index: 0,
        label: '천천히',
        kind: 'choice',
        outcomes: [
          {
            when: null,
            rewards: [
              { type: 'stat', stat: 'speed', value: 10 },
              { type: 'skillHint', skillId: '200762', nameKo: '외장 탱크', hintLv: 1 },
            ],
            raw: [],
          },
          // 조건 하나에 힌트가 여럿. 목표 스킬은 뒤에 있다
          ...(id === 's2'
            ? [
                {
                  when: '달성 보상',
                  rewards: [
                    { type: 'skillHint' as const, skillId: null, nameKo: '모르는 스킬', hintLv: 2 },
                    {
                      type: 'skillHint' as const,
                      skillId: '200762',
                      nameKo: '외장 탱크',
                      hintLv: 2,
                    },
                  ],
                  raw: [],
                },
              ]
            : []),
        ],
      },
      {
        index: 1,
        label: null,
        kind: 'choice',
        outcomes: [
          { when: '대성공', rewards: [{ type: 'skillPt', value: 20 }], raw: [] },
          { when: '성공', rewards: [{ type: 'energy', value: -20, max: -5 }], raw: [] },
        ],
      },
    ],
  });
  const file = {
    schemaVersion: 1,
    meta: {},
    attribution: { text: '이벤트 데이터 출처', url: 'u', checkedAt: '2026-12-10' },
    owner: { kind: 'support', id: '30001' },
    idCheck: { status: 'match', invenName: 'x' },
    commonEventIds: [],
    items: [event('s1', '모퉁이에선 조심할게요!'), event('s2', '다른 이벤트')],
  } as unknown as TrainingEventsFile;
  const index = buildEventIndex({
    supports: [{ id: '30001', file }, null, null, null, null, null],
  });
  const loadFailed = signal({ base: false, events: false });
  return {
    catalog: signal(null),
    skills: signal(
      buildSkillDictionary([
        { id: '200762', name: '외장 탱크', cost: 180 },
        { id: '200012', name: '좋은 출발', cost: 1200 },
      ]),
    ),
    tiers: signal(null),
    skillNames: signal([]),
    deckEvents: signal({ key: 'k', index, attribution: '이벤트 데이터 출처' }),
    scenarios: signal([]),
    loadFailed,
    retryLoad: async () => {
      loadFailed.value = { base: false, events: false };
    },
    races: signal([
      {
        id: '1',
        nameKo: '청엽상',
        grade: 'G2',
        terrain: 'turf',
        distance: 2400,
        schedule: [{ year: 2, month: 4, half: 2 }],
      },
    ]),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: nameOf, support: nameOf, cardName: nameOf, supportName: nameOf },
  };
});
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  // 실제처럼 끊을 때까지 돈다
  createCapturePipeline: () => ({
    run: () => new Promise<void>(() => {}),
    pause() {},
    resume() {},
    stop() {},
  }),
}));
vi.mock('@uma/feature-skill-budget/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { budgetPlan: signal(null) };
});
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-import/selectors', async (orig) => {
  const { signal } = await import('@preact/signals');
  const real = await orig<typeof ImportNs>();
  return { ...real, liveFound: signal({ running: false, count: 0 }) };
});
vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { deckSelection: signal(null), factorExcluded: signal(null) };
});
vi.mock('@uma/feature-planner/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { plannerTrainings: signal([]) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeGoalProfile: signal({
      index: { '200762': 0 },
      skills: [{ grade: 'core' }],
      statProfile: { weights: [30, 20, 25, 10, 15] },
    }),
  };
});

const started: unknown[][] = [];
/** 기억한 창의 이름, 그 창이 지금 있는지(없으면 start()가 null) */
let rememberedWindow: string | null = null;
let windowOpen = true;
const capture = {
  picker: 'app' as const,
  listSources: async () => [{ id: 'w1', name: '게임 창', remembered: true } as CaptureSourceInfo],
  start: async (...args: unknown[]) => {
    started.push(args);
    return args.length || windowOpen ? { kind: 'window', stop() {} } : null;
  },
  remembered: async () => rememberedWindow,
};
const platform = {
  kind: 'desktop',
  capabilities: new Set(),
  has: () => false,
  info: { appVersion: '0', os: 'test' },
  capture,
} as unknown as Platform;

let S: typeof StateNs;
let Page: ComponentType<FeaturePageProps>;
const show = () => render(<Page {...({} as FeaturePageProps)} />);
const tab = (label: string) => fireEvent.click(screen.getByRole('tab', { name: label }));
const btn = (name: string | RegExp) => screen.getByRole('button', { name });

const hud = (turn: string, stats: number[], pt: number) => ({
  kind: 'hud' as const,
  dateText: turn,
  stats,
  skillPt: pt,
  moodText: '호조',
  energy: 70,
  turnsLeft: 12,
});

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  Page = (await import('./TrainingPage.tsx')).default;
});
beforeEach(async () => {
  await S.startSession({ trainee: '100101', supports: ['30001'] });
  // 처음부터 본 육성
  S.append({ kind: 'deck-seen', deck: {} }, 'start');
  S.append(hud('클래식급 4월 전반', [300, 200, 250, 150, 220], 340), 'h1');
  S.append(hud('클래식급 4월 후반', [1320, 210, 250, 150, 225], 1340), 'h2');
  S.append({ kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a', 'b'] }, 'e1');
  S.append({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, 'n1');
});
afterEach(async () => {
  cleanup();
  toast.clear();
  rememberedWindow = null;
  windowOpen = true;
  S.stopLive();
  for (const r of [...S.records.value]) await S.removeSession(r.id);
});

describe('육성 도우미 화면', () => {
  it('세션이 없으면 [게임 화면 연결]을 앞세우고, [직접 시작]으로도 세션을 만든다(B4)', async () => {
    await S.removeSession(S.activeId.value!);
    show();
    expect(screen.getByText(m.empty)).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(btn(m.connect).className).toContain('primary');
    expect(btn(m.startManual).className).not.toContain('primary');
    fireEvent.click(btn(m.startManual));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: m.deck.save }));
    await waitFor(() => expect(S.activeId.value).not.toBeNull());
  });

  it('화면 인식으로 시작된 육성에서도 [덱 고치기]로 목적과 출주표를 정하고, 다시 열면 남아 있다', async () => {
    await S.startSession();
    S.append(
      {
        kind: 'hud',
        dateText: '클래식급 4월 전반',
        turnsLeft: 12,
        stats: [300, 200, 250, 150, 220],
        skillPt: 340,
        moodText: null,
        energy: 80,
      },
      'c1:hud:h1',
    );
    show();
    const dialog = () => within(screen.getByRole('dialog'));
    const click = (name: string) => fireEvent.click(dialog().getByRole('button', { name }));
    fireEvent.click(btn(m.deck.edit));
    click(m.plan.purposes.factor);
    click('출주표');
    fireEvent.click(
      within(dialog().getByRole('group', { name: '클래식 4월 후반' })).getAllByRole('checkbox')[0]!,
    );
    click(m.deck.apply);
    expect(S.state.value).toMatchObject({
      purpose: 'factor',
      entries: [{ turn: 32, raceId: '1' }],
    });
    expect(S.state.value.turns).toHaveLength(1);
    fireEvent.click(btn(m.deck.edit));
    expect(dialog().getByRole('button', { name: '출주표 1개' })).toBeTruthy();
    // 바꾸지 않고 [반영]하면 목적과 출주표는 다시 적지 않는다
    const kinds = () => S.activeLog.value.filter((e) => /race-entries|set-purpose/.test(e.kind));
    click(m.deck.apply);
    expect(kinds()).toHaveLength(2);
  });

  it('인자작 덱을 불러와 시작한 뒤 덱 화면에서 다른 덱을 골라도, 이 육성의 덱·선택지·목적은 그대로다', async () => {
    const { deckSelection } = (await import('@uma/feature-deck/selectors')) as unknown as {
      deckSelection: { value: unknown };
    };
    const deck = (trainee: string, first: string) => ({
      trainee,
      mainDeck: [null, null, null, null, null, null],
      factorDeck: [first, '30002', '30003', '30004', '30005', '30006'],
      eventChoices: [{ cardId: first, eventId: 's1', choiceIndex: 0, skillIds: [] }],
    });
    await S.closeSession();
    deckSelection.value = deck('100201', '30001');
    show();
    fireEvent.click(btn(m.startManual));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('불러오기'), { target: { value: 'factor' } });
    fireEvent.click(dialog.getByRole('button', { name: m.deck.save }));
    await waitFor(() => expect(S.state.value.purpose).toBe('factor'));
    const run = () => {
      const { deck: d, planned, purpose } = S.state.value;
      return {
        d,
        planned,
        purpose,
        factor: isFactorRun(S.state.value, deckSelection.value as never),
      };
    };
    const before = run();
    expect(before).toMatchObject({ d: { trainee: '100201' }, factor: true });
    expect(before.planned).toHaveLength(1);
    deckSelection.value = { ...deck('100301', '30010'), mainDeck: before.d.supports };
    expect(run()).toEqual(before);
    deckSelection.value = null;
    expect(run()).toEqual(before);
  });

  it('덱과 함께 정한 목적은 다른 덱을 불러오면 바뀌고, 직접 고른 목적은 그대로다', async () => {
    const { deckSelection } = (await import('@uma/feature-deck/selectors')) as unknown as {
      deckSelection: { value: unknown };
    };
    const six = ['30001', '30002', '30003', '30004', '30005', '30006'];
    deckSelection.value = { trainee: null, mainDeck: six, factorDeck: six, eventChoices: [] };
    show();
    const edit = (source: string | null, press?: string) => {
      fireEvent.click(btn(m.deck.edit));
      const dialog = within(screen.getByRole('dialog'));
      if (press) fireEvent.click(dialog.getByRole('button', { name: press }));
      if (source)
        fireEvent.change(dialog.getByLabelText('불러오기'), { target: { value: source } });
      fireEvent.click(dialog.getByRole('button', { name: m.deck.apply }));
      return S.state.value.purpose;
    };
    expect(edit('main')).toBe('main');
    expect(edit('factor')).toBe('factor');
    expect(edit(null, m.plan.purposes.main)).toBe('main');
    expect(edit('factor')).toBe('main');
    deckSelection.value = null;
  });

  it('부모 카드를 바꾸면 맞지 않는 인자 개체의 연결을 푼다. 개체를 모르거나 맞으면 그대로다(D411)', async () => {
    const { factorIndividuals } = await import('@uma/feature-factors/selectors');
    const { plannerTrainings } = (await import('@uma/feature-planner/selectors')) as unknown as {
      plannerTrainings: { value: unknown };
    };
    const cards: Record<string, string | null> = { dad: '100201', mom: '100301', blank: null };
    const spy = vi
      .spyOn(factorIndividuals, 'byId')
      .mockImplementation(((id: string) =>
        id in cards ? { id, cardId: cards[id], factors: [] } : undefined) as never);
    show();
    /** 가계도에서 부모 카드만 불러와 [반영]한다. null이면 덱은 그대로 두고 [반영]만 */
    const edit = (parents: (string | null)[] | null) => {
      plannerTrainings.value = parents
        ? [{ index: 0, depth: 0, trainee: '100101', parents, parentIndividuals: [null, null] }]
        : [];
      fireEvent.click(btn(m.deck.edit));
      const dialog = within(screen.getByRole('dialog'));
      if (parents)
        fireEvent.change(dialog.getByLabelText('불러오기'), { target: { value: 'plan:0' } });
      fireEvent.click(dialog.getByRole('button', { name: m.deck.apply }));
      return S.state.value.parentLinks;
    };
    act(() => {
      S.editDeck({ parents: ['100201', null] });
      S.linkParent(0, 'dad');
      S.linkParent(1, 'mom');
    });
    // 비어 있던 칸에 맞는 카드
    expect(edit(['100201', '100301'])).toEqual(['dad', 'mom']);
    expect(edit(['100401', '100301'])).toEqual([null, 'mom']);
    // 인자 평가를 불러오기 전이거나 개체의 카드를 모른다
    act(() => {
      S.linkParent(0, 'not-loaded');
      S.linkParent(1, 'blank');
    });
    expect(edit(['100201', '100401'])).toEqual(['not-loaded', 'blank']);
    // 다른 카드의 개체를 사용자가 직접 연결했으면, 부모를 바꾸지 않은 [반영]으로 풀지 않는다
    act(() => S.linkParent(0, 'mom'));
    expect(edit(null)).toEqual(['mom', 'blank']);
    plannerTrainings.value = [];
    spy.mockRestore();
  });

  it('덱을 고치는 사이 새 육성으로 넘어가면 창을 닫고 새 기록에 적지 않는다', async () => {
    show();
    fireEvent.click(btn(m.deck.edit));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: m.plan.purposes.factor }),
    );
    await act(async () => void (await S.startSession()));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(S.state.value.purpose).toBeNull();
    toast.clear();
    // 새 기록에서 다시 열 수 있다
    fireEvent.click(btn(m.deck.edit));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('머리에는 지금 턴, 스탯·Pt·의욕은 진행 탭 맨 위', () => {
    const { container } = show();
    const heads = () => [...container.querySelectorAll('.training-head')].map((e) => e.textContent);
    expect(heads()).toHaveLength(1);
    expect(heads()[0]).toContain('클래식 4월 후반');
    expect(heads()[0]).toContain('남은 턴 12');
    tab(m.tabs.progress);
    for (const t of ['1,320', '1,340', '양호']) expect(heads()[1]).toContain(t);
  });

  it('진행: 최신 턴이 위, 변화량·추정 행동, 목표 비중. [고치기]로 그 턴을 고친다', () => {
    show();
    tab(m.tabs.progress);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('td, th')!.textContent)).toEqual([
      '클래식 4월 후반',
      '클래식 4월 전반',
    ]);
    expect(rows[0]!.textContent).toContain('1,320 +1020');
    expect(screen.getByText(m.timeline.goal)).toBeTruthy();
    fireEvent.click(within(rows[1]!).getByRole('button', { name: m.timeline.edit }));
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('스피드') as HTMLInputElement;
    expect(input.value).toBe('300');
    fireEvent.input(input, { target: { value: '3x10' } });
    fireEvent.click(within(dialog).getByRole('button', { name: m.deck.apply }));
    expect(S.activeLog.value.at(-1)).toMatchObject({
      kind: 'set-turn',
      turn: 31,
      stats: [310, 200, 250, 150, 220],
      skillPt: 340,
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('진행: 결과 인자는 이름이 있는 것만', () => {
    const f = { kind: 'factor' as const, stars: 3 as const, color: 'blue' as const };
    S.append({ ...f, name: '스피드', conflict: false }, 'f1');
    S.append({ ...f, name: null, conflict: false }, 'f2');
    show();
    tab(m.tabs.progress);
    expect(screen.getByText('스피드 ★★★')).toBeTruthy();
    expect(screen.getByText(m.factors.title)).toBeTruthy();
  });

  it('힌트: 목표 스킬이 위, ±로 Lv을 고치고 [힌트 추가]로 더한다', () => {
    S.setHint('200012', 3);
    show();
    tab(m.tabs.now);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows[0]!.textContent).toContain('외장 탱크');
    expect(rows[0]!.textContent).toContain(m.grades['core']!);
    expect(rows[1]!.textContent).toContain(m.hints.manual);
    fireEvent.click(btn('외장 탱크 +1'));
    expect(S.state.value.hints['200762']!.hintLv).toBe(2);
    fireEvent.click(btn('좋은 출발 -1'));
    expect(S.state.value.hints['200012']!.hintLv).toBe(2);
    fireEvent.click(btn(m.hints.add));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('option', { name: /외장 탱크/ }));
    expect(S.state.value.hints['200762']!.hintLv).toBe(3);
  });

  it('힌트를 고치는 동안 줄의 순서를 두고, 떠났다 돌아오면 다시 정렬한다', () => {
    S.setHint('200012', 2);
    S.setHint('900001', 1);
    show();
    tab(m.tabs.now);
    const order = () =>
      within(screen.getByRole('table'))
        .getAllByRole('row')
        .slice(1)
        .map((r) =>
          ['외장 탱크', '좋은 출발', '900001', '900002'].find((x) => r.textContent!.includes(x)),
        );
    expect(order()).toEqual(['외장 탱크', '좋은 출발', '900001']);
    for (let i = 0; i < 3; i++) fireEvent.click(btn('900001 +1'));
    expect(S.state.value.hints['900001']!.hintLv).toBe(4);
    expect(order()).toEqual(['외장 탱크', '좋은 출발', '900001']);
    // 그사이 받은 힌트는 맨 아래에
    act(() => S.setHint('900002', 5));
    expect(order()).toEqual(['외장 탱크', '좋은 출발', '900001', '900002']);
    tab(m.tabs.progress);
    tab(m.tabs.now);
    expect(order()).toEqual(['외장 탱크', '900002', '900001', '좋은 출발']);
  });

  it('[육성 끝내기]를 잘못 눌러도 [이어서 하기]로 되살린다(D340)', async () => {
    show();
    fireEvent.click(btn(m.end));
    expect(S.state.value.ended).toBe(true);
    expect(screen.queryByRole('button', { name: m.end })).toBeNull();
    // 새 기록으로 넘어갔다가 기록에서 다시 열어도 할 수 있다
    const old = S.activeId.value!;
    await act(async () => void (await S.startSession()));
    expect(screen.queryByRole('button', { name: m.reopen })).toBeNull();
    await act(() => S.openSession(old));
    fireEvent.click(btn(m.reopen));
    expect(S.state.value.ended).toBe(false);
    expect(btn(m.end)).toBeTruthy();
    // 바로 되돌리기: 누른 그 기록에만 듣는다
    fireEvent.click(btn(m.end));
    const note = toast.visible.value.find((t) => t.message === m.endDone)!;
    act(() => note.action!.onClick());
    expect(S.state.value.ended).toBe(false);
  });

  it("'확인 필요'인 힌트는 [맞음]으로 푼다. Lv은 그대로다(D198)", () => {
    S.append({ kind: 'hint', text: '좋은 출빌의 힌트 Lv이 2 올랐다!' }, 'n2');
    show();
    expect(S.state.value.hints['200012']).toMatchObject({ hintLv: 2, uncertain: true });
    expect(screen.getByText(m.hints.check)).toBeTruthy();
    fireEvent.click(btn(m.hints.confirmLabel('좋은 출발')));
    expect(S.state.value.hints['200012']).toMatchObject({ hintLv: 2, uncertain: false });
    expect(screen.queryByText(m.hints.check)).toBeNull();
  });

  it('배운 스킬은 맨 아래에 획득으로 보이고 필요 Pt가 빈다(D180)', () => {
    S.setHint('200012', 3);
    S.setAcquired('200762', true);
    show();
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows[0]!.textContent).toContain('좋은 출발');
    expect(rows[0]!.textContent).not.toContain(m.deckSkills.acquired);
    expect(rows[1]!.textContent).toContain('외장 탱크');
    expect(rows[1]!.textContent).toContain(m.deckSkills.acquired);
    expect(rows[1]!.textContent).not.toContain('162');
  });

  it('거듭 읽은 못 맞춘 이벤트는 한 줄이고, 고르기와 무시가 모두에 적용된다(D180)', () => {
    const lost = (key: string, title: string, ...choices: string[]) =>
      S.append({ kind: 'event', title, choices }, key);
    lost('x1', '스틸 인 러브 등장!', '함께 달리자', '오늘은 쉬자');
    lost('x2', '스틸 안 러브 등장!');
    lost('x3', '스틸 인 러브 등장!');
    lost('y1', '무인도 프로젝트, 시동!');
    lost('y2', '무인도 프로젝트, 시동!', '섬을 둘러본다', '집을 짓는다');
    show();
    tab(m.tabs.events);
    expect(screen.getAllByRole('button', { name: m.review.reject })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: m.review.reject })[1]!);
    expect(S.state.value.rejected).toEqual(['y1', 'y2']);
    fireEvent.click(btn(m.review.eventPick));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('option', { name: /다른 이벤트/ }),
    );
    expect(S.state.value.unresolved).toEqual([]);
    expect(S.state.value.seen['s2']).toBeTruthy();
  });

  it('남은 이벤트: 카드별 남은 수, 발생 체크, 못 맞춘 이벤트 고르기·무시', () => {
    S.append({ kind: 'event', title: '전혀 모르는 제목', choices: ['가자!', '쉬자!'] }, 'e2');
    // 고를 것이 없는 이벤트는 보이지 않는다(D194)
    S.append({ kind: 'event', title: '레이스를 마치고', choices: [] }, 'e3');
    show();
    tab(m.tabs.events);
    const owner = () => btn(/카드30001.*남음/);
    expect(owner().textContent).toContain('1/2 남음');
    fireEvent.click(screen.getByRole('checkbox', { name: '다른 이벤트 (2)' }));
    expect(S.state.value.seen['s2']).toBeTruthy();
    fireEvent.click(btn(m.review.eventPick));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('option', { name: /다른 이벤트/ }),
    );
    expect(S.activeLog.value.at(-1)).toMatchObject({
      kind: 'assign-event',
      target: 'e2',
      eventId: 's2',
    });
    expect(screen.queryByText('전혀 모르는 제목')).toBeNull();
    expect(screen.queryByText('레이스를 마치고')).toBeNull();
    expect(screen.queryByText(m.review.title)).toBeNull();
    fireEvent.click(owner());
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('남은 이벤트: 못 읽고 지나간 단계는 지우지 않고 지나감으로 표시하며, 직접 체크할 수 있다(D233)', async () => {
    const { deckEvents } = await import('./data.ts');
    const { buildEventIndex } = await import('@uma/domain/training');
    const old = deckEvents.value!;
    // 앞 이벤트를 1단계로 둔다
    const items = old.index.all.map(({ event: e }) => (e.id === 's1' ? { ...e, step: 1 } : e));
    const file = { items } as unknown as TrainingEventsFile;
    const index = buildEventIndex({ supports: [{ id: '30001', file }] });
    deckEvents.value = { ...old, index };
    try {
      S.markEvent('s1', false);
      S.markEvent('s2', true);
      show();
      tab(m.tabs.events);
      expect(btn(/카드30001.*남음/).textContent).toContain('0/2 남음');
      const first = () => screen.getByRole('checkbox', { name: '모퉁이에선 조심할게요! (1)' });
      const row = () => first().closest('li')!;
      expect(within(row()).getByText(m.missing.gone)).toBeTruthy();
      fireEvent.click(first());
      expect(S.state.value.seen['s1']).toBeTruthy();
      expect(within(row()).queryByText(m.missing.gone)).toBeNull();
    } finally {
      deckEvents.value = old;
    }
  });

  it('이벤트 선택지: 조건이 붙은 칩은 뒤에 있는 목표 스킬에도 별을 붙인다', () => {
    S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, 'e9');
    show();
    tab(m.tabs.now);
    const chip = (text: string) => screen.getByText(text).closest('.uma-chip')!;
    const both = '힌트 모르는 스킬 Lv2 · 힌트 외장 탱크 Lv2 (달성 보상)';
    expect(chip(both).querySelector('svg')).toBeTruthy();
    expect(chip('스피드 +10').querySelector('svg')).toBeNull();
  });

  it('이벤트 선택지 추천(TRN-15): 앱과 오버레이가 같은 이유를 보이고, [추천 보기]를 끄면 없다', async () => {
    const { setAdviceOn } = await import('./advice/advice-state.ts');
    const { choiceNow } = await import('./overlay-state.ts');
    const { deckEvents } = await import('./data.ts');
    const { OverlayView } = await import('./Overlay.tsx');
    const { overlaySnapshot } = await import('./overlay-model.ts');
    // 아직 못 받은 핵심 스킬로
    S.setHint('200762', 0);
    S.append({ kind: 'event', title: '다른 이벤트', choices: ['가', '나'] }, 'e9');
    show();
    tab(m.tabs.now);
    const reason = m.choice.hint("핵심 '외장 탱크'");
    expect(screen.getByText(reason).closest('.training-choice')!.textContent).toContain('천천히');
    expect(screen.getAllByText(m.choice.mark)).toHaveLength(1);
    // 나머지 선택지도 그대로 보인다
    expect(screen.getByText('선택지 2')).toBeTruthy();
    cleanup();
    const snap = (choice = choiceNow.value) =>
      overlaySnapshot({
        state: S.state.value,
        live: 'on',
        eventOnScreen: true,
        events: deckEvents.value!.index,
        skills: null,
        profile: null,
        names: null,
        attribution: null,
        choice,
      });
    // 추천이 뒤의 선택지여도 맨 앞에 온다(낮은 패널, T24)
    const second = { ...choiceNow.value!, choiceIndex: choiceNow.value!.choiceIndex + 1 };
    expect(snap(second).event!.choices.map((c) => [c.label, c.advice])).toEqual([
      ['선택지 2', reason],
      [expect.stringContaining('천천히'), undefined],
    ]);
    render(<OverlayView snap={snap()} clickThrough={false} />);
    expect(screen.getByText(reason).closest('.training-choice')!.textContent).toContain('천천히');
    cleanup();
    // 힌트를 받은 뒤: 이벤트 화면에서 읽은 체력으로만 권한다(턴 기록의 체력은 쓰지 않는다)
    S.setHint('200762', 1);
    expect(choiceNow.value).toBeNull();
    S.setHint('200762', 0);
    await setAdviceOn(false);
    expect(snap().event!.choices.some((c) => c.advice)).toBe(false);
    show();
    tab(m.tabs.now);
    expect(screen.queryByText(m.choice.mark)).toBeNull();
    await setAdviceOn(true);
  });

  it('이벤트 선택지: 결과·확률 표시. 못 찾은 이벤트는 저장·고르기', () => {
    show();
    tab(m.tabs.now);
    expect(screen.getByText('모퉁이에선 조심할게요!')).toBeTruthy();
    expect(screen.getByText('스피드 +10')).toBeTruthy();
    expect(screen.getByText('선택지 2')).toBeTruthy();
    expect(screen.getByText(m.helper.branched)).toBeTruthy();
    cleanup();
    // 고를 것이 없으면(훈련 이름, 이야기) 못 찾았다고 알리지 않는다(D141)
    S.append({ kind: 'event', title: '괴짜 기자, 등장!?', choices: [] }, 'e1b');
    show();
    tab(m.tabs.now);
    expect(screen.getByText(`${m.helper.noChoice}: 괴짜 기자, 등장!?`)).toBeTruthy();
    expect(screen.queryByText(new RegExp(m.helper.unmatched))).toBeNull();
    cleanup();
    const choices = ['오늘은 여기까지 하자', '물 주는 거 도와줄까?'];
    S.append({ kind: 'event', title: '전혀 모르는 제목', choices }, 'e2');
    show();
    tab(m.tabs.now);
    expect(screen.getByText(`${m.helper.unmatched}: 전혀 모르는 제목`)).toBeTruthy();
    fireEvent.click(btn(m.myEvents.saveThis));
    expect(S.saveEventOpen.value).toBe(true);
    S.closeSaveEvent();
  });

  it('이벤트 선택지: 덱에서 정한 선택지를 맨 앞에, 놓친 스킬은 아래에(TRN-11)', () => {
    S.setPlannedChoices([
      { cardId: '30001', eventId: 's1', choiceIndex: 1, skillIds: [] },
      { cardId: '30001', eventId: 's2', choiceIndex: 0, skillIds: ['200012'] },
    ]);
    const { container } = show();
    const choices = [...container.querySelectorAll('.training-choice')];
    expect(choices.map((c) => c.textContent!.includes(m.planned.mark))).toEqual([true, false]);
    expect(choices[0]!.textContent).toContain('선택지 2');
    expect(choices[0]!.textContent).toContain(m.planned.chain);
  });

  it('놓친 스킬은 지난 이벤트가 접혀도 보이고, 출처는 맨 끝이다(TRN-11, B4)', async () => {
    // 힌트를 못 읽은 세션
    await S.startSession({ trainee: '100101', supports: ['30001'] });
    S.append({ kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a', 'b'] }, 'e1');
    S.setPlannedChoices([{ cardId: '30001', eventId: 's1', choiceIndex: 0, skillIds: ['200762'] }]);
    const { container } = show();
    expect(screen.queryByRole('region', { name: m.planned.missed })).toBeNull();
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
    S.append(hud('클래식급 5월 전반', [1330, 210, 250, 150, 225], 1350), 'h3');
    clock.mockRestore();
    const past = await screen.findByRole('button', { name: /지난 이벤트: 모퉁이에선/ });
    expect(past.getAttribute('aria-expanded')).toBe('false');
    const missed = screen.getByRole('region', { name: m.planned.missed });
    expect(missed.textContent).toContain('외장 탱크');
    expect(missed.closest('[hidden], .uma-collapsible')).toBeNull();
    const text = container.textContent!;
    const credit = text.indexOf('이벤트 데이터 출처');
    expect(credit).toBeGreaterThan(text.indexOf('외장 탱크'));
    expect(text.endsWith('이벤트 데이터 출처')).toBe(true);
  });

  it('기록: 지금 세션 표시, 지우기 전에 묻는다', async () => {
    await S.persistNow();
    show();
    tab(m.tabs.records);
    const row = within(screen.getByRole('table')).getAllByRole('row')[1]!;
    for (const t of ['카드100101', m.records.current, '클래식 4월 후반', '2155'])
      expect(row.textContent).toContain(t);
    fireEvent.click(within(row).getByRole('button', { name: m.records.remove }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(m.records.removeConfirm);
    fireEvent.click(within(dialog).getByRole('button', { name: m.records.remove }));
    await waitFor(() => expect(S.records.value).toEqual([]));
  });

  it('시작만 하고 읽은 것이 없으면 연결을 앞세우고 빈 스탯은 숨긴다. 읽으면 사라진다(B4)', async () => {
    await S.startSession();
    const { container } = show();
    expect(screen.getByText(m.waiting)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: m.connect })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: m.video })).toHaveLength(1);
    expect(container.querySelector('.training-head')!.textContent).not.toContain('—');
    S.append(hud('클래식급 4월 전반', [300, 200, 250, 150, 220], 340), 'h1');
    await waitFor(() => expect(screen.queryByText(m.waiting)).toBeNull());
    expect(screen.getAllByRole('button', { name: m.connect })).toHaveLength(1);
    expect(container.querySelector('.training-head')!.textContent).toContain('클래식 4월 전반');
  });

  it('손으로 적기 시작하면 연결 안내가 비킨다(B4)', async () => {
    await S.startSession();
    show();
    expect(screen.getByText(m.waiting)).toBeTruthy();
    S.setHint('200012', 1);
    await waitFor(() => expect(screen.queryByText(m.waiting)).toBeNull());
  });

  it('지나간 이벤트는 지금 선택지로 보이지 않고 접힌다(B4)', async () => {
    show();
    expect(screen.getByText('천천히')).toBeTruthy();
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
    S.append(hud('클래식급 5월 전반', [1330, 210, 250, 150, 225], 1350), 'h3');
    clock.mockRestore();
    const past = await screen.findByRole('button', { name: /지난 이벤트: 모퉁이에선/ });
    expect(past.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText(m.helper.none)).toBeTruthy();
  });

  it('탭 4개: 처음은 지금(선택지 → 힌트), 기록에 내 이벤트가 함께 있다(B4)', () => {
    show();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      '지금',
      '남은 이벤트',
      '진행',
      '기록',
    ]);
    const now = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(now.indexOf(m.now.event)).toBeLessThan(now.indexOf(m.now.hints));
    tab(m.tabs.records);
    expect(screen.getByRole('region', { name: m.myEvents.list })).toBeTruthy();
  });

  it('자료를 못 불러오면 알리고 [다시 시도]로 다시 읽는다', async () => {
    const data = await import('./data.ts');
    show();
    expect(screen.queryByText(m.load.events)).toBeNull();
    data.loadFailed.value = { base: false, events: true };
    expect(await screen.findByText(m.load.events)).toBeTruthy();
    data.loadFailed.value = { base: true, events: true };
    expect(await screen.findByText(m.load.base)).toBeTruthy();
    fireEvent.click(btn(m.load.retry));
    await waitFor(() => expect(screen.queryByText(m.load.base)).toBeNull());
  });

  it('추천 구입은 지금 육성의 것만 보이고, 힌트가 없어도 받을 수 있다(B19 1차 검수)', async () => {
    const { intents } = await import('@uma/runtime');
    const { budgetPlan } = await import('@uma/feature-skill-budget/selectors');
    const plan = budgetPlan as unknown as Signal<unknown>;
    const off = intents.register('test', {
      'skillBudget.importCandidates': async () => ({ added: 0, updated: 0, unknown: [] }),
    });
    plan.value = {
      runId: S.activeId.value,
      points: 1340,
      pointsState: 'confirmed',
      error: null,
      relaxed: null,
      picks: [{ skillId: '200762', name: '외장 탱크', cost: 126, why: 'value' }],
      cost: 126,
      remaining: 1214,
      balanceMet: true,
    };
    show();
    expect(screen.getByText(m.hints.planPoints(126, 1214))).toBeTruthy();
    expect(screen.getByText('외장 탱크 126')).toBeTruthy();
    // 산 뒤로 Pt를 다시 읽지 못했으면 남는 Pt를 말하지 않는다
    S.append(
      { kind: 'skill-seen', name: '외장 탱크', hintLv: null, cost: null, acquired: true },
      'c1:learned1:0',
    );
    await waitFor(() => expect(screen.queryByText(m.hints.planPoints(126, 1214))).toBeNull());
    expect(screen.getByText(m.hints.planOld)).toBeTruthy();
    // 이미 산 스킬이 살 것으로 남아 보이지 않는다(2차 검수)
    expect(screen.queryByText('외장 탱크 126')).toBeNull();
    // 직접 적은 Pt로 받은 추천도 같고, Pt를 다시 읽은 뒤에도 산 것은 권하지 않는다(3차 검수)
    plan.value = { ...(plan.value as object), pointsState: 'manual', points: 700 };
    await waitFor(() => expect(screen.getByText(m.hints.planOld)).toBeTruthy());
    expect(screen.queryByText('외장 탱크 126')).toBeNull();
    S.append(hud('클래식급 4월 후반', [1320, 210, 250, 150, 225], 1214), 'b0');
    await waitFor(() => expect(S.ptSpent.value).toBe(false));
    expect(screen.queryByText('외장 탱크 126')).toBeNull();
    // 산 것을 뺀 추천이면 보인다
    const picks = [{ skillId: '1', name: '다른 스킬', cost: 100, why: 'value' }];
    plan.value = { ...(plan.value as object), picks };
    await waitFor(() => expect(screen.getByText('다른 스킬 100')).toBeTruthy());
    // 다른 육성: 힌트는 없고 Pt만 있다
    await S.startSession({});
    S.append(hud('클래식급 4월 전반', [300, 200, 250, 150, 220], 90), 'b1');
    await waitFor(() => expect(screen.queryByText(m.hints.planTitle)).toBeNull());
    expect(btn(m.hints.plan)).toBeTruthy();
    expect(btn(m.hints.budget)).toBeTruthy();
    plan.value = null;
    off();
  });

  it('보내기에 실패하면 무엇이 안 됐는지 알린다(D5)', async () => {
    const { intents } = await import('@uma/runtime');
    const fail = async () => {
      throw new Error('x');
    };
    const off = intents.register('test', {
      'skillBudget.importCandidates': fail,
      'factors.addIndividual': fail,
    });
    S.append({ kind: 'factor', name: '스피드', stars: 3, color: 'blue', conflict: false }, 'f1');
    show();
    fireEvent.click(btn(m.hints.plan));
    fireEvent.click(btn(m.hints.budget));
    tab(m.tabs.progress);
    fireEvent.click(btn(m.factors.send));
    await waitFor(() =>
      expect(toast.visible.value.map((t) => t.message)).toEqual(
        expect.arrayContaining([m.factors.failed, m.hints.planFailed, m.hints.budgetFailed]),
      ),
    );
    off();
    toast.clear();
  });

  it('세션 닫기 단추의 이름은 하는 일과 같다(D5)', async () => {
    show();
    fireEvent.click(btn('육성 닫기'));
    await waitFor(() => expect(S.activeId.value).toBeNull());
  });

  it('끝낸 뒤에도 연결은 남고, [새 육성 시작]으로 이어 간다(D87)', async () => {
    show();
    fireEvent.click(btn(m.connect));
    fireEvent.click(await screen.findByText('게임 창'));
    await screen.findByText(m.live.preparing);
    started.length = 0;
    const before = S.activeId.value;
    fireEvent.click(btn(m.end));
    expect(await screen.findByText(m.live.nextRun)).toBeTruthy();
    expect(S.live.value).not.toBeNull();
    fireEvent.click(btn(m.live.startNext));
    // 여는 동안에는 다시 누를 수 없다(D447)
    await waitFor(() =>
      expect(
        screen.queryByRole<HTMLButtonElement>('button', { name: m.live.startNext })?.disabled,
      ).not.toBe(false),
    );
    await waitFor(() => expect(S.activeId.value).not.toBe(before));
    await waitFor(() => expect(screen.queryByText(m.live.nextRun)).toBeNull());
    expect(S.live.value).not.toBeNull();
  });

  it('연결: 기억한 창이 있으면 한 번에 연결하고, [다른 창]으로 고를 수 있다', async () => {
    rememberedWindow = 'umamusume';
    started.length = 0;
    show();
    fireEvent.click(await screen.findByRole('button', { name: m.connectRemembered('umamusume') }));
    await waitFor(() => expect(S.live.value).not.toBeNull());
    expect(started).toEqual([[]]);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => S.stopLive());
    fireEvent.click(await screen.findByRole('button', { name: m.otherWindow }));
    fireEvent.click(await screen.findByText('게임 창'));
    await waitFor(() => expect(started).toEqual([[], ['w1', { label: '게임 창' }]]));
  });

  it('연결: [다른 창]으로 고른 뒤 실패해도 단추의 이름은 새로 기억한 창이다', async () => {
    rememberedWindow = 'umamusume';
    const start = vi.spyOn(capture, 'start').mockImplementation(async () => {
      rememberedWindow = '게임 창';
      throw new Error('denied');
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: m.otherWindow }));
    fireEvent.click(await screen.findByText('게임 창'));
    expect(
      await screen.findByRole('button', { name: m.connectRemembered('게임 창') }),
    ).toBeTruthy();
    start.mockRestore();
  });

  it('연결: 기억한 창이 없어졌으면 알리고 고르기를 연다', async () => {
    rememberedWindow = 'umamusume';
    windowOpen = false;
    show();
    fireEvent.click(await screen.findByRole('button', { name: m.connectRemembered('umamusume') }));
    expect(await screen.findByRole('dialog', { name: m.live.pickTitle })).toBeTruthy();
    expect(toast.visible.value.map((t) => t.message)).toEqual([m.live.windowGone]);
    expect(S.live.value).toBeNull();
  });

  it('연결: 창을 고르면 인식 중, 일시 정지·다시 시작·연결 끊기', async () => {
    started.length = 0;
    show();
    fireEvent.click(btn(m.connect));
    fireEvent.click(await screen.findByText('게임 창'));
    expect(started).toEqual([['w1', { label: '게임 창' }]]);
    // 첫 프레임을 다 읽기 전에는 '준비 중'이고 프레임 수(0)를 보이지 않는다(D36)
    expect(await screen.findByText(m.live.preparing)).toBeTruthy();
    expect(document.querySelector('.training-bar')!.textContent).not.toContain('0');
    S.frames.value = 1;
    expect(await screen.findByText(m.live.on)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: m.pause }));
    expect(S.paused.value).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: m.resume }));
    expect(S.paused.value).toBe(false);
    fireEvent.click(btn(m.disconnect));
    expect(S.live.value).toBeNull();
    expect(await screen.findByText(m.live.off)).toBeTruthy();
    // 가져오기(인자 평가)로 연결한 동안에는 연결되지 않았다고 하지 않는다(D484)
    const { liveFound } = (await import('@uma/feature-import/selectors')) as unknown as {
      liveFound: { value: unknown };
    };
    const was = liveFound.value;
    liveFound.value = { running: true, count: 0 };
    expect(await screen.findByText(m.live.importing)).toBeTruthy();
    expect(screen.queryByText(m.live.off)).toBeNull();
    liveFound.value = was;
  });
});
