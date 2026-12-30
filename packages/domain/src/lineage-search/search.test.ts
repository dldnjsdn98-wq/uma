import { describe, expect, it } from 'vitest';
import { buildAffinityIndex } from '../affinity/index.ts';
import { makeWorld } from '../lineage/fixture.test-util.ts';
import { draftFromPlan, fillDraft, individualKey } from '../lineage/index.ts';
import {
  AFFINITY_ONLY,
  AFFINITY_REF,
  AFFINITY_TIEBREAK,
  affinityFactor,
  skillScale,
  sourceChance,
  STAR_CHANCE,
  buildObjective,
  candidateBatch,
  OBJECTIVE_PRESETS,
  preciseSearch,
  resolveRequired,
  runToEnd,
  searchPlans,
  toIndividualSource,
  type SearchInput,
} from './index.ts';
import { createPreciseSpace } from './precise-space.ts';
import { prepare } from './prepare.ts';

const race = { surface: 'turf' as const, distance: 2400, pace: '2' as const };
const { cards, affinity } = makeWorld(18);
const owned = new Set(cards.slice(0, 14).map((c) => c.id));
const base: SearchInput = {
  runner: cards[0]!,
  cards,
  isOwned: (id) => owned.has(id),
  affinity,
  race,
  output: 'middle',
};

describe('빠른 탐색', () => {
  it('성립 후보와 점수', () => {
    const out = searchPlans(base);
    expect(out.error).toBeNull();
    expect(out.alternatives.length).toBeGreaterThan(0);
    const a = out.alternatives[0]!;
    expect(a.score.complete).toBe(true);
    expect(a.plan.checks.every((c) => c.passed)).toBe(true);
    // 점수 내림차순
    const s = out.alternatives.map((x) => x.score.base);
    expect([...s].sort((x, y) => y - x)).toEqual(s);
  });
  it('위치 고정은 지킨다', () => {
    const draft = fillDraft([], 'middle').map((n) =>
      n.index === 2 ? { ...n, cardId: cards[5]!.id, mode: 'exact' as const } : n,
    );
    const out = searchPlans({ ...base, draft });
    expect(out.alternatives[0]!.slots[2]).toBe(cards[5]!.id);
  });
  it('포함·계통 고정 개체가 다른 칸으로 옮겨도 고정 모드와 메모가 남는다', () => {
    for (const mode of ['include', 'branch'] as const) {
      const pinned = cards[3]!.id;
      const draft = fillDraft([], 'middle').map((n) =>
        n.index === 6 ? { ...n, cardId: pinned, mode, note: '고정 메모' } : n,
      );
      const out = searchPlans({ ...base, draft });
      expect(out.alternatives.length).toBeGreaterThan(0);
      let moved = 0;
      for (const a of out.alternatives) {
        const next = draftFromPlan(a.plan, draft, 'middle');
        const n = next.find((x) => x.instanceId === 'slot-6')!;
        expect(n.cardId).toBe(pinned);
        expect(n.mode).toBe(mode);
        expect(n.note).toBe('고정 메모');
        // 앞 칸으로 옮긴 경우(그 칸의 자동 노드에 가려지던 경우)
        if (n.index < 6) moved++;
      }
      expect(moved).toBeGreaterThan(0);
    }
  });
  it('필수 계승기: 배치 실패는 코드로', () => {
    const catalog = [
      { id: '900001', originalIds: ['100001'], name: '계승기', cards: [cards[0]!.id] },
    ];
    const r = resolveRequired(['900001'], [], catalog, () => true);
    expect('groups' in r).toBe(true);
    if ('groups' in r)
      expect(searchPlans({ ...base, required: r.groups }).error?.code).toBe('required-unplaceable');
    expect(
      resolveRequired(['1', '2', '3', '4', '5', '6', '7'], [], catalog, () => true),
    ).toMatchObject({ error: { code: 'required-too-many' } });
  });
  it('중단 요청', () => {
    expect(searchPlans({ ...base, shouldStop: () => true }).error?.code).toBe('interrupted');
  });
});

