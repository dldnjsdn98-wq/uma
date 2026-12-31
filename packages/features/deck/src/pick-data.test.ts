/** 실제 데이터: 여섯 장이 같으면 추천에서 본 숫자와 고른 뒤의 숫자가 같다(D341) */
import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { cardOptions, findDeckCases, MAX_WANTED, otherDecks } from '@uma/domain/deck';
import { buildGoalProfile, targetCourseKey } from '@uma/domain/goal';
import { guideTargetsFor } from '@uma/domain/guides';
import { buildSkillIndex } from '@uma/domain/skills';
import { listedSupports } from '@uma/feature-collection/selectors';
import type { LimitBreak } from '@uma/schema';
import type { Goal } from '@uma/schema/goal';
import { caseCards } from './cases/model.ts';
import {
  choicesOf,
  chosenDesign,
  computeDesign,
  deckChoices,
  designOf,
  mainPresets,
  othersInput,
  type Design,
  type DesignContext,
} from './model.ts';
import { mainKin } from './main-skills.ts';
import { m } from './messages.ts';
import { DEFAULT_DECK_STATE } from './store.ts';

const today = '2026-12-26';
/** 야에노 무테키 [누르고 참으려 해도 계속 불타는 것]: '장난은 끝이야!'와 '텐션 오르는데!'가 선택지로 갈린다 */
const PINNED = '30032';
const TENSION = '텐션 오르는데!';

async function setup(competitionId = 'cm40') {
  const c = createDataClient({ fetchJson: readFromDirectory() });
  const [catalog, idx, details, perf, comp, guides, options, events] = await Promise.all([
    c.catalog(),
    c.load('skillIndex'),
    c.load('skillDetails'),
    c.load('supportPerformance'),
    c.load('competitions'),
    c.guides(),
    c.load('supportSkillOptions'),
    c.trainingEvents('support', PINNED),
  ]);
  const goal: Goal = {
    id: 'g',
    name: '목표',
    target: { kind: 'competition', competitionId },
    pace: '3',
    runnerCardId: null,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
  };
  const key = targetCourseKey(goal.target, comp.items)!;
  const input = {
    skills: buildSkillIndex(idx, details).all,
    details: new Map(details.items.map((d) => [d.id, d])),
    competitions: comp.items,
    course: (await c.course(key)).course,
    margins: await c.margins(key),
  };
  const first = buildGoalProfile(goal, input)!;
  const guide = guideTargetsFor(guides, goal, { profile: first });
  return {
    client: c,
    pinnedEvents: events!.items,
    profile: buildGoalProfile(goal, { ...input, guide })!,
    data: {
      catalog,
      index: buildSkillIndex(idx),
      performance: perf.items,
      guides,
      skillOptions: new Map(options.items.map((o) => [o.id, o.options])),
      skillBonus: new Map(),
    },
  };
}

const numbers = (d: Design) => ({
  covered: d.coverage.targets.flatMap((t) =>
    t.status === 'deck' || t.status === 'body' ? [t.skillId] : [],
  ),
  total: d.total.toFixed(6),
  cards: d.slots.map((s) => s && [s.cardId, s.rental]),
});

