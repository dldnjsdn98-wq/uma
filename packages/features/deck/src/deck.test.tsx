// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import type { GuideFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage, migrateValue } from '@uma/storage';
import deck from './index.ts';
import { deckState, mainDeckFromIntent, save } from './actions.ts';
import { deckSelection } from './selectors.ts';
import { ctxOf, data, profile } from './fixture.test-util.ts';
import {
  compareRows,
  comparePresets,
  computeDesign,
  mainPresets,
  obtainableRows,
  chosenDesign,
  designOf,
  swapCards,
} from './model.ts';
import { buildSkillIndex } from '@uma/domain/skills';
import type { SkillIndexFile } from '@uma/schema/data';
import rawIndex from '../../../data/generated/skills/index.json';
import { CompareTab } from './CompareTab.tsx';
import { MainTab } from './MainTab.tsx';
import { deckTab } from './view.ts';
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
  it('v2 → v3: 정한 이벤트 선택지는 비운 채로 더하고 나머지는 그대로다', () => {
    const {
      eventChoices: _,
      factorExcluded: __,
      ...v2
    } = { ...DEFAULT_DECK_STATE, shrewd: true, required: ['1'] };
    const v3 = deckStateSchema.parse(migrateValue(deckStore, v2, 2));
    expect(v3).toEqual({ ...v2, eventChoices: [], factorExcluded: {} });
  });
  it('v3 → v4: 목표별 제외는 비운 채로 더하고, 전역 제외와 나머지는 그대로다', () => {
    const { factorExcluded: _, ...v3 } = { ...DEFAULT_DECK_STATE, excluded: ['7'] };
    const v4 = deckStateSchema.parse(migrateValue(deckStore, v3, 3));
    expect(v4).toEqual({ ...v3, factorExcluded: {} });
  });
  it('v4 → v5: 고른 덱 없이 읽고 나머지는 그대로다', () => {
    const { chosen: _, ...v4 } = { ...DEFAULT_DECK_STATE, required: ['1'] };
    const v5 = deckStateSchema.parse(migrateValue(deckStore, v4, 4));
    expect(v5).toEqual({ ...v4, chosen: {} });
  });
  it('v5 → v6: 본육성에서 얻는 스킬 빼기는 켠 채로 더하고, 고른 덱과 고정은 그대로다', () => {
    const { skipMain: _, ...v5 } = {
      ...DEFAULT_DECK_STATE,
      locked: setSlot(DEFAULT_DECK_STATE.locked, 0, '30001'),
      chosen: { g: { slots: ['30001', null, null, null, null, '30003'], eventChoices: [] } },
    };
    const v6 = deckStateSchema.parse(migrateValue(deckStore, v5, 5));
    expect(v6).toEqual({ ...v5, skipMain: true });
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

  it('같은 대회·각질의 공략이 여럿이면 목표에서 고른 공략을 쓴다', () => {
    const guide = (key: string, id: string) =>
      ({
        key,
        eventId: 'cm1',
        groups: [
          {
            id: 'leader',
            pace: '2',
            required: [],
            recommended: [],
            conditional: [],
            priority: [{ id, name: id }],
            stats: null,
            staminaCut: null,
            accelMin: null,
            presets: [],
          },
        ],
        runners: [],
      }) as unknown as GuideFile;
    const ctx = ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101' });
    const used = (guideKey?: string) =>
      computeDesign({
        ...ctx,
        data: { ...data, guides: [guide('cm1/a', '1'), guide('cm1/b', '2')] },
        profile: { ...ctx.profile, goal: { ...ctx.profile.goal, guideKey } },
      }).guide;
    expect(used()).toMatchObject({ guideKey: 'cm1/a', prioritizedSkillIds: ['1'] });
    expect(used('cm1/b')).toMatchObject({ guideKey: 'cm1/b', prioritizedSkillIds: ['2'] });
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
    // 공략에 없는 3·4는 목표 점수로 채운다. 어느 쪽인지 표시한다
    const guided = d.coverage.targets.map((t) => [t.skillId, t.guide]);
    expect(guided.sort()).toEqual([
      ['1', true],
      ['2', true],
      ['3', false],
      ['4', false],
    ]);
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

  it('직접 고정한 카드는 고른 칸에 놓인다(D19)', () => {
    const d = computeDesign(
      ctxOf({ ...DEFAULT_DECK_STATE, locked: setSlot(DEFAULT_DECK_STATE.locked, 2, '30002') }),
    );
    expect(d.slots[2]?.cardId).toBe('30002');
    expect(d.slots[0]?.cardId).toBe('30001');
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

  it('이 목표에서 뺀 스킬은 필수·북마크·계획이어도 인자작 덱에서만 빠진다(FAC-12)', () => {
    const plan = { cardId: '100101', targetSkills: ['1'] };
    const all = { ...DEFAULT_DECK_STATE, trainee: '100101', plan, required: ['1', '2'] };
    const design = (factorExcluded: DeckState['factorExcluded'], goalId = 'g') =>
      computeDesign({
        ...ctxOf({ ...all, bookmarked: ['1'], factorExcluded }),
        profile: { ...profile, goal: { ...profile.goal, id: goalId } },
      });
    const targets = (d: ReturnType<typeof design>) => d.coverage.targets.map((t) => t.skillId);
    const before = structuredClone(profile);
    const base = design({});
    expect(targets(base)).toContain('1');

    const d = design({ g: ['1'] });
    expect(targets(d)).not.toContain('1');
    expect(d.skills.some((s) => s.id === '1')).toBe(false);
    expect(d.requiredStatus.map((r) => r.skillId)).toEqual(['2']);
    expect([...d.mustSkills]).toEqual(['2']);
    // 목표를 바꾸면 그 목표의 목록을 쓴다
    expect(targets(design({ g: ['1'] }, 'g2'))).toEqual(targets(base));
    expect(targets(design({ g: ['1'], g2: ['2'] }, 'g2'))).not.toContain('2');
    // 예전 전역 제외는 어느 목표에서나 빠진다
    const global = computeDesign(ctxOf({ ...all, excluded: ['1'] }));
    expect(targets(global)).not.toContain('1');
    // 목표와 본육성 덱에서 얻는 스킬은 그대로다
    expect(profile).toEqual(before);
    const main = { ...all, mainDeck: setSlot(all.mainDeck, 0, '30001') };
    expect(obtainableRows(ctxOf({ ...main, factorExcluded: { g: ['1'] } }))).toEqual(
      obtainableRows(ctxOf(main)),
    );
  });

  describe('목표에서 제외했거나 대회가 금지한 스킬(D265)', () => {
    const PLAN = { cardId: '100101', targetSkills: ['1'] };
    const guide = {
      key: 'cm/cm1',
      eventId: 'cm1',
      groups: [
        {
          id: 'leader',
          pace: '2',
          required: [{ id: '1', name: '스킬1' }],
          recommended: [{ id: '2', name: '스킬2' }],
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
    const excluded = { ...profile, adjustments: { ...profile.adjustments, excluded: ['1'] } };
    const banned = {
      ...profile,
      skills: profile.skills.map((v) =>
        v.skillId === '1'
          ? { ...v, suitable: false, judgement: { ...v.judgement, verdict: 'banned' as const } }
          : v,
      ),
    } as GoalProfile;
    const design = (
      p: GoalProfile,
      over: Partial<DeckState> = {},
      guides: readonly GuideFile[] = [guide],
    ) =>
      computeDesign({
        ...ctxOf({ ...DEFAULT_DECK_STATE, trainee: '100101', ...over }),
        data: { ...data, guides },
        profile: p,
      });
    const targets = (d: ReturnType<typeof design>) => d.coverage.targets.map((t) => t.skillId);

    it('목표에서 제외한 스킬은 공략이 있든 없든 대상에서 빠진다', () => {
      expect(targets(design(profile))).toEqual(['1', '2', '3', '4']);
      expect(targets(design(excluded))).toEqual(['2', '3', '4']);
      expect(design(excluded, {}, []).skills.map((s) => s.id)).not.toContain('1');
      expect(design(excluded, { weighting: 'fixed' }).skills.map((s) => s.id)).not.toContain('1');
      // 가계도 계획의 목표 스킬이어도 빠지고, 필수 스킬 목록에도 없다
      const planned = design(excluded, { plan: PLAN });
      expect(planned.requiredStatus).toEqual([]);
      expect([...planned.mustSkills]).toEqual([]);
    });

    it('대회가 금지한 스킬은 공략 우선순위에 있어도 대상에서 빠진다', () => {
      expect(targets(design(banned))).toEqual(['2', '3', '4']);
      // 가계도 계획으로 온 필수는 금지라고 알리기만 한다(DECK-07)
      const planned = design(banned, { plan: PLAN });
      expect(targets(planned)).toEqual(['2', '3', '4']);
      expect(planned.requiredStatus.map((r) => [r.skillId, r.state])).toEqual([['1', 'banned']]);
    });

    it('인자작 덱에서 직접 필수로 넣은 스킬은 그대로 둔다', () => {
      for (const p of [excluded, banned])
        expect(design(p, { required: ['1'] }).coverage.targets[0]).toMatchObject({
          skillId: '1',
          must: true,
        });
    });

    it('공략 대상이 모두 빠지면 목표 점수로 고른다', () => {
      const only = {
        ...guide,
        groups: [{ ...guide.groups[0]!, recommended: [] }],
      } as GuideFile;
      for (const p of [excluded, banned]) {
        const d = design(p, {}, [only]);
        expect(d.guide).toBeNull();
        expect(targets(d)).toEqual(['2', '3', '4']);
      }
    });
  });

  it('실제 데이터의 ○를 빼면 ◎도 인자작 대상에서 빠지고, 약점 스킬은 넓히지 않는다(FAC-12)', () => {
    const index = buildSkillIndex(rawIndex as unknown as SkillIndexFile);
    const id = (name: string) => index.all.find((s) => s.name === name)!.id;
    const [circle, double, other] = ['마일 코너○', '마일 코너◎', '단독○'].map(id) as [
      string,
      string,
      string,
    ];
    const ids = [circle, double, other];
    const skills = ids.map((skillId, i) => ({ ...profile.skills[i]!, skillId, suitable: true }));
    const p = { ...profile, skills, index: Object.fromEntries(ids.map((x, i) => [x, i])) };
    const design = (over: Partial<DeckState>) =>
      computeDesign({
        ...ctxOf({ ...DEFAULT_DECK_STATE, required: [double], ...over }),
        data: { ...data, index },
        profile: p,
      });
    const targets = (over: Partial<DeckState>) => design(over).skills.map((s) => s.id);
    const g = profile.goal.id;
    expect(targets({}).sort()).toEqual([...ids].sort());
    expect(targets({ factorExcluded: { [g]: [circle] } })).toEqual([other]);
    expect([...design({ factorExcluded: { [g]: [circle] } }).mustSkills]).toEqual([]);
    expect(targets({ factorExcluded: { [g]: [double] } })).toEqual([other]);
    // 예전 전역 제외는 그 id만 뺀다
    expect(targets({ excluded: [circle] }).sort()).toEqual([double, other].sort());
    const weak = design({ factorExcluded: { [g]: [id('시계(우) 방향○')] } }).excludedSkills;
    expect(weak.has(id('시계(우) 방향◎'))).toBe(true);
    expect(weak.has(id('시계(우) 방향×'))).toBe(false);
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

describe('이벤트 선택지(DECK-14)', () => {
  const choice = (cardId: string, eventId: string, skillIds: string[] = []) => ({
    cardId,
    eventId,
    choiceIndex: 1,
    skillIds,
  });
  const locked = ['30001', '30002', null, null, null, null];
  const eventChoices = [
    choice('30001', 's30001-a', ['1']),
    { ...choice('30002', 's30002-b', ['4']), auto: true },
  ];

  it('저장한 선택지를 deckSelection으로 공개한다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE });
    expect(deckSelection.value?.eventChoices).toEqual([]);
    await save({ locked, eventChoices });
    expect(deckSelection.value).toMatchObject({ factorDeck: locked, eventChoices });
  });
  it('고정을 풀면 그 카드의 선택지만 지우고, 다시 고정해도 되살아나지 않는다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, locked, eventChoices });
    await save((s) => ({ locked: setSlot(s.locked, 0, null) }));
    expect(deckState.value.value.eventChoices).toEqual([eventChoices[1]]);
    await save((s) => ({ locked: setSlot(s.locked, 0, '30001') }));
    expect(deckState.value.value.eventChoices).toEqual([eventChoices[1]]);
  });
  it('가계도 계획을 받으면 고정 카드와 함께 비운다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, locked, eventChoices });
    await intents.send('deck.designFor', { cardId: '100101' });
    expect(deckState.value.value.eventChoices).toEqual([]);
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
  it('다른 탭을 보던 중이어도 인자작 덱 탭을 연다(D269)', async () => {
    deckTab.value = 'main';
    await intents.send('deck.designFor', { cardId: '100101' });
    expect(deckTab.value).toBe('factor');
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

describe('추천 덱과 고른 덱을 같은 기준으로 센다(D341)', () => {
  it('고정한 카드에서 이미 정한 선택지를 다른 추천도 지킨다', () => {
    // 30001은 스킬 1과 9를 함께 주지 않는다. 9는 목표 스킬이 아니라 추천은 그 선택을 모르는 척하면 안 된다
    const base = ctxOf({
      ...DEFAULT_DECK_STATE,
      locked: ['30001', null, null, null, null, null],
      eventChoices: [{ cardId: '30001', eventId: 'e', choiceIndex: 0, skillIds: ['9'] }],
    });
    const { catalog } = data;
    const supports = catalog.supports.map((s) =>
      s.id === '30001' ? { ...s, hintSkills: [], eventSkills: ['1', '9'] } : s,
    );
    const support = (id: string) => supports.find((s) => s.id === id);
    const ctx = {
      ...base,
      data: {
        ...data,
        catalog: { ...catalog, supports, support },
        skillOptions: new Map([['30001', [['1'], ['9']]]]),
      },
    };
    const best = computeDesign(ctx);
    const slots = best.slots.map((r) => r?.cardId ?? null);
    const other = designOf(ctx, { slots, skills: new Map() });
    const chosen = chosenDesign(
      {
        ...ctx,
        state: { ...ctx.state, chosen: { g: { slots, eventChoices: best.choices.slice() } } },
      },
      best,
    )!.design;
    expect(best.covered.has('1')).toBe(false);
    for (const d of [other, chosen]) {
      expect([...d.covered]).toEqual([...best.covered]);
      expect(d.total).toBeCloseTo(best.total);
    }
  });
});

describe('바꿔 넣을 카드', () => {
  /** 30001과 같은 스킬을 주는 보유 카드 12장. 뒤로 갈수록 성능이 좋다 */
  const swaps = (over: Partial<DeckState> = {}, hint = '1') => {
    const base = data.catalog.support('30001')!;
    const more = Array.from({ length: 12 }, (_, i) => ({
      ...base,
      id: String(30100 + i),
      characterId: `30${i}`,
      hintSkills: [hint],
    }));
    const ctx = ctxOf({
      ...DEFAULT_DECK_STATE,
      locked: ['30001', null, null, null, null, null],
      ...over,
    });
    const design = computeDesign({
      ...ctx,
      ownership: { ...ctx.ownership, hasSupport: () => true },
    });
    const at = (n: number) => ({ hint: n, pt: n, training: n });
    const candidates = [
      ...design.candidates,
      ...more.map((c, i) => ({
        ...design.candidates.find((x) => x.id === '30001')!,
        id: c.id,
        characterId: c.characterId,
        skills: [{ id: hint, route: 'hint' as const }],
        perf: at(i),
      })),
    ];
    const slots = design.slots.map((r, i) => (i === 0 ? r : null));
    return swapCards({ ...design, slots, candidates }, 0);
  };
  it('같은 핵심을 주는 카드를 성능이 좋은 순으로 10장까지 보인다', () => {
    const ids = swaps();
    expect(ids).toHaveLength(10);
    expect(ids.slice(0, 2)).toEqual(['30111', '30110']);
    expect(swaps({}, '2')).toEqual([]);
  });
  it('핵심 표시가 없는 고정 가중치에서는 보이지 않는다', () => {
    expect(swaps({ weighting: 'fixed' })).toEqual([]);
  });
});

describe('가계도 계획의 필수(D268)', () => {
  const click = async (el: HTMLElement) =>
    act(async () => {
      fireEvent.click(el);
      await new Promise((r) => setTimeout(r, 0));
    });
  const planned = {
    ...DEFAULT_DECK_STATE,
    trainee: '100101',
    plan: { cardId: '100101', targetSkills: ['1', '2'] },
    required: ['2'],
  };
  function Compare() {
    const ctx = ctxOf(deckState.value.value);
    return <CompareTab ctx={ctx} design={computeDesign(ctx)} />;
  }
  const cases = [
    ['카드 상세', () => <Harness cardId="30002" />, '필수'],
    ['인자 비교', () => <Compare />, '스킬2 필수'],
  ] as const;
  it.each(cases)('%s에서 체크를 풀면 이 스킬만 계획에서 빠진다', async (_, show, label) => {
    await deckState.set(planned);
    render(show());
    const box = () => screen.getByLabelText(label) as HTMLInputElement;
    expect(box().checked).toBe(true);
    await click(box());
    expect(box().checked).toBe(false);
    expect(deckState.value.value).toMatchObject({
      plan: { cardId: '100101', targetSkills: ['1'] },
      required: [],
    });
    // 다시 켜면 덱에서 직접 넣은 필수가 된다
    await click(box());
    expect(box().checked).toBe(true);
    expect(deckState.value.value.required).toEqual(['2']);
  });
});

describe('공략 편성 적용(DECK-05)', () => {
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
  function PresetHarness() {
    return (
      <MainTab ctx={{ ...ctxOf(deckState.value.value), data: { ...data, guides: [guide] } }} />
    );
  }

  it('적용하면 6칸을 바꾸고, 토스트의 되돌리기로 이전 덱으로 돌아간다', async () => {
    const before = setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30002');
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: before });
    const spy = vi.spyOn(toast, 'success');
    render(<PresetHarness />);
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
  it('덱이 비었으면 큰 단추로 첫 공략 편성을 넣는다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE });
    render(<PresetHarness />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '공략 편성으로 채우기' }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(deckState.value.value.mainDeck).toEqual(['30001', null, null, null, null, '30003']);
  });
  it('미보유 카드를 어떻게 넣는지 제목 아래에 한 번 적는다(D63)', () => {
    const { container } = render(<PresetHarness />);
    expect(screen.getAllByText(/나머지는 빈칸으로 둬요/)).toHaveLength(1);
    expect(container.querySelector('.deck-preset [title]')).toBeNull();
  });
  it('저장에 실패하면 적용됨이라고 알리지 않는다(D19)', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE });
    vi.spyOn(deckState, 'update').mockRejectedValue(new Error('저장 공간 없음'));
    const ok = vi.spyOn(toast, 'success');
    const failed = vi.spyOn(toast, 'error');
    render(<PresetHarness />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '이 편성 적용' }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(failed).toHaveBeenCalledWith('저장하지 못했어요');
    expect(ok).not.toHaveBeenCalled();
  });
});
