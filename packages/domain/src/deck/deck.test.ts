import { describe, expect, it } from 'vitest';
import type { Support, SupportPerformanceSlim, SkillIndexItem } from '@uma/schema/data';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import { buildSkillIndex } from '../skills/index.ts';
import {
  acquisition,
  balancedDeck,
  buildCandidates,
  designFactorDeck,
  extraCandidates,
  factorBenefit,
  fixedScore,
  fixedSkillValues,
  goalSkillValues,
  guideDeckTargets,
  DECK_CORE,
  UPPER_SHARE,
  PRIORITY_TAIL,
  priorityTargets,
  upperShareFor,
  LEGACY_WEIGHTS,
  mainDeckWarnings,
  routeDelta,
  supportSkills,
  type DeckCandidate,
  type DeckSkill,
} from './index.ts';

const FULL = { hint: 100, pt: 100, training: 100 };
function cand(id: string, over: Partial<DeckCandidate> = {}): DeckCandidate {
  return {
    id,
    characterId: `c${id}`,
    type: 'speed',
    rarity: 3,
    owned: true,
    step: 4,
    skills: [],
    perf: FULL,
    rentalPerf: FULL,
    ...over,
  };
}
const sk = (...ids: string[]) => ids.map((id) => ({ id, route: 'hint' as const }));
const val = (id: string, value: number, must = false): DeckSkill => ({ id, value, must });
const ids = (r: ReturnType<typeof balancedDeck>) => r.slots.map((s) => s?.cardId ?? '');

