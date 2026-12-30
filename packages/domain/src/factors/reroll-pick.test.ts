import { describe, expect, it } from 'vitest';
import type { FactorEntry, FactorRerollRound } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import { buildFactorCatalog, compareReroll, pickReroll, type RerollPickInput } from './index.ts';

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
/** 잔디 중거리 선행. 스피드가 가장 중요하고 근성은 덜 중요하다 */
const profile = {
  skills: [],
  index: {},
  balance: [],
  statProfile: {
    weights: { speed: 0.4, stamina: 0.2, power: 0.2, guts: 0.1, wit: 0.1 },
    order: ['speed', 'stamina', 'power', 'guts', 'wit'],
  },
  race: { ground: 1, status: 'confirmed' },
  course: { distanceType: 'middle', trackName: '' },
  goal: { pace: '2' },
} as unknown as GoalProfile;

type Row = [string, 1 | 2 | 3 | null, Partial<FactorEntry>?];
/** 화면에서 읽은 직후처럼 모두 확인 전이다 */
const round = (n: number, factors: Row[], complete = true): FactorRerollRound => ({
  round: n,
  complete,
  source: 'capture',
  updatedAt: '',
  factors: factors.map(([name, stars, more], i) => ({
    id: `${n}-${i}`,
    name,
    stars,
    reviewed: false,
    sources: [],
    ...more,
  })),
});
const pick = (rounds: FactorRerollRound[], over: Partial<RerollPickInput> = {}) =>
  pickReroll(rounds, { required: [], catalog, profile, ...over });
const speed3 = [{ name: '스피드', stars: 3 as const }];

describe('pickReroll: 고르는 순서', () => {
  it('조건이 없어도 목표가 있으면 점수로 고른다. 모두 확인 전이어도 추천한다', () => {
    expect(
      pick([
        round(0, [['근성', 1]]),
        round(3, [
          ['스피드', 3],
          ['중거리', 3],
        ]),
        round(1, [['잔디', 1]]),
      ]),
    ).toEqual({
      kind: 'pick',
      round: 3,
      reasons: [
        { kind: 'stats', factor: '스피드', stars: 3 },
        { kind: 'aptitude', factor: '중거리', stars: 3 },
      ],
      versus: 1,
      alternative: null,
      passed: null,
      skipped: [],
    });
  });

  it('조건 인자를 더 채운 회차가 점수보다 먼저다. 점수가 더 높은 회차는 대안으로 하나만 알린다', () => {
    const rounds = [
      round(0, [
        ['스피드', 2],
        ['중거리', 3],
        ['잔디', 3],
      ]),
      round(1, [['스피드', 3]]),
      round(2, [['중거리', 3]]),
    ];
    const r = pick(rounds, { required: speed3 });
    expect(r).toMatchObject({
      kind: 'pick',
      round: 1,
      reasons: [{ kind: 'met', met: 1, total: 1 }],
      versus: null,
      alternative: { round: 0, reasons: [{ kind: 'aptitude' }] },
    });
    expect(compareReroll(rounds, speed3, catalog)[0]).toMatchObject({ round: 1, rank: 1 });
  });

  it('채운 수가 같으면 부족한 별이 적은 회차, 그것도 같으면 점수', () => {
    const lacking = pick([round(0, [['스피드', 1]]), round(1, [['스피드', 2]])], {
      required: speed3,
      profile: null,
    });
    expect(lacking).toMatchObject({ round: 1, reasons: [{ kind: 'lacking', stars: 1 }] });
    const score = pick(
      [
        round(0, [['스피드', 3]]),
        round(1, [
          ['스피드', 3],
          ['중거리', 2],
        ]),
        round(2, [['중거리', 3]]),
      ],
      { required: speed3 },
    );
    expect(score).toMatchObject({
      round: 1,
      versus: 0,
      reasons: [{ kind: 'aptitude', factor: '중거리', stars: 2 }],
    });
  });

  it('점수로 진 회차도 한 분야에서 뚜렷하게 앞서면 대안이다', () => {
    const r = pick([
      round(0, [['스피드', 3]]),
      round(1, [
        ['중거리', 3],
        ['근성', 1],
      ]),
    ]);
    expect(r).toMatchObject({
      round: 1,
      alternative: { round: 0, reasons: [{ kind: 'stats', factor: '스피드', stars: 3 }] },
    });
  });
});

