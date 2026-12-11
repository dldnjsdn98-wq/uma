// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { buildCatalogView } from '@uma/data';
import { buildSkillIndex } from '@uma/domain/skills';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import type {
  Card,
  GuideFile,
  Support,
  SupportPerformanceSlim,
  SkillIndexItem,
} from '@uma/schema/data';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import { createMemoryBackend, createStorage, migrateValue } from '@uma/storage';
import deck from './index.ts';
import { deckState, mainDeckFromIntent } from './actions.ts';
import type { DeckData } from './data.ts';
import {
  compareRows,
  comparePresets,
  computeDesign,
  mainPresets,
  obtainableRows,
  type DesignContext,
} from './model.ts';
import { MainTab } from './MainTab.tsx';
import { SlotDrawer } from './SlotDrawer.tsx';
import { toast } from '@uma/ui';
import {
  DEFAULT_DECK_STATE,
  deckStore,
  deckStateSchema,
  setSlot,
  toggleId,
  type DeckState,
} from './store.ts';

afterEach(cleanup);

// ─── 작은 데이터 ─────────────────────────────────────
const file = <T,>(items: T[]) => ({ schemaVersion: 1 as const, meta: { sources: [] }, items });
const dates = { krDate: '2022-06-20', krEstimated: null, jpDate: '2021-02-24' };
function support(id: string, hint: string[], over: Partial<Support> = {}): Support {
  return {
    id,
    characterId: `20${id.slice(-2)}`,
    name: `서포트${id}`,
    title: '[테스트]',
    nameJa: id,
    titleJa: '',
    rarity: 3,
    type: 'speed',
    hintSkills: hint,
    eventSkills: [],
    dates,
    ...over,
  };
}
const card = (id: string, characterId: string, innate: string[] = []): Card =>
  ({
    id,
    characterId,
    name: `말${id}`,
    title: '[의상]',
    nameJa: id,
    titleJa: '',
    rarity: 3,
    limited: false,
    growth: { speed: 0, stamina: 0, power: 0, guts: 0, wit: 0 },
    aptitudes: {},
    skills: { unique: [], innate, awakening: [], event: [], evolution: [] },
    dates,
  }) as unknown as Card;
const skill = (id: string): SkillIndexItem => ({
  id,
  name: `스킬${id}`,
  localized: true,
  rarity: 1,
  category: 0,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
});
const perf = (id: string): SupportPerformanceSlim => {
  const v = [1, 2, 3, 4, 5];
  return {
    id,
    rarity: 3,
    maxLevel: 50,
    levels: [30, 35, 40, 45, 50],
    values: Object.fromEntries(
      [
        'skillPt',
        'hintLevel',
        'hintRate',
        'race',
        'training',
        'friendship',
        'motivation',
        'specialty',
        'bond',
        'initialPt',
      ].map((k) => [k, v]),
    ) as SupportPerformanceSlim['values'],
  };
};

const supports = [support('30001', ['1']), support('30002', ['2']), support('30003', ['3'])];
const data: DeckData = {
  catalog: buildCatalogView({
    cards: file([card('100101', '1001', ['3'])]),
    supports: file(supports),
    characters: file([]),
  }),
  index: buildSkillIndex(file(['1', '2', '3', '4'].map(skill))),
  performance: supports.map((s) => perf(s.id)),
  guides: [],
};
const valuation = (
  skillId: string,
  score: number,
  grade: SkillValuation['grade'],
): SkillValuation => ({
  skillId,
  judgement: { verdict: 'ok', reason: 'static-match', matches: 1, unknownKeys: [] },
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  value: score,
  source: 'heuristic',
  confidence: 'estimated',
  weight: 1,
  score,
  grade,
  obtainable: true,
  rank: 1,
  zones: [],
  reasons: [],
});
const profile = {
  goal: {
    id: 'g',
    name: '목표',
    target: { kind: 'competition', competitionId: 'cm1' },
    pace: '2',
    runnerCardId: null,
  },
  skills: [
    valuation('1', 10, 'core'),
    valuation('2', 3, 'nice'),
    valuation('3', 8, 'core'),
    valuation('4', 9, 'core'),
  ],
  statProfile: {
    weights: { speed: 0.2, stamina: 0.2, power: 0.2, guts: 0.2, wit: 0.2 },
    order: [],
  },
  balance: [],
  index: { '1': 0, '2': 1, '3': 2, '4': 3 },
} as unknown as GoalProfile;
const owned = new Set(['30001', '30002']);
const ctxOf = (state: DeckState): DesignContext => ({
  data,
  profile,
  state,
  ownership: {
    hasSupport: (id) => owned.has(id),
    supportLB: (id) => (owned.has(id) ? 1 : undefined),
  },
  includeUpcoming: true,
  today: '2026-12-10',
  skillRequired: new Set(),
  skillBookmarks: new Set(),
});