describe('balancedDeck', () => {
  it('필수를 정해도 핵심 대상을 더 많이 덮는 덱을 놓치지 않는다(D123)', () => {
    let seed = 3;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const names = Array.from({ length: 40 }, (_, i) => `s${i}`);
    let compared = 0;
    for (let n = 0; n < 60; n++) {
      const cards = Array.from({ length: 80 }, (_, i) =>
        cand(String(i), {
          skills: sk(...names.filter(() => rand() < 0.1)),
          perf: { hint: rand() * 100, pt: rand() * 100, training: rand() * 100 },
        }),
      );
      const must = new Set(names.filter(() => rand() < 0.08));
      const skills = names.map((id) => ({ ...val(id, 1 + rand() * 9), core: true }));
      const covers = (r: { covered: ReadonlySet<string> }) =>
        names.filter((id) => r.covered.has(id)).length;
      const free = balancedDeck(cards, skills);
      if (!must.size || ![...must].every((id) => free.covered.has(id))) continue;
      compared++;
      const forced = balancedDeck(
        cards,
        skills.map((s) => ({ ...s, must: must.has(s.id) })),
      );
      expect(forced.missingRequired).toEqual([]);
      expect(covers(forced)).toBeGreaterThanOrEqual(covers(free));
    }
    expect(compared).toBeGreaterThan(10);
  });

  it('목표 스킬이 없는 카드는 후보에서 빠지고, 빈칸은 null', () => {
    const r = balancedDeck([cand('1', { skills: sk('a') }), cand('2')], [val('a', 10)]);
    expect(ids(r)).toEqual(['1', '', '', '', '', '']);
  });

  it('보유 5칸 + 대여 1칸: 미보유는 한 장만', () => {
    const cards = ['1', '2', '3'].map((id) => cand(id, { owned: false, skills: sk(`s${id}`) }));
    const r = balancedDeck(
      cards,
      ['s1', 's2', 's3'].map((id) => val(id, 10)),
    );
    expect(r.slots.filter(Boolean)).toHaveLength(1);
    expect(r.slots[5]).toMatchObject({ rental: true });
  });

  it('같은 캐릭터·인자작 대상 캐릭터는 함께 쓰지 않는다', () => {
    const cards = [
      cand('1', { characterId: 'x', skills: sk('a') }),
      cand('2', { characterId: 'x', skills: sk('b') }),
      cand('3', { characterId: 'y', skills: sk('c') }),
    ];
    const r = balancedDeck(
      cards,
      ['a', 'b', 'c'].map((id) => val(id, 10)),
      {
        excludedCharacters: ['y'],
      },
    );
    expect(r.slots.filter(Boolean)).toHaveLength(1);
  });

  it('필수 스킬은 가치와 별개로 먼저 확보한다(희소한 것 먼저)', () => {
    const cards = [
      cand('1', { skills: sk('big') }),
      cand('2', { skills: sk('must1') }),
      cand('3', { skills: sk('must2') }),
      cand('4', { skills: sk('must2') }),
    ];
    const r = balancedDeck(cards, [val('big', 60), val('must1', 1, true), val('must2', 1, true)], {
      slots: 3,
    });
    expect(r.slots[0]!.cardId).toBe('2'); // 희소도 1 > 0.5
    expect(r.slots[0]!.reason).toBe('must');
    expect(r.requiredCovered).toBe(2);
    expect(r.missingRequired).toEqual([]);
  });

  it('같은 유형이 이미 있으면 성능 가점을 1/(1+0.35n)로 깎는다', () => {
    const cards = [
      cand('1', { skills: sk('a'), type: 'speed' }),
      cand('2', { skills: sk('b'), type: 'speed' }),
      cand('3', { skills: sk('c'), type: 'stamina', perf: { hint: 90, pt: 90, training: 90 } }),
    ];
    const r = balancedDeck(
      cards,
      ['a', 'b', 'c'].map((id) => val(id, 10)),
      { slots: 3 },
    );
    // 1 먼저(동점 → id), 그다음 같은 유형인 2(감점)보다 3이 앞선다
    expect(r.slots.slice(0, 2).map((s) => s!.cardId)).toEqual(['1', '3']);
    const second = r.slots.find((s) => s?.cardId === '2')!;
    expect(second.sameType).toBe(1);
    expect(second.multiplier).toBeCloseTo(1 / 1.35);
  });

  it('이미 확보한 스킬(본체)은 새 스킬로 치지 않는다', () => {
    const cards = [
      cand('1', { skills: sk('a') }),
      cand('2', { skills: sk('b'), perf: { hint: 0, pt: 0, training: 0 } }),
    ];
    const r = balancedDeck(cards, [val('a', 10), val('b', 10)], { covered: ['a'], slots: 2 });
    expect(r.slots.find((s) => s?.cardId === '1')!.gains).toEqual([]);
    expect(r.slots.find((s) => s?.cardId === '2')!.gains.map((g) => g.skillId)).toEqual(['b']);
  });

  it('고정 카드는 먼저 들어가고 나머지를 채운다', () => {
    const cards = [cand('1', { skills: sk('a') }), cand('2', { skills: sk('b') }), cand('9')];
    const r = balancedDeck(cards, [val('a', 50), val('b', 10)], {
      fixed: [{ cardId: '9' }],
      slots: 3,
    });
    expect(r.slots.find((s) => s?.cardId === '9')!.reason).toBe('fixed');
    expect(r.slots.filter(Boolean)).toHaveLength(3);
  });

  it('고정 카드가 둘 다 대여면 한 장만 대여 칸에 넣고, 빠진 카드는 확보에 세지 않는다', () => {
    const cards = [
      cand('1', { skills: sk('a'), owned: false }),
      cand('2', { skills: sk('b'), owned: false }),
      cand('3', { skills: sk('c') }),
    ];
    const r = balancedDeck(cards, [val('a', 10), val('b', 10), val('c', 10)], {
      fixed: [{ cardId: '1' }, { cardId: '2' }],
      slots: 3,
    });
    const ids = r.slots.filter(Boolean).map((s) => s!.cardId);
    expect(ids).toContain('1');
    expect(ids).not.toContain('2');
    expect(r.covered.has('b')).toBe(false);
  });

  it('대여 칸이 찬 뒤 대여로 고정한 보유 카드는 보유 칸에 둔다', () => {
    const cards = [cand('1', { skills: sk('a'), owned: false }), cand('2', { skills: sk('b') })];
    const r = balancedDeck(cards, [val('a', 10), val('b', 10)], {
      fixed: [{ cardId: '1' }, { cardId: '2', rental: true }],
      slots: 3,
    });
    expect(r.slots.find((s) => s?.cardId === '2')!.rental).toBe(false);
    expect(r.covered.has('b')).toBe(true);
  });

  it('내 돌파가 낮은 보유 카드는 풀돌 대여가 낫다면 대여 칸으로 쓴다', () => {
    const low = { hint: 10, pt: 10, training: 10 };
    const cards = [cand('1', { skills: sk('a'), step: 0, perf: low, rentalPerf: FULL })];
    const r = balancedDeck(cards, [val('a', 10)]);
    expect(r.slots[5]).toMatchObject({ cardId: '1', rental: true, step: 4 });
  });

  it('대여 칸은 덱에 든 보유 카드 가운데 이득이 가장 큰 카드에 쓴다(D266)', () => {
    const at = (n: number) => ({ hint: n, pt: 0, training: 0 });
    const cards = [
      cand('1', { skills: sk('a'), step: 3, perf: at(94), rentalPerf: at(100) }),
      cand('2', { skills: sk('b'), step: 0, perf: at(0), rentalPerf: at(84) }),
    ];
    const opts = {
      slots: 2,
      sameTypePenalty: 0,
      weights: { skill: 50, hint: 50, pt: 0, training: 0 },
    };
    const r = balancedDeck(cards, [val('a', 10), val('b', 10)], opts);
    expect(r.slots.map((s) => [s!.cardId, s!.rental])).toEqual([
      ['1', false],
      ['2', true],
    ]);
    // 스킬 50 + 50, 성능 94 × 0.5 + 84 × 0.5
    expect(r.total).toBeCloseTo(189);
    // 직접 고정한 보유 카드는 보유 칸에 그대로 둔다
    const fixed = balancedDeck(cards, [val('a', 10), val('b', 10)], {
      ...opts,
      fixed: [{ cardId: '2', slot: 0 }],
    });
    expect(fixed.slots.map((s) => [s!.cardId, s!.rental])).toEqual([
      ['2', false],
      ['1', true],
    ]);
  });

  it('빌려야만 순위가 오르는 보유 카드도 대여해서 시작해 본다(D325)', () => {
    // 1번을 빌리면(70) 2번은 내 돌파로 가장 낮아(10) 덱에서 빠진다: 70 + 20.
    // 2번을 빌려야(65) 1번을 내 것으로 쓰고도 더 높다: 30 + 65
    const at = (n: number) => ({ hint: n, pt: 0, training: 0 });
    const cards = [
      cand('1', { skills: sk('a'), step: 1, perf: at(30), rentalPerf: at(70) }),
      cand('2', { skills: sk('b'), step: 0, perf: at(10), rentalPerf: at(65) }),
      cand('3', { skills: sk('c'), perf: at(20), rentalPerf: at(20) }),
    ];
    const r = balancedDeck(cards, [val('a', 1), val('b', 1), val('c', 1)], {
      slots: 2,
      sameTypePenalty: 0,
      weights: { skill: 0, hint: 1, pt: 0, training: 0 },
    });
    expect(r.slots.map((s) => [s!.cardId, s!.rental])).toEqual([
      ['1', false],
      ['2', true],
    ]);
    expect(r.total).toBeCloseTo(95);
  });

  it('보유 카드를 하나씩 빌려 다시 찾은 덱보다 못한 경우가 줄어든다(D325)', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const perfAt = (step: number, full: number) => (full * (4 + step)) / 8;
    const names = Array.from({ length: 40 }, (_, i) => `s${i}`);
    let missed = 0;
    for (let n = 0; n < 40; n++) {
      const cards = Array.from({ length: 60 }, (_, i) => {
        const step = ([0, 1, 2, 3, 4] as const)[Math.floor(rand() * 5)]!;
        const full = { hint: rand() * 100, pt: rand() * 100, training: rand() * 100 };
        return cand(String(i), {
          step,
          type: (['speed', 'stamina', 'power', 'guts', 'wit'] as const)[i % 5],
          skills: sk(...names.filter(() => rand() < 0.1)),
          perf: {
            hint: perfAt(step, full.hint),
            pt: perfAt(step, full.pt),
            training: perfAt(step, full.training),
          },
          rentalPerf: full,
        });
      });
      const skills = names.map((id) => ({ ...val(id, 1 + rand() * 9), core: rand() < 0.4 }));
      const score = (r: ReturnType<typeof balancedDeck>) =>
        skills.filter((s) => s.core && r.covered.has(s.id)).length * 1e6 + r.total;
      const found = score(balancedDeck(cards, skills));
      const best = Math.max(
        ...cards
          .filter((c) => c.step < 4)
          .map((c) =>
            score(balancedDeck(cards, skills, { fixed: [{ cardId: c.id, rental: true }] })),
          ),
      );
      if (best > found + 1e-6) missed++;
    }
    // 시작을 늘리기 전에는 40건 가운데 37건이었다. 모두 없애려면 계산이 몇십 배로 늘어 21건에서 멈췄다
    expect(missed).toBeLessThanOrEqual(21);
  }, 60000);

  it('본체가 이미 가진 필수는 시작 카드의 순위를 올리지 않는다(D267)', () => {
    // 모두 같은 캐릭터라 한 장만 넣는다. 1번은 가장 희소한 필수 하나, 2번은 필수 둘을 새로 준다.
    // 4번은 새로 주는 필수가 하나뿐인데, 본체가 가진 필수까지 세면 2번보다 앞서 시작 카드 자리를 차지한다
    const card = (id: string, ...skills: string[]) =>
      cand(id, { characterId: 'x', skills: sk(...skills) });
    const cards = [
      card('1', 'solo'),
      card('2', 'a', 'b'),
      card('3', 'a', 'b'),
      card('4', 'a', 'own1', 'own2'),
    ];
    const must = ['own1', 'own2', 'solo', 'a', 'b'].map((id) => val(id, 1, true));
    const r = balancedDeck(cards, must, { covered: ['own1', 'own2'], multiStart: 2 });
    expect(r.requiredCovered).toBe(2);
    expect(r.slots[0]!.cardId).toBe('2');
  });

  it('경로 계수: 이벤트 스킬을 낮게 본다', () => {
    const cards = [
      cand('1', { skills: [{ id: 'a', route: 'event' }] }),
      cand('2', { skills: sk('b') }),
    ];
    const r = balancedDeck(cards, [val('a', 10), val('b', 9)], {
      routeFactor: { hint: 1, event: 0.5 },
      slots: 2,
      weights: { skill: 100, hint: 0, pt: 0, training: 0 },
    });
    expect(r.slots.filter(Boolean)[0]!.cardId).toBe('2');
  });

  it('같은 분야 체감: softCap을 넘으면 decay를 곱한다', () => {
    const cards = [cand('1', { skills: sk('a', 'b', 'c') })];
    const skills = ['a', 'b', 'c'].map((id) => ({ ...val(id, 10), category: 'speed' as const }));
    const r = balancedDeck(cards, skills, { diminishing: { speed: { softCap: 1, decay: 0.5 } } });
    expect(r.slots[0]!.gains.map((g) => g.value)).toEqual([10, 5, 2.5]);
  });

  it('스탯 보정: 목표 비중이 큰 유형의 성능 가점을 올린다', () => {
    const cards = [
      cand('1', { skills: sk('a'), type: 'speed' }),
      cand('2', { skills: sk('b'), type: 'wit' }),
    ];
    const r = balancedDeck(cards, [val('a', 10), val('b', 10)], {
      slots: 2,
      statBalance: 1,
      statWeights: { speed: 0.1, stamina: 0.2, power: 0.2, guts: 0.1, wit: 0.4 },
    });
    expect(r.slots.filter(Boolean)[0]!.cardId).toBe('2');
  });

  it('핵심 대상: 핵심을 많이 주는 카드에서도 시작하고, 핵심을 더 덮는 덱을 고른다', () => {
    // 탐욕은 성능이 높은 A(핵심 1)를 먼저 골라 같은 캐릭터 B(핵심 2)를 못 쓴다
    const cards = [
      cand('1', { characterId: 'x', skills: sk('c1') }),
      cand('2', {
        characterId: 'x',
        skills: sk('c2', 'c3'),
        perf: { hint: 0, pt: 0, training: 0 },
      }),
      cand('3', { characterId: 'y', skills: sk('n') }),
    ];
    const core = (id: string, value: number) => ({ ...val(id, value), core: true });
    const skills = [core('c1', 10), core('c2', 1), core('c3', 1), val('n', 1)];
    const r = balancedDeck(cards, skills, { slots: 2 });
    expect(
      r.slots
        .filter(Boolean)
        .map((x) => x!.cardId)
        .sort(),
    ).toEqual(['2', '3']);
    // 핵심 표시가 없으면(현행 골든과 같은 경우) 가중 합계로 고른다
    const plain = balancedDeck(
      cards,
      skills.map(({ core: _, ...s }) => s),
      { slots: 2 },
    );
    expect(
      plain.slots
        .filter(Boolean)
        .map((x) => x!.cardId)
        .sort(),
    ).toEqual(['1', '3']);
  });

  it('다중 시작: 첫 카드 편향을 줄인다(필수를 더 많이 덮는 시작을 고름)', () => {
    // 탐욕(시작 없음)은 must1+big(1)을 먼저 고르면 같은 캐릭터라 must2를 못 얻는다
    const cards = [
      cand('1', { characterId: 'x', skills: sk('m1', 'big') }),
      cand('2', { characterId: 'x', skills: sk('m2') }),
      cand('3', { characterId: 'y', skills: sk('m1') }),
    ];
    const r = balancedDeck(cards, [val('m1', 1, true), val('m2', 1, true), val('big', 60)], {
      slots: 2,
    });
    expect(r.requiredCovered).toBe(2);
  });

  it('넣을 수 없는 고정 카드가 있어도 고정이 없을 때와 같은 덱을 찾는다(D18)', () => {
    // 첫 카드를 1번으로 시작하면 c를 놓친다. 2번에서 시작해야 핵심 넷을 모두 덮는다
    const cards = [
      cand('1', { skills: sk('a', 'd') }),
      cand('2', { skills: sk('a', 'b') }),
      cand('3', { skills: sk('c', 'd') }),
    ];
    const skills = ['a', 'b', 'c', 'd'].map((id) => ({ ...val(id, 10), core: true }));
    const plain = balancedDeck(cards, skills, { slots: 2 });
    expect(ids(plain)).toEqual(['2', '3']);
    const r = balancedDeck(cards, skills, { slots: 2, fixed: [{ cardId: '없는 카드' }] });
    expect(r).toEqual(plain);
  });

  it('칸을 정한 고정 카드는 그 칸에 두고, 나머지가 빈 칸을 앞에서부터 채운다(D19)', () => {
    const cards = ['1', '2', '3'].map((id) => cand(id, { skills: sk('a', id) }));
    const skills = [val('a', 10), val('1', 9), val('2', 5), val('3', 1)];
    const r = balancedDeck(cards, skills, { slots: 4, fixed: [{ cardId: '3', slot: 2 }] });
    expect(ids(r)).toEqual(['1', '2', '3', '']);
    // 보유 카드만으로 다 차면 칸을 정하지 않은 카드가 대여 칸으로 간다
    const full = balancedDeck(cards, skills, { slots: 3, fixed: [{ cardId: '3', slot: 1 }] });
    expect(ids(full)).toEqual(['1', '3', '2']);
  });
  it('같은 칸을 두 장이 정하면 먼저 정한 카드가 그 칸을, 다음 카드는 빈 칸을 쓴다(D19)', () => {
    const cards = ['1', '2'].map((id) => cand(id, { skills: sk(id) }));
    const fixed = ['1', '2'].map((cardId) => ({ cardId, slot: 1 }));
    const r = balancedDeck(cards, [val('1', 1), val('2', 1)], { slots: 4, fixed });
    expect(ids(r)).toEqual(['2', '1', '', '']);
  });
});