describe('추천 덱 고르기(실제 데이터)', () => {
  it('고정한 카드의 선택지나 본육성 덱을 정해 두었든 아니든, 고른 뒤에도 스킬·점수·대여가 같다', async () => {
    const { client, data, profile, pinnedEvents } = await setup();
    const listed = listedSupports(data.catalog, { includeUpcoming: false, today })
      .filter((s) => s.rarity === 3)
      .map((s) => s.id);
    const tension = data.index.all.find((s) => s.name === TENSION)!.id;
    const card = data.catalog.support(PINNED)!;
    const decided = choicesOf(
      PINNED,
      cardOptions(card, pinnedEvents, new Set([tension]))[0]!.picks,
    );
    expect(decided.some((c) => c.skillIds.includes(tension))).toBe(true);

    const preset = mainPresets({ data, profile })[0]!.preset.cards;
    expect(preset).toHaveLength(6);
    let seed = 5;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let compared = 0;
    for (let n = 0; n < 12; n++) {
      const owned = new Map<string, LimitBreak>(
        listed
          .filter(() => rand() < 0.6)
          .map((id) => [id, rand() < 0.4 ? null : (Math.floor(rand() * 5) as LimitBreak)]),
      ).set(PINNED, null);
      const ctx: DesignContext = {
        data,
        profile,
        state: {
          ...DEFAULT_DECK_STATE,
          locked: [n % 3 ? PINNED : null, null, null, null, null, null],
          eventChoices: n % 3 === 1 ? decided : [],
          ...(n % 2 && { mainDeck: [...preset] }),
        },
        ownership: { hasSupport: (id) => owned.has(id), supportLB: (id) => owned.get(id) },
        includeUpcoming: false,
        today,
        skillRequired: new Set(),
        skillBookmarks: new Set(),
      };
      const best = computeDesign(ctx);
      const kin = mainKin(ctx);
      expect(kin.size > 0).toBe(n % 2 === 1);
      const others = otherDecks(best.search, best).map(({ slots }) =>
        designOf(ctx, {
          slots: slots.map((s) => s?.cardId ?? null),
          skills: new Map(slots.flatMap((s) => (s ? [[s.cardId, s.skills]] : []))),
        }),
      );
      for (const [i, deck] of [best, ...others].entries()) {
        const slots = deck.slots.map((s) => s?.cardId ?? null);
        const files = await Promise.all(
          slots.map((id) => (id ? client.trainingEvents('support', id) : null)),
        );
        const events = new Map(files.flatMap((f, k) => (f ? [[slots[k]!, f.items]] : [])));
        const eventChoices = deckChoices(ctx, deck, events);
        const chosen = { [profile.goal.id]: { slots, eventChoices } };
        const used = chosenDesign({ ...ctx, state: { ...ctx.state, chosen } }, best)!.design;
        expect(deck.coverage.targets.filter((t) => kin.has(t.skillId))).toEqual([]);
        expect(numbers(used), `#${n} 추천 ${i + 1}`).toEqual(numbers(deck));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(40);
  }, 30_000);
});

it('다른 추천 덱은 끝까지 찾은 것과 같다: 화면에서 추천을 찾는 한도를 쓰지 않는다(D448)', async () => {
  const { data, profile } = await setup('cm39');
  const best = computeDesign({
    data,
    profile,
    state: { ...DEFAULT_DECK_STATE, includeLowerRarity: true },
    ownership: { hasSupport: () => true, supportLB: () => 4 },
    includeUpcoming: false,
    today,
    skillRequired: new Set(),
    skillBookmarks: new Set(),
  });
  const { search, first } = othersInput(best);
  const cards = (budget?: number) =>
    otherDecks({ ...search, options: { ...search.options, budget } }, first).map((d) =>
      d.slots.map((s) => s?.cardId),
    );
  expect(cards(search.options.budget)).toEqual(cards());
}, 30_000);

it.each([
  ['SSR만', false, false],
  ['R·SR도', true, false],
  ['미출시도', false, true],
])(
  '필수 스킬의 상태와 카드 찾기의 답이 모든 스킬에서 같다: %s',
  async (_, includeLowerRarity, includeUpcoming) => {
    const { data, profile } = await setup();
    const required = data.index.all.filter((s) => s.localized).map((s) => s.id);
    const listed = listedSupports(data.catalog, { includeUpcoming: false, today });
    const owned = new Set(listed.filter((_, i) => i % 3 === 0).map((s) => s.id));
    const ctx: DesignContext = {
      data,
      profile,
      state: {
        ...DEFAULT_DECK_STATE,
        includeLowerRarity,
        required,
        trainee: data.catalog.cards[0]!.id,
      },
      ownership: { hasSupport: (id) => owned.has(id), supportLB: () => undefined },
      includeUpcoming,
      today,
      skillRequired: new Set(),
      skillBookmarks: new Set(),
    };
    const design = computeDesign(ctx);
    const cards = caseCards(ctx, design);
    // 덱으로 얻는지를 말하는 상태만 견준다. 금지·불일치·고유·상위는 다른 까닭을 말한다
    const states = new Map(design.requiredStatus.map((r) => [r.skillId, r.state]));
    const asked = required.filter((id) => states.get(id)! in m.status);
    expect(asked.length).toBeGreaterThan(150);
    const seen = new Set<string>();
    for (let i = 0; i < asked.length; i += MAX_WANTED) {
      const wanted = asked.slice(i, i + MAX_WANTED);
      const { unreachable, already } = findDeckCases({
        cards,
        events: new Map(),
        wanted,
        covered: new Set(design.trainee!.skills.innate),
        limit: 1,
      });
      const none = new Map(unreachable.map((u) => [u.skillId, u.cards]));
      for (const id of wanted) {
        const state = states.get(id)!;
        const name = data.index.byId(id)!.name;
        expect(state === 'body', name).toBe(already.includes(id));
        expect(state === 'inherit', name).toBe(none.has(id));
        if (none.has(id)) seen.add(none.get(id)![0]?.blocked ?? 'none');
      }
      // 목표의 대상 목록도 같은 상태다
      for (const t of design.coverage.targets)
        if (states.has(t.skillId)) expect(states.get(t.skillId)).toBe(t.status);
    }
    expect(seen).toContain('none');
    if (!includeUpcoming) expect(seen).toContain('unreleased');
  },
  60_000,
);

it('스킬 수만큼 강해지는 카드마다 문구가 된다', async () => {
  const c = createDataClient({ fetchJson: readFromDirectory() });
  const { items } = await c.load('supportSkillBonus');
  const lines = items.map(m.skillBonus.line);
  expect(items.length).toBeGreaterThan(5);
  for (const line of lines)
    expect(line).toMatch(/^(속도|가속|회복) 스킬을 [35]개까지 배울수록 .+(효과|보너스)가 올라요$/);
});
