import { describe, expect, it } from 'vitest';
import {
  allocateFactors,
  branchIndices,
  buildLineage,
  childOf,
  copyBranch,
  designLocks,
  draftFromPlan,
  emptyNode,
  evaluateTree,
  fillDraft,
  LineageError,
  matchConstraints,
  moveNode,
  normalizeConstraints,
  normalizeRental,
  raceTypes,
  recommendSlot,
  sixSources,
  slotPath,
  swapBranches,
  trainingTargets,
  validateTrainingOwnership,
  type DraftNode,
  type TopEntry,
} from './index.ts';
import { card, makeWorld } from './fixture.test-util.ts';

const race = { surface: 'turf' as const, distance: 2400, pace: '2' as const };

describe('트리 인덱스', () => {
  it('계승원·계통·이름', () => {
    expect(sixSources(0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(sixSources(7)).toEqual([15, 16]);
    expect(childOf(5)).toBe(2);
    expect(branchIndices(2, 6)).toEqual([2, 5, 6]);
    expect(slotPath(4)).toBe('1-2');
  });
});

describe('목표·배분', () => {
  it('대회 종류·클래식 목표', () => {
    expect(raceTypes(race)).toEqual(['turf', 'middle', 'leader']);
    expect(raceTypes({ ...race, pace: 'escape', surface: 'dirt', distance: 1600 })).toEqual([
      'dirt',
      'mile',
      'runner',
    ]);
    expect(trainingTargets(card(1))).toMatchObject({ turf: 7, dirt: 4, mile: 6 });
    expect(trainingTargets(card(1, { dirt: 7 }))).toMatchObject({ turf: 7, dirt: 7 });
  });
  it('3★ 단위 배분·고정분 차감·칸 부족', () => {
    expect(allocateFactors({ dirt: 7 }, 6, [], 'middle')!.map((f) => f.type)).toEqual([
      'dirt',
      'dirt',
      'dirt',
      'middle',
      'middle',
      'middle',
    ]);
    expect(
      allocateFactors({ dirt: 7 }, 2, [{ type: 'dirt', stars: 3 }], null)!.map((f) => f.type),
    ).toEqual(['dirt', 'dirt']);
    expect(allocateFactors({ dirt: 10 }, 3)).toBeNull();
    expect(allocateFactors({ dirt: null }, 6)).toBeNull();
  });
});

describe('위치 조건', () => {
  const draft: DraftNode[] = fillDraft([], 'middle').map((n) =>
    n.index === 3
      ? { ...n, cardId: '100101', mode: 'branch' }
      : n.index === 5
        ? { ...n, cardId: '100201', mode: 'exact', factorLocked: true }
        : n,
  );
  const has = (id: string) => ['100101', '100201'].includes(id);
  it('검증 오류는 코드로', () => {
    expect(() =>
      normalizeConstraints([{ ...emptyNode(7, 'middle'), cardId: '100101', mode: 'branch' }], has),
    ).toThrow(LineageError);
    expect(() => normalizeConstraints([{ ...emptyNode(1, 'middle'), mode: 'exact' }], has)).toThrow(
      /draft-mode-empty/,
    );
  });
  it('같은 계통 안에서 짝짓기', () => {
    const c = normalizeConstraints(draft, has);
    const keys = [undefined, undefined, undefined, undefined, '100101', '100201', undefined];
    const m = matchConstraints(keys, c, false)!;
    expect(m['slot-5']).toBe(5);
    expect([1, 3, 4]).toContain(m['slot-3']);
    expect(matchConstraints(['x', 'a', 'b', 'c', 'd', '100201', 'f'], c, true)).toBeNull();
    expect(designLocks(c, { 'slot-3': 4 })).toMatchObject({
      4: { cardId: '100101' },
      5: { cardId: '100201', factor: { type: 'middle' } },
    });
  });
});

describe('대여 이력', () => {
  const cards = makeWorld().cards;
  const get = (id: string) => cards.find((c) => c.id === id);
  const ids = cards.slice(0, 7).map((c) => c.id);
  const f = Array.from({ length: 7 }, () => ({ type: 'middle' as const, stars: 3 }));
  it('조부모 위치 → 하위 인덱스 잠금, 자기 계통', () => {
    const r = normalizeRental(
      { position: 4, confirmed: true, cards: ids, factors: f, skills: [] },
      get,
    )!;
    expect(Object.keys(r.locks).map(Number)).toEqual([4, 9, 10, 19, 20, 21, 22]);
    expect(r).toMatchObject({ branch: 1, selfBranch: 1, confirmed: true });
    const p = normalizeRental(
      { position: 2, confirmed: false, cards: ids.slice(0, 3), factors: f, skills: [] },
      get,
    )!;
    expect(p).toMatchObject({ branch: 2, selfBranch: 1, confirmed: false, status: 'planned' });
  });
  it('같은 캐릭터 부모 배치는 오류', () => {
    expect(() =>
      normalizeRental(
        { position: 1, confirmed: false, cards: [ids[0]!, ids[0]!], factors: f, skills: [] },
        get,
      ),
    ).toThrow(/rental-duplicate/);
  });
});

describe('보유 규칙', () => {
  const owned = new Set(['a', 'b', 'c']);
  const node = (index: number, cardId: string) => ({ index, cardId });
  it('자체 1명 이상 + 대여 최대 1명', () => {
    const nodes = [node(0, 'x'), node(1, 'a'), node(2, 'z')];
    const rentals = [
      { position: 2, trainingIndex: 0, kind: 'parent' as const, status: 'target' as const },
    ];
    expect(
      validateTrainingOwnership(nodes, (id) => owned.has(id), rentals, { allowUnownedRunner: true })
        .passed,
    ).toBe(true);
    const bad = validateTrainingOwnership(nodes, (id) => owned.has(id), [], {
      allowUnownedRunner: true,
    });
    expect(bad.passed).toBe(false);
  });
});

describe('편집 연산', () => {
  const base = fillDraft([], 'middle').map((n) =>
    n.index && n.index <= 6 ? { ...n, cardId: String(100000 + n.index * 100 + 1) } : n,
  );
  it('이동은 개체만, 조상은 제자리', () => {
    const d = moveNode(base, 1, 2, { output: 'middle' });
    expect(d[1]!.cardId).toBe('100201');
    expect(d[2]!.cardId).toBe('100101');
    expect(d[3]!.cardId).toBe('100301');
  });
  it('정확 고정·계통 제한', () => {
    const d = base.map((n) =>
      n.index === 3
        ? { ...n, mode: 'exact' as const }
        : n.index === 4
          ? { ...n, mode: 'branch' as const }
          : n,
    );
    expect(() => moveNode(d, 3, 5, { output: 'middle' })).toThrow(/move-exact/);
    expect(() => moveNode(d, 4, 5, { output: 'middle' })).toThrow(/move-branch/);
    expect(() =>
      moveNode(d, 1, 2, { output: 'middle', base: { rentalLocks: { 2: { cardId: '100201' } } } }),
    ).toThrow(/move-rental/);
  });
  it('계통 복사·교환', () => {
    const c = copyBranch(base, 1, 2, { output: 'middle', token: 't' });
    expect([c[2]!.cardId, c[5]!.cardId, c[6]!.cardId]).toEqual(['100101', '100301', '100401']);
    const s = swapBranches(base, 1, 2, { output: 'middle' });
    expect([s[1]!.cardId, s[3]!.cardId, s[2]!.cardId, s[5]!.cardId]).toEqual([
      '100201',
      '100501',
      '100101',
      '100301',
    ]);
    expect(() => swapBranches(base, 1, 3, { output: 'middle' })).toThrow(/swap-nested/);
  });
  describe('실제 개체 칸 복사·교환(D42)', () => {
    // #1에 실제 개체를 둔다. 그 아래 #3·#4 카드는 초안에 남아 있지만 가려진다
    const linked = base.map((n) => (n.index === 1 ? { ...n, individualId: 'ind' } : n));
    const individual = { id: 'ind', name: '내 개체', cardId: '100101', factors: [], own: null };
    const hiddenIn = (d: DraftNode[]) =>
      evaluateTree(d, {
        card: (id) => ({ ...card(1), id, characterId: id.slice(0, 4) }),
        isOwned: () => true,
        race,
        individuals: () => ({ ...individual, skills: {} }),
      }).hidden;

    it.each([true, false])('#0으로 복사하면 카드만 옮기고 윗세대가 보인다(한 칸 %s)', (single) => {
      const c = copyBranch(linked, 1, 0, { single, output: 'middle' });
      expect(c[0]).toMatchObject({ cardId: '100101', mode: 'auto', factor: null });
      expect(c[0]).not.toHaveProperty('individualId');
      // 계통 복사면 #1의 부모(#3·#4)가 #1·#2로 온다. 한 칸이면 #1은 그대로 실제 개체다
      expect([c[1]!.cardId, c[2]!.cardId]).toEqual(
        single ? ['100101', '100201'] : ['100301', '100401'],
      );
      expect(hiddenIn(c).has(1)).toBe(false);
      expect(hiddenIn(c).has(2)).toBe(false);
      expect(hiddenIn(c).has(3)).toBe(single);
    });

    it('다른 칸으로 복사하거나 교환하면 개체 연결을 지킨다', () => {
      const c = copyBranch(linked, 1, 2, { output: 'middle' });
      expect([c[1]!.individualId, c[2]!.individualId]).toEqual(['ind', 'ind']);
      const s = swapBranches(linked, 1, 2, { output: 'middle' });
      expect(s[2]!.individualId).toBe('ind');
      expect(s[1]!.individualId).toBeUndefined();
    });
  });
  it('자동 결과 반영은 잠금·메모를 이어받는다', () => {
    const prev = base.map((n) => (n.index === 1 ? { ...n, factorLocked: true, note: '메모' } : n));
    const d = draftFromPlan(
      {
        nodes: [
          {
            index: 1,
            depth: 1,
            cardId: '109901',
            characterId: '1099',
            factor: { type: 'middle', stars: 3 },
            skills: [],
            instanceId: 'slot-1',
          },
        ],
      },
      prev,
      'middle',
    );
    expect(d[1]).toMatchObject({ cardId: '109901', factorLocked: true, note: '메모' });
    expect(d[2]!.cardId).toBe('');
  });
});

describe('평가·한 칸 추천', () => {
  const { cards, affinity } = makeWorld();
  const get = (id: string) => cards.find((c) => c.id === id);
  const owned = new Set(cards.map((c) => c.id));
  const ctx = { card: get, isOwned: (id: string) => owned.has(id), race };
  const filled = fillDraft([], 'middle').map((n) =>
    n.index <= 6 ? { ...n, cardId: cards[n.index]!.id } : n,
  );
  it('대회 밖 적인자·같은 캐릭터 경고', () => {
    const d = filled.map((n) =>
      n.index === 3
        ? { ...n, factor: { type: 'dirt' as const, stars: 3 } }
        : n.index === 4
          ? { ...n, cardId: cards[3]!.id }
          : n,
    );
    const ev = evaluateTree(d, ctx);
    expect(ev.warnings.get(3)).toContainEqual({ code: 'off-race-factor' });
    expect(ev.warnings.get(1)).toContainEqual({ code: 'duplicate-character' });
  });
  it('다른 칸의 기존 경고 때문에 모든 후보가 위반이 되지 않는다', () => {
    const d = filled.map((n) =>
      n.index === 3 ? { ...n, factor: { type: 'dirt' as const, stars: 3 } } : n,
    );
    const rows = recommendSlot(d, 6, cards, { ...ctx, affinity });
    expect(rows.length).toBe(cards.length);
    expect(rows.some((r) => r.valid)).toBe(true);
    // 부모와 같은 캐릭터를 넣으면 그 후보만 위반
    const dup = rows.find((r) => r.cardId === cards[2]!.id)!;
    expect(dup.valid).toBe(false);
    expect(rows[0]!.score.base).toBeGreaterThanOrEqual(rows.at(-1)!.score.base);
  });
});

describe('윗세대 구성', () => {
  const { cards, affinity } = makeWorld(20);
  const owned = new Set(cards.map((c) => c.id));
  const top = (ids: number[]): TopEntry[] =>
    ids.map((i) => ({ card: cards[i]!, key: cards[i]!.id }));
  it('7칸이 정해지면 31칸까지 성립', () => {
    const r = buildLineage({
      top: top([0, 1, 2, 3, 4, 5, 6]),
      cards,
      isOwned: (id) => owned.has(id),
      race,
      output: 'middle',
      affinity,
      control: { pairLimit: 40 },
    });
    expect('plan' in r).toBe(true);
    if ('plan' in r) {
      expect(r.plan.nodes.length).toBeGreaterThanOrEqual(15);
      expect(r.plan.nodes.filter((n) => n.depth === 3).length).toBe(8);
      expect(r.plan.checks.every((c) => c.passed)).toBe(true);
      expect(r.plan.rentalStages).toEqual([]);
    }
  });
  it('실제 개체 부모: 그 아래 계통은 그리지 않는다', () => {
    const t: (TopEntry | null)[] = top([0, 1, 2, 3, 4, 5, 6]);
    t[1] = {
      ...t[1]!,
      key: 'i:x',
      individual: {
        id: 'x',
        name: '개체',
        cardId: cards[1]!.id,
        factors: [
          { type: 'middle', stars: 3 },
          { type: 'middle', stars: 2 },
        ],
        own: { type: 'middle', stars: 3 },
        skills: {},
      },
    };
    t[3] = null;
    t[4] = null;
    const r = buildLineage({
      top: t,
      cards,
      isOwned: (id) => owned.has(id),
      race,
      output: 'middle',
      affinity,
      control: { pairLimit: 40 },
    });
    expect('plan' in r).toBe(true);
    if ('plan' in r) {
      expect(r.plan.nodes.some((n) => n.index === 3 || n.index === 7)).toBe(false);
      expect(r.plan.opaque).toContain(3);
      expect(r.plan.registered).toContain(1);
    }
  });
  it('주자 시작 A 불가는 코드로', () => {
    const t = top([0, 1, 2, 3, 4, 5, 6]);
    t[0] = { card: card(30, { leader: 1 }), key: 'x' };
    const r = buildLineage({
      top: t,
      cards,
      isOwned: () => true,
      race,
      output: 'middle',
      affinity,
    });
    expect('error' in r && r.error.code).toBe('runner-start');
  });
});

describe('한쪽 부모가 실제 개체인 가계도 평가(D276)', () => {
  const { cards } = makeWorld(18);
  // 부모 1은 보유, 그 조부모 둘은 미보유. 부모 2는 육성을 마친 실제 개체(그 아래는 빈칸)
  const missing = new Set([cards[3]!.id, cards[4]!.id]);
  const individual = {
    id: 'ind',
    name: '내 개체',
    cardId: cards[2]!.id,
    factors: [],
    own: null,
    skills: {},
  };
  const ctx = {
    card: (id: string) => cards.find((c) => c.id === id),
    isOwned: (id: string) => !missing.has(id),
    race,
    individuals: () => individual,
  };
  const draft = fillDraft([], 'middle').map((n) =>
    n.index <= 4
      ? {
          ...n,
          cardId: cards[n.index]!.id,
          ...(n.index === 2 ? { individualId: 'ind' } : {}),
        }
      : n,
  );
  const codesAt = (ev: ReturnType<typeof evaluateTree>, i: number) =>
    (ev.warnings.get(i) ?? []).map((w) => w.code);

  it('반대쪽 부모를 통째로 빌리는 것으로 본다(자동 설계와 같은 규칙)', () => {
    const ev = evaluateTree(draft, ctx);
    expect(codesAt(ev, 1)).not.toContain('two-rentals');
    expect(ev.rentalStages.map((r) => r.position)).toEqual([1]);
    expect(ev.nodes.get(3)!.acquisition).toBe('rental');
  });
  it('한 칸 추천이 보유한 부모 후보를 막지 않는다', () => {
    const { affinity } = makeWorld(18);
    const rows = recommendSlot(draft, 1, [cards[9]!], { ...ctx, affinity });
    expect(rows[0]!.reasons).toEqual([]);
    expect(rows[0]!.valid).toBe(true);
  });
  it('실제 개체가 없고 반대쪽에도 보유 조부모가 없으면 전처럼 막는다', () => {
    const plain = draft.map((n) => ({ ...n, individualId: undefined }));
    expect(codesAt(evaluateTree(plain, ctx), 1)).toContain('two-rentals');
  });
});