describe('고정 가중치(현행)', () => {
  const base = {
    suitable: true,
    matches: 2,
    required: false,
    bookmarked: false,
    guide: false,
    duplicate: false,
  };
  it('필수 1000 / 북마크 60 / 공략 40 / 기본 5+8n, 중복 ×0.15', () => {
    expect(fixedScore({ ...base, id: '1', required: true })).toBe(1000);
    expect(fixedScore({ ...base, id: '1', bookmarked: true })).toBe(60);
    expect(fixedScore({ ...base, id: '1', guide: true })).toBe(40);
    expect(fixedScore({ ...base, id: '1' })).toBe(21);
    expect(fixedScore({ ...base, id: '1', duplicate: true })).toBeCloseTo(3.15);
    expect(fixedScore({ ...base, id: '1', duplicate: true, required: true })).toBe(1000);
    expect(fixedScore({ ...base, id: '1', suitable: false, required: true })).toBe(0);
  });
  it('덱 가치는 60으로 자르고 필수는 must', () => {
    const v = fixedSkillValues([
      { ...base, id: 'r', required: true },
      { ...base, id: 'n', suitable: false },
    ]);
    expect(v).toEqual([{ id: 'r', value: LEGACY_WEIGHTS.cap, must: true, category: undefined }]);
  });
});

