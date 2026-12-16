import { describe, expect, it } from 'vitest';
import type { RedFactor } from '../grades/index.ts';
import {
  buildLineage,
  foundationFactorAssignments,
  sourceFactors,
  type IndividualSource,
  type TopEntry,
} from './foundations.ts';
import { makeWorld } from './fixture.test-util.ts';

const race = { surface: 'turf' as const, distance: 2400, pace: '2' as const };
const r3 = (type: RedFactor['type']): RedFactor => ({ type, stars: 3 });
const starsOf = (fs: readonly RedFactor[], type: RedFactor['type']) =>
  fs.reduce((n, f) => n + (f.type === type ? f.stars : 0), 0);

describe('계승원 적인자(sourceFactors)', () => {
  const individual: IndividualSource = {
    id: 'x',
    name: '개체',
    cardId: '100101',
    factors: [r3('middle'), { type: 'dirt', stars: 2 }],
    own: r3('middle'),
    skills: {},
  };
  it('빈칸·계획 인자', () => {
    expect(sourceFactors(undefined, true)).toEqual([]);
    expect(sourceFactors({ factor: null }, true)).toEqual([]);
    expect(sourceFactors({ factor: r3('mile') }, false)).toEqual([r3('mile')]);
  });
  it('실제 개체: 바로 아래 육성에는 전부, 그 아래에는 본인 몫만', () => {
    expect(sourceFactors({ factor: null, individual }, true)).toEqual(individual.factors);
    expect(sourceFactors({ factor: null, individual }, false)).toEqual([r3('middle')]);
    expect(
      sourceFactors({ factor: null, individual: { ...individual, own: null } }, false),
    ).toEqual([]);
  });
});

describe('현조 적인자 배치(foundationFactorAssignments)', () => {
  const indices = [15, 16, 17, 18];
  const all = (...args: Parameters<typeof foundationFactorAssignments>) => [
    ...foundationFactorAssignments(...args),
  ];
  it('요구가 없으면 남길 적인자 → 잔디 순으로 모든 조합', () => {
    const out = all({}, [{}, {}], [], indices, {}, 'middle');
    expect(out).toHaveLength(16);
    expect(out[0]).toEqual([r3('middle'), r3('middle'), r3('middle'), r3('middle')]);
    expect(out.at(-1)).toEqual([r3('turf'), r3('turf'), r3('turf'), r3('turf')]);
  });
  it('증조 요구는 그 증조의 두 칸에서만 채운다', () => {
    const out = all({}, [{ dirt: 4 }, {}], [], indices, {}, 'middle');
    expect(out.length).toBeGreaterThan(0);
    // 우선순위: 증조 요구 종류가 먼저
    expect(out[0]![0]).toEqual(r3('dirt'));
    for (const a of out) expect(starsOf(a.slice(0, 2), 'dirt')).toBeGreaterThanOrEqual(4);
    expect(out.some((a) => starsOf(a.slice(2), 'dirt') === 0)).toBe(true);
  });
  it('조부모 요구는 네 칸 + 이미 정해진 증조 인자로 채운다', () => {
    const fixed = [r3('mile'), r3('mile')];
    const out = all({ mile: 9 }, [{}, {}], fixed, indices, {}, 'middle');
    expect(out.length).toBeGreaterThan(0);
    for (const a of out) expect(starsOf([...fixed, ...a], 'mile')).toBeGreaterThanOrEqual(9);
    expect(all({ mile: 9 }, [{}, {}], [], indices, {}, 'middle').length).toBeLessThan(out.length);
  });
  it('잠긴 칸은 그 값, 허용 종류 제한', () => {
    const locks = { 16: { factor: { type: 'long' as const, stars: 2 } } };
    const out = all({}, [{}, {}], [], indices, locks, 'middle', {
      allowedTypes: (i) => (i === 18 ? ['turf'] : null),
    });
    expect(out.length).toBe(4);
    for (const a of out) {
      expect(a[1]).toEqual({ type: 'long', stars: 2 });
      expect(a[3]).toEqual(r3('turf'));
    }
  });
  it('보정 불가(null)·별 부족·중단이면 아무것도 내지 않는다', () => {
    expect(all({ dirt: null }, [{}, {}], [], indices, {}, 'middle')).toEqual([]);
    expect(all({}, [{ dirt: 7 }, {}], [], indices, {}, 'middle')).toEqual([]);
    expect(all({}, [{}, {}], [], indices, {}, 'middle', { shouldStop: () => true })).toEqual([]);
  });
  it('내는 배치는 서로 독립된 복사본', () => {
    const [a, b] = all({}, [{}, {}], [], indices, {}, 'middle');
    a![0]!.stars = 1;
    expect(b![0]!.stars).toBe(3);
  });
});

describe('윗세대 구성(buildLineage)', () => {
  const { cards, affinity } = makeWorld(20);
  const owned = new Set(cards.map((c) => c.id));
  const top = (ids: number[]): TopEntry[] =>
    ids.map((i) => ({ card: cards[i]!, key: cards[i]!.id }));
  const base = {
    top: top([0, 1, 2, 3, 4, 5, 6]),
    cards,
    isOwned: (id: string) => owned.has(id),
    race,
    output: 'middle' as const,
    affinity,
    control: { pairLimit: 40 },
  };
  it('같은 입력이면 같은 가계도', () => {
    expect(buildLineage(base)).toEqual(buildLineage(base));
  });
  it('기반마 칸은 seed로 표시하고 검사 단계를 남긴다', () => {
    const r = buildLineage(base);
    if (!('plan' in r)) throw new Error('성립해야 한다');
    const seeds = r.plan.nodes.filter((n) => n.seed);
    expect(seeds.length).toBeGreaterThan(0);
    expect(seeds.every((n) => n.depth >= 3)).toBe(true);
    expect(new Set(r.plan.checks.map((c) => c.phase))).toContain('final');
    // 증조·현조는 육성 대상과 같은 캐릭터가 아니다
    for (const n of r.plan.nodes) {
      if (n.index < 7) continue;
      const child = r.plan.nodes.find((x) => x.index === Math.floor((n.index - 1) / 2))!;
      expect(n.characterId).not.toBe(child.characterId);
    }
  });
  it('남길 적인자가 대회 종류가 아니면 코드로', () => {
    const r = buildLineage({ ...base, output: 'dirt' });
    expect('error' in r && r.error.code).toBe('output-off-race');
  });
  it('내 인자 부모가 없으면 코드로', () => {
    const r = buildLineage({ ...base, isOwned: () => false });
    expect('error' in r && r.error.code).toBe('own-parent-missing');
  });
  it('중단 요청은 interrupted', () => {
    const r = buildLineage({ ...base, control: { shouldStop: () => true } });
    expect(r).toMatchObject({ error: { code: 'interrupted' }, interrupted: true });
  });
  it('잠긴 적인자는 그 칸에 그대로', () => {
    const r = buildLineage({ ...base, locks: { 3: { factor: { type: 'turf', stars: 2 } } } });
    if (!('plan' in r)) throw new Error('성립해야 한다');
    expect(r.plan.nodes.find((n) => n.index === 3)!.factor).toEqual({ type: 'turf', stars: 2 });
  });
});