describe('정밀 탐색', () => {
  it('초기 결과보다 나빠지지 않고 끝나면 범위 내 최고점', () => {
    let t = 0;
    const events: string[] = [];
    const out = runToEnd(
      preciseSearch(base, { budgetMs: 60_000, now: () => (t += 0.01) }),
      (e) => e && events.push(e.phase),
    );
    expect(events[0]).toBe('initial');
    const fast = searchPlans(base).alternatives[0]!.score.base;
    expect(out.alternatives[0]!.score.base).toBeGreaterThanOrEqual(fast);
    expect(out.preciseScope.completed).toBe(true);
    expect(out.preciseScope.optimalWithinScope).toBe(true);
  });
  it('취소하면 마지막 최고 결과 유지', () => {
    let calls = 0;
    const out = runToEnd(
      preciseSearch(base, { budgetMs: 60_000, now: () => 0, cancelled: () => ++calls > 50 }),
    );
    expect(out.preciseScope.stopped).toBe('cancelled');
    expect(out.preciseScope.completed).toBe(false);
  });
  it('빠른 탐색·검증 도중에도 취소 지점(null)을 내고, 그 뒤 취소를 받는다', () => {
    let cancel = false;
    const gen = preciseSearch(base, { budgetMs: 60_000, now: () => 0, cancelled: () => cancel });
    // 첫 결과(initial)보다 먼저 취소 지점이 온다
    expect(gen.next().value).toBeNull();
    cancel = true;
    const out = runToEnd(gen);
    expect(out.preciseScope.stopped).toBe('cancelled');
  });
  it('시간 예산', () => {
    let t = 0;
    const out = runToEnd(preciseSearch(base, { budgetMs: 5, now: () => (t += 1) }));
    expect(out.preciseScope.stopped).toBe('time-limit');
  });
});

describe('실제 개체와 목표 목적 함수', () => {
  const ind = toIndividualSource(
    {
      id: 'ind1',
      name: '내 개체',
      complete: true,
      images: [],
      composite: null,
      imageSettings: { crop: { top: 0, bottom: 0, left: 0, right: 0 }, columns: 1 },
      source: 'manual',
      cardId: cards[3]!.id,
      memo: '',
      createdAt: '',
      updatedAt: '',
      factors: [
        { id: 'a', name: '중거리', stars: 3, reviewed: true, sources: [] },
        { id: 'b', name: '중거리', stars: 2, reviewed: true, sources: [] },
        { id: 'c', name: '선행', stars: 1, reviewed: true, sources: [] },
      ],
    } as never,
    null,
  )!;
  it('개체 변환: 적인자·본인 추정', () => {
    expect(ind.factors.length).toBe(3);
    expect(ind.own).toEqual({ type: 'middle', stars: 3 });
  });
  it('새 육성 감점이 크면 실제 개체를 부모로 쓰고 그 아래 칸은 비운다', () => {
    const objective = buildObjective({
      weights: { ...OBJECTIVE_PRESETS.balanced, newTraining: 30 },
      runner: cards[0]!,
      race,
      output: 'middle',
      targets: [],
      isOwned: base.isOwned,
    });
    const out = searchPlans({ ...base, individuals: [ind], objective });
    const a = out.alternatives[0]!;
    const slot = a.slots.indexOf(individualKey('ind1'));
    expect([1, 2]).toContain(slot);
    expect(a.slots[slot * 2 + 1]).toBe('');
    expect(a.objective!.parts.newTrainings).toBeLessThan(6);
  });
  it('상성만(가중치 0)은 목적 함수 없음과 같은 점수', () => {
    const objective = buildObjective({
      weights: AFFINITY_ONLY,
      runner: cards[0]!,
      race,
      output: 'middle',
      targets: [],
      isOwned: base.isOwned,
    });
    expect(searchPlans({ ...base, objective }).alternatives[0]!.score.base).toBe(
      searchPlans(base).alternatives[0]!.score.base,
    );
  });
  it('스킬 우선: 목표 계승기를 가진 의상을 부모로', () => {
    const target = cards[9]!;
    const objective = buildObjective({
      weights: OBJECTIVE_PRESETS.skill,
      runner: cards[0]!,
      race,
      output: 'middle',
      isOwned: base.isOwned,
      targets: [{ id: '9', name: '목표', value: 10, cards: [target.id] }],
    });
    const a = searchPlans({ ...base, objective }).alternatives[0]!;
    expect(a.slots.slice(1, 7)).toContain(target.id);
    expect(a.objective!.parts.skill).toBeGreaterThan(0);
  });
});

describe('후보 기준 재설계', () => {
  it('후보마다 정밀 탐색 결과', () => {
    const draft = fillDraft(
      [
        {
          index: 0,
          instanceId: 'slot-0',
          cardId: cards[0]!.id,
          mode: 'auto',
          factor: null,
          factorLocked: false,
        },
      ],
      'middle',
    );
    let t = 0;
    const events = [] as string[];
    const r = runToEnd(
      candidateBatch(
        { ...base, runnerFor: (d) => cards.find((c) => c.id === d[0]!.cardId) },
        draft,
        1,
        [cards[4]!.id, cards[5]!.id],
        null,
        { now: () => (t += 0.05), candidateBudgetMs: 1000 },
      ),
      (e) =>
        e &&
        e.kind === 'result' &&
        e.finished &&
        events.push(e.cardId + ':' + e.outcome?.alternatives[0]?.slots[1]),
    );
    expect(r.complete).toBe(true);
    expect(events).toEqual([`${cards[4]!.id}:${cards[4]!.id}`, `${cards[5]!.id}:${cards[5]!.id}`]);
  });
});