// ─── 목표 기반 ───────────────────────────────────────

function valuation(
  skillId: string,
  score: number,
  over: Partial<SkillValuation> = {},
): SkillValuation {
  return {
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
    grade: score >= 5 ? 'core' : score > 0 ? 'nice' : 'none',
    obtainable: true,
    rank: 1,
    zones: [],
    reasons: [],
    ...over,
  };
}
function profile(skills: SkillValuation[]): GoalProfile {
  return {
    skills,
    statProfile: {
      weights: { speed: 0.2, stamina: 0.2, power: 0.2, guts: 0.2, wit: 0.2 },
      order: [],
    },
    balance: [],
    index: Object.fromEntries(skills.map((v, i) => [v.skillId, i])),
  } as unknown as GoalProfile;
}
function skillItem(id: string, over: Partial<SkillIndexItem> = {}): SkillIndexItem {
  return {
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
    ...over,
  };
}
function support(id: string, hint: string[], over: Partial<Support> = {}): Support {
  return {
    id,
    characterId: `c${id}`,
    name: id,
    title: null,
    nameJa: id,
    titleJa: '',
    rarity: 3,
    type: 'speed',
    hintSkills: hint,
    eventSkills: [],
    dates: { krDate: null, krEstimated: null, jpDate: null },
    ...over,
  };
}
const perf = (id: string, v: number): SupportPerformanceSlim => ({
  id,
  rarity: 3,
  maxLevel: 50,
  levels: [30, 35, 40, 45, 50],
  values: {
    hintLevel: [v, v, v, v, v],
    hintRate: [v, v, v, v, v],
    skillPt: [v, v, v, v, v],
    initialPt: [v, v, v, v, v],
    race: [v, v, v, v, v],
    training: [v * 0.5, v * 0.6, v * 0.7, v * 0.8, v],
    friendship: [v, v, v, v, v],
    motivation: [v, v, v, v, v],
    specialty: [v, v, v, v, v],
    bond: [v, v, v, v, v],
  },
});
const file = <T>(items: T[]) => ({ schemaVersion: 1 as const, meta: { sources: [] }, items });

