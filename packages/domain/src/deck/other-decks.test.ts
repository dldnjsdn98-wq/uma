import { describe, expect, it } from 'vitest';
import {
  bestDeck,
  CORE_LOSS,
  otherDecks,
  type DeckCandidate,
  type DeckSearch,
  type DeckSkill,
} from './index.ts';

const PERF = { hint: 0, pt: 0, training: 0 };
const cand = (id: string, skills: string[], over: Partial<DeckCandidate> = {}): DeckCandidate => ({
  id,
  characterId: `c${id}`,
  type: 'speed',
  rarity: 3,
  owned: true,
  step: 4,
  skills: skills.map((s) => ({ id: s, route: 'hint' })),
  perf: PERF,
  rentalPerf: PERF,
  ...over,
});
const find = (search: DeckSearch, max?: number) => {
  const first = bestDeck(search.candidates, search.skills, search.options);
  return { first, others: otherDecks(search, first, max) };
};

describe('otherDecks', () => {
  it('무작위 덱에서: 핵심 묶음이 모두 다르고, 필수 수가 같고, 핵심은 정한 수까지만 적다', () => {
    let seed = 11;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const names = Array.from({ length: 24 }, (_, i) => `s${i}`);
    let shown = 0;
    for (let n = 0; n < 40; n++) {
      const candidates = Array.from({ length: 30 }, (_, i) =>
        cand(
          String(i),
          names.filter(() => rand() < 0.12),
          { owned: rand() < 0.7 },
        ),
      );
      const skills = names.map((id): DeckSkill => ({
        id,
        value: 1 + rand() * 9,
        must: rand() < 0.1,
        core: true,
      }));
      const fixed = [{ cardId: '0', slot: 0 }];
      const { first, others } = find({
        candidates,
        skills,
        options: candidates[0]!.owned ? { fixed } : {},
      });
      const got = [
        [...first.covered],
        ...others.map((o) => [...new Set(o.slots.flatMap((s) => s?.skills ?? []))]),
      ];
      const inside = (a: string[], b: string[]) => a.every((x) => b.includes(x));
      for (const [i, a] of got.entries())
        for (const [j, b] of got.entries()) if (i !== j) expect(inside(a, b), `#${n}`).toBe(false);
      for (const [i, o] of others.entries()) {
        const core = got[i + 1]!;
        expect(core.length).toBeGreaterThanOrEqual(first.covered.size - CORE_LOSS);
        expect(first.required.filter((id) => core.includes(id))).toHaveLength(
          first.requiredCovered,
        );
        if (candidates[0]!.owned) expect(o.slots[0]!.cardId).toBe('0');
      }
      expect(others.length).toBeLessThanOrEqual(3);
      shown += others.length;
    }
    expect(shown).toBeGreaterThan(40);
  });

  it('핵심이 조금 적어도 성능이 더 좋은 덱이 있으면 맨 앞에 넣는다', () => {
    const at = (n: number) => {
      const perf = { hint: n, pt: n, training: n };
      return { perf, rentalPerf: perf };
    };
    const candidates = [
      cand('1', ['a', 'b', 'c']),
      cand('2', ['a', 'b'], at(100)),
      cand('3', ['m', 'a'], at(100)),
    ];
    const skills = ['a', 'b', 'c'].map((id): DeckSkill => ({
      id,
      value: 1,
      must: false,
      core: true,
    }));
    const { first, others } = find({ candidates, skills, options: { slots: 1 } });
    expect(first.slots[0]!.cardId).toBe('1');
    expect(others.map((o) => o.slots[0]!.cardId)).toEqual(['2']);
    // 필수나 공략 스킬을 버리면서까지 성능을 올리지는 않는다
    const listed = skills.map((s) => (s.id === 'c' ? { ...s, guide: true } : s));
    expect(find({ candidates, skills: listed, options: { slots: 1 } }).others).toEqual([]);
  });

  it('스킬이 같은 덱이나 핵심이 많이 줄어드는 덱뿐이면 억지로 채우지 않는다', () => {
    const core = (id: string): DeckSkill => ({ id, value: 1, must: false, core: true });
    const same = [cand('1', ['a', 'b']), cand('2', ['a', 'b'])];
    expect(
      find({ candidates: same, skills: ['a', 'b'].map(core), options: { slots: 1 } }).others,
    ).toEqual([]);
    const skills = ['a', 'b', 'c', 'd', 'e'].map(core);
    const poor = [cand('1', ['a', 'b', 'c', 'd']), cand('2', ['e'])];
    expect(find({ candidates: poor, skills, options: { slots: 1 } }).others).toEqual([]);
    const near = [cand('1', ['a', 'b', 'c']), cand('2', ['e'])];
    expect(
      find({ candidates: near, skills, options: { slots: 1 } }).others[0]!.slots,
    ).toContainEqual({
      cardId: '2',
      skills: ['e'],
    });
  });
});