describe('pickReroll: 하나로 정하지 않는 때', () => {
  it('점수 차이가 작으면 비슷하다고 한다', () => {
    const r = pick([
      round(0, [
        ['스피드', 3],
        ['근성', 1],
      ]),
      round(1, [['스피드', 3]]),
      round(2, [['근성', 1]]),
    ]);
    expect(r).toEqual({ kind: 'close', rounds: [0, 1], by: 'score', skipped: [] });
  });

  it('조건을 똑같이 채웠고 목표가 없으면 더 견줄 것이 없다고 한다', () => {
    const r = pick([round(0, [['스피드', 3]]), round(1, [['스피드', 3]])], {
      required: speed3,
      profile: null,
    });
    expect(r).toMatchObject({ kind: 'close', rounds: [0, 1], by: 'required' });
  });

  it('모르는 별이 결과를 바꿀 수 있으면 그 인자를 알리고 확정하지 않는다', () => {
    const score = pick([
      round(0, [['스피드', 2]]),
      round(1, [
        ['중거리', null],
        ['없는 이름', null],
      ]),
    ]);
    expect(score).toEqual({
      kind: 'unsure',
      rounds: [0],
      checks: [{ round: 1, name: '중거리' }],
      skipped: [],
    });
    const required = pick([round(0, [['스피드', 2]]), round(1, [['스피드', null]])], {
      required: speed3,
      profile: null,
    });
    expect(required).toMatchObject({ kind: 'unsure', checks: [{ round: 1, name: '스피드' }] });
  });

  it('모르는 별이 있어도 결과가 그대로면 추천한다. 엇갈린 별은 읽은 값 가운데서만 본다', () => {
    const strong: Row[] = [
      ['스피드', 3],
      ['중거리', 3],
    ];
    expect(pick([round(0, strong), round(1, [['잔디', null]])])).toMatchObject({
      kind: 'pick',
      round: 0,
    });
    const rounds = (variants: (1 | 2 | 3 | null)[]) => [
      round(0, [['중거리', 2]]),
      round(1, [['중거리', null, { conflict: true, variants }]]),
    ];
    expect(pick(rounds([1, 2]))).toMatchObject({ kind: 'unsure' });
    expect(pick([round(0, [['중거리', 3]]), rounds([1, 2])[1]!])).toMatchObject({
      kind: 'pick',
      round: 0,
    });
    expect(pick([round(0, [['중거리', 3]]), rounds([1, null])[1]!])).toMatchObject({
      kind: 'unsure',
    });
  });

  it('덜 읽은 회차는 가장 좋아도 빼고, 뺐다고 알린다', () => {
    const best = round(2, [
      ['스피드', 3],
      ['중거리', 3],
      ['잔디', 3],
    ]);
    const two = [round(0, [['스피드', 3]]), round(1, [['근성', 1]])];
    expect(pick([...two, { ...best, complete: false }])).toMatchObject({
      kind: 'pick',
      round: 0,
      skipped: [2],
    });
  });

  it('회차가 하나거나, 끝까지 읽은 회차가 모자라거나, 기준이 없으면 까닭만 알린다', () => {
    const [a, b] = [round(0, [['스피드', 3]]), round(1, [['스피드', 1]], false)];
    expect(pick([a])).toMatchObject({ kind: 'none', why: 'one-round' });
    expect(pick([a, b])).toMatchObject({ kind: 'none', why: 'incomplete', skipped: [1] });
    expect(pick([a, { ...b, complete: true }], { profile: null })).toMatchObject({
      kind: 'none',
      why: 'no-basis',
    });
  });

  it('넘겨받은 회차를 바꾸지 않고, 회차 순서와 상관없이 같은 답을 낸다', () => {
    const rounds = [
      round(0, [['중거리', null]]),
      round(1, [['스피드', 2]]),
      round(2, [['잔디', 1]]),
    ];
    const before = structuredClone(rounds);
    const r = pick(rounds);
    expect(rounds).toEqual(before);
    expect(pick([...rounds].reverse())).toEqual(r);
  });
});