describe('goalSkillValues', () => {
  const p = profile([
    valuation('a', 10),
    valuation('b', 1),
    valuation('req', 0, { grade: 'required' }),
    valuation('ng', 9, { suitable: false }),
    valuation('uniq', 9, { obtainable: false }),
  ]);
  it('적합·획득 가능 스킬만, 필수 등급은 must', () => {
    const v = goalSkillValues(p, () => true);
    expect(v.map((s) => s.id)).toEqual(['a', 'b', 'req']);
    expect(v.find((s) => s.id === 'req')!.must).toBe(true);
  });
  it('북마크는 최고 점수의 절반까지 올린 뒤 핵심 대상으로 두고, 제외·본육성 중복을 반영', () => {
    const bm = goalSkillValues(p, () => true, { bookmarked: new Set(['b']) });
    const b = bm.find((s) => s.id === 'b')!;
    expect(b).toMatchObject({ core: true, noDecay: true });
    // 핵심과 같은 보정: √(하한 × 최고) × boost
    expect(b.value).toBeCloseTo(Math.sqrt(10 * 0.5 * 10) * DECK_CORE.boost);
    const v = goalSkillValues(p, () => true, {
      bookmarked: new Set(['b']),
      duplicate: new Set(['b']),
    });
    expect(v.find((s) => s.id === 'b')!.value).toBeCloseTo(
      Math.sqrt(10 * 0.5 * 10) * DECK_CORE.boost * 0.15,
    );
    const ex = goalSkillValues(p, () => true, { excluded: new Set(['a']) });
    expect(ex.some((s) => s.id === 'a')).toBe(false);
  });

  it('덱 핵심 대상: 흰 인자 대상 안에서 최고 점수의 절반 이상, 가치 ×boost', () => {
    const v = goalSkillValues(p, () => true);
    const a = v.find((s) => s.id === 'a')!;
    expect(a).toMatchObject({ core: true, noDecay: true, value: 10 * DECK_CORE.boost });
    expect(v.find((s) => s.id === 'b')!.core).toBe(false);
    expect(v.find((s) => s.id === 'req')!.core).toBe(true); // 필수는 항상 대상
  });

  it('금색(흰 인자 대상 아님) 가치의 일부를 하위 스킬에 넘긴다', () => {
    const gold = profile([valuation('gold', 20), valuation('white', 1)]);
    const v = goalSkillValues(gold, (id) => id !== 'gold', {
      upper: (id) => (id === 'white' ? ['gold'] : []),
    });
    expect(v.map((s) => s.id)).toEqual(['white']);
    expect(v[0]!.value).toBeCloseTo(20 * UPPER_SHARE * DECK_CORE.boost);
  });

  it('넘기는 비율 함수를 주면 그 값을 쓰고, 핵심 기준을 바꿀 수 있다', () => {
    const gold = profile([valuation('gold', 20), valuation('white', 1), valuation('x', 5)]);
    const v = goalSkillValues(gold, (id) => id !== 'gold', {
      upper: (id) => (id === 'white' ? ['gold'] : []),
      upperShare: () => 0.25,
      core: { ratio: 0.9, top: 1 },
    });
    // white = 20 × 0.25 = 5 → 최고 5, 0.9 기준·1개라 id 순으로 white만 핵심
    expect(v.find((s) => s.id === 'white')).toMatchObject({ core: true });
    expect(v.find((s) => s.id === 'x')).toMatchObject({ core: false, value: 5 });
  });

  it('공략 우선순위가 있으면 그 목록이 핵심 대상이고 순위대로 가치가 줄어든다', () => {
    const p2 = profile([
      valuation('a', 10),
      valuation('b', 1),
      valuation('c', 2, { suitable: false }),
      valuation('d', 9),
    ]);
    const v = goalSkillValues(p2, () => true, { priority: ['c', 'b'] });
    const by = Object.fromEntries(v.map((s) => [s.id, s]));
    // 공략이 고른 c는 정적 판정이 부적합이어도 대상
    expect(by.c).toMatchObject({ core: true, value: 10 * DECK_CORE.boost });
    expect(by.b).toMatchObject({ core: true, value: 10 * DECK_CORE.boost * (1 - PRIORITY_TAIL) });
    // 목표 점수가 높아도 공략에 없으면 핵심이 아니다
    expect(by.a!.core).toBe(false);
    expect(by.d!.core).toBe(false);
  });

  it('공략 우선순위의 금색 스킬은 하위 흰 스킬로 바꾼다', () => {
    const index = buildSkillIndex(
      file([
        skillItem('w', { versions: ['g'] }),
        skillItem('g', { rarity: 2, versions: ['w'], factorEligible: false }),
        skillItem('x'),
      ]),
    );
    const eligible = (id: string) => index.byId(id)!.factorEligible;
    expect(priorityTargets(['g', 'x', 'w'], index, eligible)).toEqual(['w', 'x']);
    // 인덱스에 없는 id는 건너뛴다
    expect(priorityTargets(['nope', 'x'], index, eligible)).toEqual(['x']);
    // 금색을 아래로 펼칠 때 약점 스킬(×, 목표가 페널티로 본 것)은 넣지 않는다(D222)
    const weak = buildSkillIndex(
      file([
        skillItem('g', { rarity: 2, factorEligible: false, versions: ['w', 'n', 'p'] }),
        skillItem('w', { name: '코너 회복○', versions: ['g', 'n', 'p'] }),
        skillItem('n', { name: '코너 회복×', versions: ['g', 'w', 'p'] }),
        skillItem('p', { name: '게이트 난동', versions: ['g', 'w', 'n'] }),
      ]),
    );
    const all = (id: string) => id !== 'g';
    expect(priorityTargets(['g'], weak, all, (id) => id === 'p')).toEqual(['w']);
  });

  it('제외·금지된 금색은 하위 흰 스킬로 펼치지 않고 가치도 넘기지 않는다(D265)', () => {
    const index = buildSkillIndex(
      file([
        skillItem('w', { versions: ['g'] }),
        skillItem('g', { rarity: 2, versions: ['w'], factorEligible: false }),
        skillItem('x'),
      ]),
    );
    const eligible = (id: string) => index.byId(id)!.factorEligible;
    const skills = [valuation('g', 20), valuation('w', 1), valuation('x', 1)];
    const pick = (p: GoalProfile, o = {}) => guideDeckTargets(['g', 'x'], p, index, eligible, o);
    expect(pick(profile(skills))).toEqual(['w', 'x']);
    const excluded = new Set(['g']);
    expect(pick(profile(skills), { excluded })).toEqual(['x']);
    const judgement = { verdict: 'banned', reason: 'banned', matches: 0, unknownKeys: [] } as const;
    const banned = (id: string) =>
      profile(skills.map((v) => (v.skillId === id ? { ...v, suitable: false, judgement } : v)));
    expect(pick(banned('g'))).toEqual(['x']);
    // 금색은 허용돼도 펼친 흰 스킬이 금지면 뺀다. 덱에서 직접 필수로 넣었으면 둔다
    expect(pick(banned('w'))).toEqual(['x']);
    expect(pick(banned('w'), { direct: new Set(['w']) })).toEqual(['w', 'x']);

    const upper = (id: string) => index.upper(id);
    const value = goalSkillValues(profile(skills), eligible, { upper, excluded });
    expect(value.find((s) => s.id === 'w')!.value).toBe(DECK_CORE.boost);
  });

  it('수완가(스킬 Pt 할인)면 금색 구입 비용 비율만큼 더 넘긴다', () => {
    const index = buildSkillIndex(
      file([
        skillItem('w', { cost: 170, versions: ['g'] }),
        skillItem('g', { rarity: 2, cost: 180, versions: ['w'], factorEligible: false }),
      ]),
    );
    expect(upperShareFor(index, 0)('w', 'g')).toBe(UPPER_SHARE);
    // 힌트 Lv1: 할인 없음 floor(180×0.9)+floor(170×0.9)=315, 수완가 floor(180×0.8)+floor(170×0.8)=280
    expect(upperShareFor(index, 10)('w', 'g')).toBeCloseTo((UPPER_SHARE * 315) / 280);
    // 비용을 모르면 기본값
    const unknown = buildSkillIndex(
      file([
        skillItem('w', { versions: ['g'] }),
        skillItem('g', { rarity: 2, cost: null, versions: ['w'] }),
      ]),
    );
    expect(upperShareFor(unknown, 10)('w', 'g')).toBe(UPPER_SHARE);
  });
});