// ─── 기능 등록 ───────────────────────────────────────
const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());

describe('저장 형식', () => {
  it('v1 → v2: 수완가는 꺼진 채로 더한다', () => {
    const { shrewd: _, ...v1 } = DEFAULT_DECK_STATE;
    const v2 = migrateValue(deckStore, { ...v1, trainee: '100101' }, 1);
    expect(deckStateSchema.parse(v2)).toMatchObject({ trainee: '100101', shrewd: false });
  });
});

describe('계산(model)', () => {
  it('목표 핵심 스킬을 덮는 덱과 확보 리포트', () => {
    const d = computeDesign(ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101' }));
    expect(d.trainee?.id).toBe('100101');
    const ids = d.slots.flatMap((s) => (s ? [s.cardId] : []));
    expect(ids.sort()).toEqual(['30001', '30002', '30003']);
    // 30003의 스킬 3은 본체가 이미 가져 새 스킬이 아니다(성능으로 빈칸 채움, 현행)
    expect(d.slots.find((s) => s?.cardId === '30003')!.reason).toBe('performance');
    // 3: 본체 기본 스킬, 4: 어느 카드에도 없음
    const status = Object.fromEntries(d.coverage.targets.map((t) => [t.skillId, t.status]));
    expect(status).toEqual({ '1': 'deck', '2': 'deck', '3': 'body', '4': 'inherit' });
    expect(d.coverage.ratio).toBeCloseTo(3 / 4);
  });

  it('목표에 맞는 공략에 우선순위가 있으면 그 스킬을 덱 대상으로 쓴다', () => {
    const guide = {
      key: 'cm/cm1',
      eventId: 'cm1',
      groups: [
        {
          id: 'leader',
          pace: '2',
          required: [{ id: '2', name: '스킬2' }],
          recommended: [{ id: '1', name: '스킬1' }],
          conditional: [],
          priority: [],
          stats: null,
          staminaCut: null,
          accelMin: null,
          presets: [],
        },
      ],
      runners: [],
    } as unknown as GuideFile;
    const d = computeDesign({
      ...ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101' }),
      data: { ...data, guides: [guide] },
    });
    expect(d.guide).toMatchObject({ guideKey: 'cm/cm1', prioritizedSkillIds: ['2', '1'] });
    // 목표 점수가 높은 4는 공략에 없으니 대상이 아니다
    expect(d.coverage.targets.map((t) => t.skillId).sort()).toEqual(['1', '2']);
    // 다른 각질 목표면 공략을 쓰지 않는다
    const other = computeDesign({
      ...ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101' }),
      data: { ...data, guides: [guide] },
      profile: { ...profile, goal: { ...profile.goal, pace: '3' } },
    });
    expect(other.guide).toBeNull();
    // 우선순위에 흰 인자 대상이 하나도 없으면 공략을 쓰지 않는다(목표 점수 기준)
    const noWhite = {
      ...guide,
      groups: [{ ...guide.groups[0]!, required: [{ id: '999', name: '없음' }], recommended: [] }],
    } as GuideFile;
    const fallback = computeDesign({
      ...ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101' }),
      data: { ...data, guides: [noWhite] },
    });
    expect(fallback.guide).toBeNull();
    expect(fallback.coverage.targets.length).toBeGreaterThan(0);
  });

  it('직접 고정한 카드는 들어가고, 덮어쓰기 필수는 확보한다', () => {
    const d = computeDesign(
      ctxOf({
        ...DEFAULT_DECK_STATE,
        locked: setSlot(DEFAULT_DECK_STATE.locked, 5, '30003'),
        required: ['2'],
      }),
    );
    expect(d.slots[5]).toMatchObject({ cardId: '30003', reason: 'fixed', rental: true });
    expect(d.missingRequired).toEqual([]);
    expect(d.mustSkills.has('2')).toBe(true);
  });

  it('필수 스킬마다 상태를 낸다(DECK-07)', () => {
    const d = computeDesign(
      ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101', required: ['1', '3', '4'] }),
    );
    const state = Object.fromEntries(d.requiredStatus.map((r) => [r.skillId, r.state]));
    expect(state).toEqual({ '1': 'deck', '3': 'body', '4': 'inherit' });
  });

  it('인자 비교: 우선 후보부터', () => {
    const state = { ...DEFAULT_DECK_STATE, trainee: '100101' };
    const ctx = ctxOf(state);
    const rows = compareRows(ctx, computeDesign(ctx), 'priority');
    expect(rows[0]!.benefit).toBe('priority');
    expect(rows.find((r) => r.skillId === '4')!.benefit).toBe('no-route');
  });

  it('인자 비교 범위: 필수(충돌 포함)·별도 경로(DECK-10)', () => {
    const banned = {
      ...profile,
      skills: profile.skills.map((v) =>
        v.skillId === '4'
          ? {
              ...v,
              suitable: false,
              judgement: { ...v.judgement, verdict: 'banned' as const, reason: 'banned' },
            }
          : v,
      ),
    } as GoalProfile;
    const ctx = {
      ...ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101', required: ['1', '4'] }),
      profile: banned,
    };
    const d = computeDesign(ctx);
    const req = compareRows(ctx, d, 'required');
    // 필수 전부, 충돌(금지)이 먼저
    expect(req.map((r) => [r.skillId, r.conflict])).toEqual([
      ['4', 'banned'],
      ['1', null],
    ]);
    expect(req.every((r) => r.required && r.grade === 'required')).toBe(true);
    // 별도 경로: 인자작 대상 본체 기본 스킬 3
    const special = compareRows(ctx, d, 'special');
    expect(special.map((r) => r.skillId)).toEqual(['3']);
    expect(special[0]!.factor.map((r) => r.kind)).toContain('innate');
    // 추천 후보·전체에는 금지된 4가 없다
    expect(compareRows(ctx, d, 'all').some((r) => r.skillId === '4')).toBe(false);
  });

  it('본육성 덱: 획득 가능 스킬과 공략 편성 비교(DECK-05)', () => {
    const state = {
      ...DEFAULT_DECK_STATE,
      mainDeck: setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30001'),
    };
    const rows = obtainableRows(ctxOf(state));
    expect(rows.map((r) => [r.skillId, r.routes[0]!.kind])).toEqual([['1', 'hint']]);

    const preset = {
      id: 'main-a',
      label: '편성 A',
      purpose: 'main',
      cards: ['30003', '30001', '30002', '10001', '10002', '10003'],
      rental: null,
      targets: [],
      note: null,
      source: null,
    };
    const guide = {
      key: 'cm/cm1',
      eventId: 'cm1',
      groups: [
        {
          id: 'leader',
          pace: '2',
          required: [],
          recommended: [],
          conditional: [],
          priority: [],
          stats: null,
          staminaCut: null,
          accelMin: null,
          presets: [preset, { ...preset, id: 'factor-a', purpose: 'factor' }],
        },
      ],
      runners: [],
    } as unknown as GuideFile;
    const ctx = { ...ctxOf(state), data: { ...data, guides: [guide] } };
    expect(mainPresets(ctx).map((p) => p.preset.id)).toEqual(['main-a']);
    const [cmp] = comparePresets(ctx);
    // 보유 30001·30002는 1~5번, 첫 미보유 30003은 대여 칸, 나머지 미보유는 넣지 않음
    expect(cmp!.slots).toEqual(['30001', '30002', null, null, null, '30003']);
    expect(cmp!.missing).toEqual(['10001', '10002', '10003']);
    // 지금 덱(30001: 스킬 1) 대비: 2·3을 새로 얻고(점수 순) 잃는 것 없음
    expect(cmp!.delta).toMatchObject({ gained: ['3', '2'], lost: [] });
    // 다른 각질 목표면 편성이 없다
    expect(
      mainPresets({ ...ctx, profile: { ...profile, goal: { ...profile.goal, pace: '3' } } }),
    ).toEqual([]);
  });

  it('목록 도우미', () => {
    expect(toggleId(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(setSlot(['a', 'b', null], 2, 'a')).toEqual([null, 'b', 'a']);
  });
});

describe('intent deck.designFor', () => {
  it('계획을 저장하고 고정 카드를 비운다', async () => {
    await deckState.set({
      ...DEFAULT_DECK_STATE,
      locked: setSlot(DEFAULT_DECK_STATE.locked, 0, '30001'),
    });
    await intents.send('deck.designFor', { cardId: '100101', targetSkills: ['2', '2'] });
    const s = deckState.value.value;
    expect(s.plan).toEqual({ cardId: '100101', targetSkills: ['2'] });
    expect(s.trainee).toBe('100101');
    expect(s.locked.every((x) => x === null)).toBe(true);
  });
  it('본육성 덱 제안은 본육성 덱이 비어 있을 때만 적용한다(GDE-03)', async () => {
    const proposal = ['30001', '30002', null, null, null, '30003'];
    await deckState.set({ ...DEFAULT_DECK_STATE });
    await intents.send('deck.designFor', { cardId: '100101', mainDeck: proposal });
    expect(deckState.value.value.mainDeck).toEqual(proposal);
    const mine = setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30009');
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: mine });
    await intents.send('deck.designFor', { cardId: '100101', mainDeck: proposal });
    expect(deckState.value.value.mainDeck).toEqual(mine);
  });
  it('잘못된 제안(칸 수·id 형식·전부 빈 칸)은 무시한다', () => {
    const empty = [...DEFAULT_DECK_STATE.mainDeck];
    expect(mainDeckFromIntent(empty, undefined)).toBeNull();
    expect(mainDeckFromIntent(empty, ['1', '2'])).toBeNull();
    expect(mainDeckFromIntent(empty, ['x', null, null, null, null, null])).toBeNull();
    expect(mainDeckFromIntent(empty, [null, null, null, null, null, null])).toBeNull();
  });
});

/** 저장 상태가 바뀔 때마다 덱을 다시 계산해 그리는 화면(실제 페이지와 같은 흐름) */
function Harness({ cardId }: { cardId: string }) {
  const ctx = ctxOf(deckState.value.value);
  return <SlotDrawer ctx={ctx} design={computeDesign(ctx)} cardId={cardId} onClose={() => {}} />;
}

describe('카드 상세(완료 기준 3)', () => {
  it('필수·북마크를 체크해도 상세가 닫히지 않는다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, trainee: '100101' });
    render(<Harness cardId="30002" />);
    expect(screen.getByText('서포트30002 [테스트]')).toBeTruthy();
    const must = screen.getByLabelText('필수') as HTMLInputElement;
    expect(must.checked).toBe(false);
    await act(async () => {
      fireEvent.click(must);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(deckState.value.value.required).toEqual(['2']);
    // 다시 계산된 뒤에도 같은 패널이 열려 있고 체크가 반영돼 있다
    expect(screen.getByText('서포트30002 [테스트]')).toBeTruthy();
    expect((screen.getByLabelText('필수') as HTMLInputElement).checked).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByLabelText('북마크'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(deckState.value.value.bookmarked).toEqual(['2']);
    expect(screen.getByText('서포트30002 [테스트]')).toBeTruthy();
  });
});

describe('공략 편성 적용(DECK-05)', () => {
  it('적용하면 6칸을 바꾸고, 토스트의 되돌리기로 이전 덱으로 돌아간다', async () => {
    const before = setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30002');
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: before });
    const preset = {
      id: 'main-a',
      label: '편성 A',
      purpose: 'main',
      cards: ['30001', '30003', '10001', '10002', '10003', '10004'],
      rental: null,
      targets: [],
      note: null,
      source: null,
    };
    const guide = {
      key: 'cm/cm1',
      eventId: 'cm1',
      groups: [
        {
          id: 'leader',
          pace: '2',
          required: [],
          recommended: [],
          conditional: [],
          priority: [],
          stats: null,
          staminaCut: null,
          accelMin: null,
          presets: [preset],
        },
      ],
      runners: [],
    } as unknown as GuideFile;
    const spy = vi.spyOn(toast, 'success');
    function Harness() {
      return (
        <MainTab ctx={{ ...ctxOf(deckState.value.value), data: { ...data, guides: [guide] } }} />
      );
    }
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '이 편성 적용' }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(deckState.value.value.mainDeck).toEqual(['30001', null, null, null, null, '30003']);
    const undo = spy.mock.calls.at(-1)![1]!.action!;
    expect(undo.label).toBe('되돌리기');
    await act(async () => {
      undo.onClick();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(deckState.value.value.mainDeck).toEqual(before);
  });
});
