/** 추천 덱의 완전 탐색: 모든 조합을 직접 세어 견준다 */
import { describe, expect, it } from 'vitest';
import {
  bestDeck,
  rowSkills,
  type DeckCandidate,
  type DeckSearchOptions,
  type DeckSkill,
} from './index.ts';

const FULL = { hint: 100, pt: 100, training: 100 };
function cand(
  id: string,
  options: string[][],
  over: Partial<Omit<DeckCandidate, 'options'>> = {},
): DeckCandidate {
  return {
    id,
    characterId: `c${id}`,
    type: 'speed',
    rarity: 3,
    owned: true,
    step: 4,
    skills: [...new Set(options.flat())].map((s) => ({ id: s, route: 'event' })),
    options,
    perf: FULL,
    rentalPerf: FULL,
    ...over,
  };
}
const core = (id: string, value = 1, must = false): DeckSkill => ({ id, value, must, core: true });
const ids = (r: ReturnType<typeof bestDeck>) => r.slots.map((s) => s?.cardId ?? '');

/** 필수 수, 공략 수, 핵심 수, 핵심 가치 합, 두 장 이상이 주는 핵심 수 */
function scoreOf(
  decks: readonly (readonly string[])[],
  skills: readonly DeckSkill[],
  body: string[],
) {
  const count = new Map<string, number>();
  for (const id of decks.flat()) count.set(id, (count.get(id) ?? 0) + 1);
  const got = skills.filter((s) => count.has(s.id) && !body.includes(s.id));
  return [
    got.filter((s) => s.must).length,
    got.filter((s) => s.guide).length,
    got.length,
    got.reduce((n, s) => n + s.value, 0),
    got.filter((s) => count.get(s.id)! > 1).length,
  ];
}
const compare = (a: number[], b: number[]) => {
  const at = a.findIndex((x, i) => x !== b[i]);
  return at < 0 ? 0 : a[at]! - b[at]!;
};

/** 모든 카드 조합과 선택지를 하나씩 세어 본 최고 점수 */
function bruteForce(
  cards: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  o: DeckSearchOptions,
) {
  const fixed = new Set(o.fixed?.map((f) => f.cardId));
  let best = [-1, 0, 0, 0, 0];
  const visit = (at: number, picked: { card: DeckCandidate; skills: readonly string[] }[]) => {
    if (at === cards.length) {
      if ([...fixed].some((id) => !picked.some((p) => p.card.id === id))) return;
      const score = scoreOf(
        picked.map((p) => p.skills),
        skills,
        [...(o.covered ?? [])],
      );
      if (compare(score, best) > 0) best = score;
      return;
    }
    visit(at + 1, picked);
    const card = cards[at]!;
    if (picked.length === o.slots) return;
    if (o.excludedCharacters?.includes(card.characterId!)) return;
    if (picked.some((p) => p.card.characterId === card.characterId)) return;
    if (!card.owned && picked.some((p) => !p.card.owned)) return;
    for (const x of card.options!) visit(at + 1, [...picked, { card, skills: x }]);
  };
  visit(0, []);
  return best;
}