describe('designFactorDeck', () => {
  const index = buildSkillIndex(
    file([
      skillItem('a'),
      skillItem('b'),
      skillItem('c'),
      skillItem('d'),
      skillItem('e', { factorEligible: false }),
      skillItem('inn'),
    ]),
  );
  const supports = [
    support('11', ['a']),
    support('12', ['b'], { characterId: 'c11' }), // 11과 같은 캐릭터
    support('13', ['c']),
    support('14', ['b']),
  ];
  const performance = supports.map((s) => perf(s.id, 10));
  const owned = new Set(['11', '12']);
  const p = profile([
    valuation('a', 10),
    valuation('b', 9),
    valuation('c', 8),
    valuation('d', 7),
    valuation('e', 6),
    valuation('inn', 5),
  ]);
  const run = (over = {}) =>
    designFactorDeck(
      {
        supports,
        performance,
        index,
        basis: 'mine',
        ownership: {
          hasSupport: (id) => owned.has(id),
          supportLB: (id) => (owned.has(id) ? 2 : undefined),
        },
        trainee: { characterId: 'zz', innate: ['inn'] },
        ...over,
      },
      p,
    );

  it('카드별 얻는 목표 스킬과 확보 리포트', () => {
    const r = run();
    const cards = r.slots.filter((s) => s != null);
    expect(cards.map((s) => s.cardId).sort()).toEqual(['11', '14']);
    expect(cards.find((s) => s.cardId === '11')!.gains.map((g) => g.skillId)).toEqual(['a']);
    const status = Object.fromEntries(r.coverage.targets.map((t) => [t.skillId, t.status]));
    // b: 보유 12는 11과 같은 캐릭터라 미보유 14를 대여(b 9 > c 8), c는 대여 후보로 남음
    expect(status).toEqual({ a: 'deck', b: 'deck', c: 'rental', d: 'inherit', inn: 'body' });
    expect(r.coverage.covered).toBe(3);
    expect(r.coverage.ratio).toBeCloseTo(3 / 5);
    expect(r.coverage.byStatus.inherit).toBe(1);
  });

  it('필수 스킬마다 금지·불일치·고유·계승·흰 인자 아님·덱 상태를 따로 낸다(DECK-07)', () => {
    const judgement = (verdict: 'banned' | 'ng') =>
      ({
        verdict,
        reason: verdict === 'banned' ? 'banned' : 'mismatch',
        matches: 0,
        unknownKeys: [],
      }) as const;
    const p2 = profile([
      ...p.skills,
      valuation('ban', 9, { suitable: false, judgement: judgement('banned') }),
      valuation('ng', 9, { suitable: false, judgement: judgement('ng') }),
      valuation('uq', 9, { obtainable: false }),
      valuation('evo', 9), // 목표 주자의 진화 스킬은 얻을 수 있다고 판정된다(D124)
    ]);
    const idx2 = buildSkillIndex(
      file([
        ...['a', 'b', 'c', 'd', 'inn', 'ban', 'ng', 'uq'].map((id) => skillItem(id)),
        skillItem('e', { factorEligible: false }),
        skillItem('evo', { factorEligible: false, rarity: 6 }),
        skillItem('par', { factorEligible: false, inherited: true }),
      ]),
    );
    const r = designFactorDeck(
      {
        supports,
        performance,
        index: idx2,
        basis: 'mine',
        ownership: {
          hasSupport: (id) => owned.has(id),
          supportLB: (id) => (owned.has(id) ? 2 : undefined),
        },
        trainee: { characterId: 'zz', innate: ['inn'] },
        required: new Set(['a', 'd', 'inn', 'ban', 'ng', 'uq', 'evo', 'par', 'e', 'x']),
        excluded: new Set(['x']),
      },
      p2,
    );
    const state = Object.fromEntries(r.requiredStatus.map((s) => [s.skillId, s.state]));
    expect(state).toEqual({
      a: 'deck',
      d: 'inherit',
      inn: 'body',
      ban: 'banned',
      ng: 'mismatch',
      uq: 'unique',
      evo: 'unique',
      par: 'parent',
      e: 'upper',
    });
    // 계승 고유는 덱 카드로 챙길 대상이 아니라 미달로 세지 않는다
    expect(r.coverage.targets.map((t) => t.skillId)).not.toContain('par');
    expect(r.missingRequired).not.toContain('par');
    expect(r.requiredStatus.find((s) => s.skillId === 'a')!.cards.map((c) => c.cardId)).toEqual([
      '11',
    ]);
  });

  it('흰 인자 대상이 아닌 스킬은 대상·후보에서 빠진다', () => {
    const r = run();
    expect(r.coverage.targets.some((t) => t.skillId === 'e')).toBe(false);
    expect(r.skills.some((s) => s.id === 'e')).toBe(false);
  });

  it('targetSkills는 필수로 확보한다', () => {
    const r = run({ targetSkills: ['c'] });
    expect(r.slots.some((s) => s?.cardId === '13')).toBe(true);
    expect(r.missingRequired).toEqual([]);
    expect(r.coverage.targets.find((t) => t.skillId === 'c')).toMatchObject({
      must: true,
      status: 'deck',
    });
  });

  it('내 돌파 기준이면 보유 카드 성능이 돌파만큼 낮다', () => {
    const r = run();
    const c11 = r.candidates.find((c) => c.id === '11')!;
    expect(c11.step).toBe(2);
    expect(c11.perf!.training).toBeLessThan(c11.rentalPerf.training!);
    const max = run({ basis: 'max' }).candidates.find((c) => c.id === '11')!;
    expect(max.perf).toEqual(max.rentalPerf);
  });

  it('고정 가중치 모드도 같은 입력으로 돈다', () => {
    const r = run({ weighting: 'fixed' });
    expect(r.skills.every((s) => s.value <= LEGACY_WEIGHTS.cap)).toBe(true);
    expect(r.slots.some(Boolean)).toBe(true);
  });

  it('추가 후보: 덱에 없는 스킬을 주는 카드(덱 캐릭터 제외)', () => {
    const r = run();
    const extra = extraCandidates(r, r.candidates, r.skills, { traineeCharacterId: 'zz' });
    expect(extra.map((x) => x.cardId)).toEqual(['13']); // 12는 11과 같은 캐릭터
  });

  it('R·SR은 기본 제외, 옵션으로 포함', () => {
    const withR = [...supports, support('21', ['d'], { rarity: 1 })];
    const perfR = [...performance, { ...perf('21', 5), rarity: 1 }];
    expect(
      buildCandidates({
        supports: withR,
        performance: perfR,
        ownership: { hasSupport: () => true, supportLB: () => 4 },
        basis: 'mine',
      }).some((c) => c.id === '21'),
    ).toBe(false);
    expect(
      buildCandidates({
        supports: withR,
        performance: perfR,
        ownership: { hasSupport: () => true, supportLB: () => 4 },
        basis: 'mine',
        includeLowerRarity: true,
      }).some((c) => c.id === '21'),
    ).toBe(true);
  });
});