describe('상성 반영 확보 확률과 도달 가능 상한(B안)', () => {
  const target = { id: '9', name: '목표', value: 10, cards: [cards[9]!.id] };
  const white = { id: '8', name: '흰', value: 5 };
  it('기준 상성이면 배율 1, 높으면 오르고 1을 넘지 않는다', () => {
    expect(affinityFactor(AFFINITY_REF.parent, 1)).toBeCloseTo(1);
    expect(affinityFactor(AFFINITY_REF.grandparent, 3)).toBeCloseTo(1);
    expect(affinityFactor(150, 1)).toBeGreaterThan(1);
    const e = { card: cards[9]!, key: cards[9]!.id };
    expect(sourceChance(e, 1, target, 100)).toBe(1);
    expect(sourceChance(e, 3, target)).toBeCloseTo(STAR_CHANCE[2] * 0.5);
  });
  it('출처 없는 목표는 분모에서 빼고 덱으로 넘긴다', () => {
    const pool = cards.slice(1).map((c) => ({ card: c, key: c.id }));
    const sc = skillScale([target, white], cards[0]!, pool, affinity);
    expect(sc.deliverable.map((t) => t.id)).toEqual(['9']);
    expect(sc.undeliverable.map((t) => t.id)).toEqual(['8']);
    expect(sc.ceiling).toBeGreaterThan(0);
  });
  it('스킬 우선: 목표 계승기 의상을 쓰고, 상한 대비 스킬이 원래 값 이상', () => {
    const pool = cards.slice(1).map((c) => ({ card: c, key: c.id }));
    const objective = buildObjective({
      weights: OBJECTIVE_PRESETS.skill,
      runner: cards[0]!,
      race,
      output: 'middle',
      isOwned: base.isOwned,
      targets: [target, white],
      affinity,
      pool,
    });
    const a = searchPlans({ ...base, objective }).alternatives[0]!;
    expect(a.slots.slice(1, 7)).toContain(cards[9]!.id);
    expect(a.objective!.parts.skill).toBeGreaterThanOrEqual(a.objective!.parts.skillRaw);
    expect(objective.affinityWeight).toBe(AFFINITY_TIEBREAK);
  });
  it('정밀 탐색은 목적 함수가 있어도 빠른 결과보다 나빠지지 않는다', () => {
    const pool = cards.slice(1).map((c) => ({ card: c, key: c.id }));
    const objective = buildObjective({
      weights: OBJECTIVE_PRESETS.balanced,
      runner: cards[0]!,
      race,
      output: 'middle',
      isOwned: base.isOwned,
      targets: [target],
      affinity,
      pool,
    });
    let t = 0;
    const fast = searchPlans({ ...base, objective }).alternatives[0]!;
    const out = runToEnd(
      preciseSearch({ ...base, objective }, { budgetMs: 5_000, now: () => (t += 0.05) }),
    );
    expect(out.alternatives[0]!.objective!.total).toBeGreaterThanOrEqual(
      fast.objective!.total - 1e-9,
    );
  });
});

describe('정밀 탐색의 상한(D277)', () => {
  // 모든 조합의 2인·3인 상성이 60: 상성 배율이 기준(1)보다 크다
  const close = buildAffinityIndex({
    items: [{ id: '1', point: 60, members: cards.map((c) => c.characterId) }],
  });
  const targets = [{ id: 's', name: '목표', value: 1, cards: [cards[5]!.id] }];
  const options = { weights: OBJECTIVE_PRESETS.skill, runner: cards[0]!, race, targets };

  it.each([
    ['후보 풀 있음', cards.map((c) => ({ card: c, key: c.id }))],
    ['후보 풀 없음', undefined],
  ])('완성 배치의 상한은 실제 점수보다 작지 않다: %s', (_, pool) => {
    const objective = buildObjective({
      ...options,
      output: 'middle',
      isOwned: base.isOwned,
      affinity: close,
      ...(pool ? { pool } : {}),
    });
    const input: SearchInput = { ...base, affinity: close, objective };
    const p = prepare(input);
    if ('error' in p) throw new Error(p.error.code);
    const space = runToEnd(createPreciseSpace(input, p.prepared))!;
    const { alternatives } = searchPlans(input);
    expect(alternatives.length).toBeGreaterThan(0);
    for (const a of alternatives) {
      expect(a.objective!.parts.skill).toBeGreaterThan(0);
      const nodes = a.slots.map((k) => ({ card: cards.find((c) => c.id === k)!, key: k }));
      expect(space.bound(nodes)).toBeGreaterThanOrEqual(a.objective!.total);
    }
  });
});