describe('bestDeck', () => {
  it.each([
    ['3장', 3, 400],
    ['6장', 6, 60],
  ])('작은 무작위 덱에서 모든 %s 조합을 센 것과 같다', (_, slots, rounds) => {
    let seed = 5;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const names = Array.from({ length: 14 }, (_, i) => `s${i}`);
    const some = (p: number) => names.filter(() => rand() < p);
    for (let n = 0; n < rounds; n++) {
      const cards = Array.from({ length: 9 }, (_, i) =>
        cand(String(i), [some(0.2), ...(rand() < 0.3 ? [some(0.2)] : [])], {
          characterId: `c${Math.floor(rand() * 8)}`,
          owned: rand() < 0.7,
          step: 0,
          perf: { hint: rand() * 100, pt: 0, training: 0 },
        }),
      );
      const skills = names.map((id) => ({
        ...core(id, 1 + Math.floor(rand() * 9), rand() < 0.2),
        guide: rand() < 0.3,
      }));
      // 고정 카드는 서로 부딪치지 않게 보유 카드 하나만
      const lock = cards.find((c) => c.owned && c.characterId !== 'c7');
      const o: DeckSearchOptions = {
        slots,
        covered: some(0.1),
        excludedCharacters: ['c7'],
        fixed: rand() < 0.4 && lock ? [{ cardId: lock.id, slot: 0 }] : [],
      };
      const r = bestDeck(cards, skills, o);
      const got = r.slots.flatMap((row) => (row ? [rowSkills(row)] : []));
      expect(scoreOf(got, skills, [...o.covered!]), `#${n}`).toEqual(bruteForce(cards, skills, o));
      expect(r.proven).toBe(true);
      // 세는 스킬은 고른 선택지로 얻는 것뿐이다
      expect([...r.covered].sort()).toEqual([...new Set([...got.flat(), ...o.covered!])].sort());
      const deck = r.slots.flatMap((row) => (row ? [cards.find((c) => c.id === row.cardId)!] : []));
      expect(new Set(deck.map((c) => c.characterId)).size).toBe(deck.length);
      expect(deck.filter((c) => !c.owned).length).toBeLessThanOrEqual(1);
    }
  });

  it('선택지가 겹치는 카드는 한쪽만 세고, 함께 다 얻는 다른 카드를 고른다', () => {
    const cards = [cand('1', [['a'], ['b']]), cand('2', [['a', 'b']])];
    const r = bestDeck(cards, [core('a'), core('b')], { slots: 1 });
    expect(ids(r)).toEqual(['2']);
    const alone = bestDeck([cards[0]!], [core('a', 1), core('b', 9)], { slots: 1 });
    expect([...alone.covered]).toEqual(['b']);
    expect(rowSkills(alone.slots[0]!)).toEqual(['b']);
  });

  it('필수 → 공략 → 핵심 수 → 가치 → 두 장 이상 → 성능 순으로 견준다', () => {
    const one = (cards: DeckCandidate[], skills: DeckSkill[], slots = 1) =>
      ids(bestDeck(cards, skills, { slots })).filter(Boolean);
    const all = [core('m', 1, true), core('a', 5), core('b', 5), core('c', 9)];
    expect(one([cand('1', [['a', 'b', 'c']]), cand('2', [['m']])], all)).toEqual(['2']);
    expect(one([cand('1', [['c']]), cand('2', [['a', 'b']])], all)).toEqual(['2']);
    expect(one([cand('1', [['a']]), cand('2', [['c']])], all)).toEqual(['2']);
    const listed = { ...core('g', 1), guide: true };
    expect(one([cand('1', [['a', 'b']]), cand('2', [['g']])], [...all, listed])).toEqual(['2']);
    const weak = { perf: { hint: 0, pt: 0, training: 0 } };
    expect(
      one([cand('1', [['a']]), cand('2', [[]]), cand('3', [['a']], weak)], all, 2).sort(),
    ).toEqual(['1', '3']);
    expect(one([cand('1', [['a']], weak), cand('2', [['a']])], all)).toEqual(['2']);
  });

  it('핵심을 다 챙기고 남는 칸은 성능이 좋은 카드로 채운다', () => {
    const at = (n: number) => ({ hint: n, pt: n, training: n });
    const plain = { id: 'x', value: 0.1, must: false };
    const cards = [
      cand('1', [['a']]),
      cand('2', [['x']], { perf: at(10) }),
      cand('3', [['x']], { perf: at(90) }),
      cand('4', [['x']], { owned: false, perf: null, rentalPerf: at(50) }),
    ];
    const r = bestDeck(cards, [core('a'), plain], { slots: 2 });
    expect(ids(r).sort()).toEqual(['1', '3']);
  });

  it('고정한 카드의 선택지도 나머지 카드에 맞춰 고른다', () => {
    const cards = [cand('1', [['a'], ['b']]), cand('2', [['a']])];
    const o = { slots: 2, fixed: [{ cardId: '1', slot: 0 }] };
    const r = bestDeck(cards, [core('a', 9), core('b')], o);
    expect([...r.covered].sort()).toEqual(['a', 'b']);
    expect(r.slots[0]).toMatchObject({ cardId: '1', reason: 'fixed' });
  });

  it('카드에서 얻을 방법이 줄어도 챙기는 스킬이 같으면 점수가 같다(D341)', () => {
    const skills = [core('a', 5), core('b', 3), core('c', 3)];
    const total = (options: string[][]) => {
      const card = { ...cand('1', [['a'], ['b', 'c']]), options };
      return bestDeck([card, cand('2', [['b']]), cand('3', [['c']])], skills, {
        slots: 3,
        fixed: [
          { cardId: '1', slot: 0 },
          { cardId: '2', slot: 1 },
          { cardId: '3', rental: true },
        ],
      });
    };
    const only = total([['a']]);
    const all = total([['a'], ['b', 'c']]);
    expect(all.covered.size).toBe(3);
    expect([...only.covered]).toEqual([...all.covered]);
    expect(only.total).toBeCloseTo(all.total);
  });

  it('대여 칸에 놓인 보유 카드는 대여로 센다(D341)', () => {
    const perf = { hint: 5, pt: 5, training: 5 };
    const cards = [cand('1', [['a']], { perf, rentalPerf: perf })];
    const r = bestDeck(
      [...cards, cand('2', [['b']], { perf, rentalPerf: perf })],
      [core('a'), core('b')],
      { slots: 2 },
    );
    expect(r.slots.map((s) => s?.rental)).toEqual([false, true]);
  });

  it('넣을 수 없는 고정 카드가 있어도 고정이 없을 때와 같은 덱을 찾는다(D18)', () => {
    const cards = [cand('1', [['a', 'd']]), cand('2', [['a', 'b']]), cand('3', [['c', 'd']])];
    const skills = ['a', 'b', 'c', 'd'].map((id) => core(id));
    const plain = bestDeck(cards, skills, { slots: 2 });
    expect(ids(plain)).toEqual(['2', '3']);
    expect(bestDeck(cards, skills, { slots: 2, fixed: [{ cardId: '없음' }] })).toEqual(plain);
  });

  it('살펴볼 양을 넘으면 그때까지의 최고를 주고 확인하지 못했다고 알린다', () => {
    const cards = Array.from({ length: 12 }, (_, i) =>
      cand(String(i), [[`s${i}`, `s${(i * 5) % 12}`, `s${(i * 7) % 12}`]]),
    );
    const skills = Array.from({ length: 12 }, (_, i) => core(`s${i}`));
    const r = bestDeck(cards, skills, { slots: 4, budget: 2 });
    expect(r.proven).toBe(false);
    expect(ids(r).every(Boolean)).toBe(true);
    expect(bestDeck(cards, skills, { slots: 4 }).proven).toBe(true);
  });

  it('핵심을 모두 챙기고 겹치는 스킬이 있어도, 정한 수까지 덜 챙기고 성능이 좋은 덱을 찾는다(D449)', () => {
    const NONE = { hint: 0, pt: 0, training: 0 };
    const weak = { perf: NONE, rentalPerf: NONE };
    const cards = [
      cand('1', [['a', 'b']], weak),
      cand('2', [['a', 'c']], weak),
      cand('3', [['a']]),
    ];
    const skills = ['a', 'b', 'c'].map((id) => core(id));
    expect(ids(bestDeck(cards, skills, { slots: 2 })).sort()).toEqual(['1', '2']);
    const r = bestDeck(cards, skills, { slots: 2, coreLoss: 1 });
    expect(ids(r)).toContain('3');
    expect(r.covered.size).toBe(2);
  });
});