describe('본육성 덱·인자 비교', () => {
  it('서포트 스킬은 힌트·이벤트 둘 다면 힌트로 한 번', () => {
    expect(supportSkills({ hintSkills: ['a', 'b'], eventSkills: ['b', 'c'] })).toEqual([
      { id: 'a', route: 'hint' },
      { id: 'b', route: 'hint' },
      { id: 'c', route: 'event' },
    ]);
  });

  it('경고: 빈칸·캐릭터 중복·주자와 같은 캐릭터·1~5번 미보유', () => {
    const chars: Record<string, string> = { '1': 'x', '2': 'x', '3': 'r', '4': 'y' };
    const w = mainDeckWarnings(['1', '2', '3', null, '4', '9'], {
      owned: (id) => id !== '4',
      characterOf: (id) => chars[id] ?? null,
      runnerCharacterId: 'r',
    });
    expect(w).toEqual([
      { code: 'duplicate-character', slot: 1, other: 0 },
      { code: 'runner-character', slot: 2 },
      { code: 'empty', slot: 3 },
      { code: 'unowned', slot: 4 },
    ]);
  });

  it('본육성 편성 증감: 관련 스킬만, 순서대로, 최대 개수', () => {
    const cur = acquisition([support('1', ['a', 'b', 'x'])]);
    const next = acquisition([support('2', ['b', 'c', 'd', 'e'])]);
    const order: Record<string, number> = { c: 2, d: 1, e: 3, a: 1 };
    const r = routeDelta(
      cur,
      next,
      (id) => id !== 'x',
      (id) => order[id] ?? 9,
      2,
    );
    expect(r).toEqual({ gained: ['d', 'c'], lost: ['a'], gainedTotal: 3, lostTotal: 1 });
  });

  it('인자 이득: 본체 고정 / 본육성 중복(계열) / 우선 / 경로 없음', () => {
    const index = buildSkillIndex(
      file([
        skillItem('a'),
        skillItem('b', { versions: ['b2'] }),
        skillItem('b2', { versions: ['b'] }),
        skillItem('c'),
        skillItem('d'),
      ]),
    );
    const factor = acquisition([support('1', ['a', 'b', 'c'])]);
    const main = acquisition([support('2', ['b2'])], {
      id: '100101',
      skills: { unique: [], innate: ['a'], awakening: [], event: [], evolution: [] },
    });
    expect(factorBenefit('a', factor, main, index)).toBe('fixed');
    expect(factorBenefit('b', factor, main, index)).toBe('main-dup');
    expect(factorBenefit('c', factor, main, index)).toBe('priority');
    expect(factorBenefit('d', factor, main, index)).toBe('no-route');
  });
});