describe('실제 개체 중복(6-B4)', () => {
  it('같은 개체는 한 안의 두 칸에 들어가지 않는다(고정해도)', () => {
    const individual = {
      id: 'one',
      name: '개체',
      cardId: cards[3]!.id,
      factors: [{ type: 'middle' as const, stars: 3 }],
      own: { type: 'middle' as const, stars: 3 },
      skills: {},
    };
    const pinned = fillDraft([], 'middle').map((n) =>
      n.index === 4 || n.index === 5
        ? { ...n, cardId: individual.cardId, individualId: 'one', mode: 'exact' as const }
        : n,
    );
    const key = individualKey('one');
    const free = searchPlans({ ...base, individuals: [individual] });
    expect(free.alternatives.length).toBeGreaterThan(0);
    for (const a of free.alternatives)
      expect(a.slots.filter((k) => k === key).length).toBeLessThanOrEqual(1);
    expect(searchPlans({ ...base, individuals: [individual], draft: pinned }).alternatives).toEqual(
      [],
    );
  });
});

describe('정밀 탐색의 준비(D278)', () => {
  const { cards: many, affinity: manyAffinity } = makeWorld(120);
  const targets = many.slice(5, 15).map((c, i) => ({
    id: String(i),
    name: String(i),
    value: 10 - i,
    cards: [c.id],
  }));
  const objective = buildObjective({
    weights: OBJECTIVE_PRESETS.balanced,
    runner: many[0]!,
    race,
    output: 'middle',
    targets,
    isOwned: () => true,
    affinity: manyAffinity,
    pool: many.map((c) => ({ card: c, key: c.id })),
  });
  const input: SearchInput = {
    ...base,
    runner: many[0]!,
    cards: many,
    isOwned: () => true,
    affinity: manyAffinity,
    objective,
  };

  it('준비하는 동안에도 취소를 받는다', () => {
    let work = 0;
    const counted = {
      ...objective,
      slotBonus: (...args: Parameters<typeof objective.slotBonus>) => {
        work++;
        return objective.slotBonus(...args);
      },
    };
    let cancel = false;
    const gen = preciseSearch(
      { ...input, objective: counted },
      { now: () => 0, cancelled: () => cancel },
    );
    while (!gen.next().value); // 첫 결과까지
    work = 0;
    expect(gen.next().value).toBeNull();
    expect(work).toBeLessThanOrEqual(many.length + 2); // 부모 후보 하나의 몫만 셈했다
    cancel = true;
    const out = runToEnd(gen);
    expect(out.preciseScope).toMatchObject({ stopped: 'cancelled', expanded: 0 });
    expect(out.alternatives.length).toBeGreaterThan(0);
    expect(work).toBeLessThanOrEqual(many.length + 2);
  });

  it('조부모 후보는 기여가 큰 순서이고, 같으면 키 순서다. 칸 잠금은 그 칸에만 걸린다', () => {
    const locked = many[20]!.id;
    const draft = fillDraft([], 'middle').map((n) =>
      n.index === 5 ? { ...n, cardId: locked, mode: 'exact' as const } : n,
    );
    const p = prepare({ ...input, draft });
    if ('error' in p) throw new Error(p.error.code);
    const space = runToEnd(createPreciseSpace({ ...input, draft }, p.prepared))!;
    const entry = (i: number) => ({ card: many[i]!, key: many[i]!.id });
    const nodes = [entry(0), entry(1), entry(2)];
    const gain = (e: { card: { characterId: string }; key: string }) =>
      objective.affinityWeight *
        manyAffinity.triple(many[0]!.characterId, many[1]!.characterId, e.card.characterId)! +
      objective.slotBonus(e as never, 3, [entry(0), entry(1), undefined, e as never]);
    const list = space.candidates(nodes, 3, 0);
    expect(list.length).toBeGreaterThan(50);
    const expected = [...list].sort((a, b) => gain(b) - gain(a) || a.key.localeCompare(b.key));
    expect(list.map((e) => e.key)).toEqual(expected.map((e) => e.key));
    expect(space.candidates(nodes, 4, 0).map((e) => e.key)).toEqual(list.map((e) => e.key));
    expect(space.candidates(nodes, 5, 0).map((e) => e.key)).toEqual([locked]);
    expect(space.candidates(nodes, 6, 0).length).toBeGreaterThan(50);
  });
});
