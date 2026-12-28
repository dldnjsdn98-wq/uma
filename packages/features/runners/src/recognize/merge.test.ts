import { describe, expect, it } from 'vitest';
import { newRunner, toInput } from '../model.ts';
import type { Runner } from '../store.ts';
import { confirmedDiffs, applyReads, mergeCards, mergeReads } from './merge.ts';
import type { PhotoRead } from './photo.ts';

const photo = (patch: Partial<PhotoRead> = {}): PhotoRead => ({
  tab: 'skill',
  stats: { speed: 1408, stamina: 861, power: null, guts: null, wit: null },
  aptitudes: { turf: 7 },
  skills: { exact: ['1', '2'], guess: [], unknown: [] },
  cardIds: [],
  ...patch,
});
const empty = newRunner('a', '가', null);

describe('여러 장 합치기', () => {
  it('스킬은 모으고, 한 장에만 있는 값은 쓰고, 서로 다른 값은 비운다', () => {
    const merged = mergeReads([
      photo({
        skills: { exact: ['1', '2'], guess: [{ skillId: '3', raw: 'ㄱ' }], unknown: ['가'] },
      }),
      photo({
        stats: { speed: 1408, stamina: 881, power: 1214, guts: null, wit: null },
        aptitudes: { turf: 6, mile: 5 },
        skills: { exact: ['2', '3'], guess: [{ skillId: '4', raw: 'ㄴ' }], unknown: ['가', '나'] },
      }),
    ]);
    expect(merged.stats).toEqual({
      speed: 1408,
      stamina: null,
      power: 1214,
      guts: null,
      wit: null,
    });
    expect(merged.aptitudes).toEqual({ mile: 5 });
    expect(merged.skills).toEqual({
      exact: ['1', '2', '3'],
      guess: [{ skillId: '4', raw: 'ㄴ' }],
      unknown: ['가', '나'],
    });
  });
});

describe('사진마다 찾은 육성 우마무스메', () => {
  const of = (...found: string[][]) => mergeCards(found.map((cardIds) => photo({ cardIds })));

  it('머리가 안 보인 사진은 세지 않고, 여러 장이면 겹치는 후보로 좁힌다', () => {
    expect(of([], [])).toEqual({ cardIds: [], mixed: false });
    expect(of([], ['1'], [])).toEqual({ cardIds: ['1'], mixed: false });
    expect(of(['1', '2'], ['2'])).toEqual({ cardIds: ['2'], mixed: false });
  });

  it('겹치는 후보가 없으면 다른 우마무스메의 사진이 섞인 것이다', () => {
    expect(of(['1', '2'], [], ['3'])).toEqual({ cardIds: [], mixed: true });
  });
});

describe('여러 장의 스탯으로 같은 주자인지 보기(D215)', () => {
  const stats = (speed: number | null, stamina: number | null, power: number | null) => ({
    speed,
    stamina,
    power,
    guts: null,
    wit: null,
  });
  const mixed = (a: Partial<PhotoRead>, b: Partial<PhotoRead>) =>
    mergeCards([photo(a), photo(b)]).mixed;

  it('같은 카드여도 함께 읽은 스탯이 둘 이상 다르면 다른 주자다', () => {
    const [a, b] = [stats(1408, 861, 1214), stats(1500, 900, 1214)];
    expect(
      mergeCards([photo({ cardIds: ['1'], stats: a }), photo({ cardIds: ['1'], stats: b })]),
    ).toEqual({ cardIds: [], mixed: true });
  });

  it('이름을 못 읽은 사진도 스탯으로 가른다', () => {
    const [a, b] = [stats(1408, 861, 1214), stats(1500, 900, 1300)];
    expect(mixed({ cardIds: ['1'], stats: a }, { cardIds: [], stats: b })).toBe(true);
  });

  it('하나만 다르거나, 스탯이 한 장에만 보이면 같은 주자다', () => {
    const a = stats(1408, 861, 1214);
    expect(mixed({ stats: a }, { stats: stats(1408, 881, 1214) })).toBe(false);
    expect(mixed({ stats: a }, { stats: stats(null, null, null) })).toBe(false);
    expect(mixed({ stats: a }, { stats: stats(1500, null, null) })).toBe(false);
  });
});

describe('주자에 넣기', () => {
  it('읽은 값은 모두 확인 필요라 분석에 쓰지 않는다', () => {
    const r = applyReads(empty, photo());
    expect(r.stats.speed).toBe(1408);
    expect(r.review.sort()).toEqual([
      'apt:turf',
      'skill:1',
      'skill:2',
      'stat:speed',
      'stat:stamina',
    ]);
    expect(toInput(r)).toEqual(toInput(empty));
  });

  it('직접 넣었거나 확인한 값은 바꾸지 않고, 확인 전 값은 새로 읽은 것으로 바꾼다', () => {
    const r: Runner = {
      ...empty,
      stats: { ...empty.stats, speed: 1500, stamina: 700 },
      aptitudes: { turf: 8 },
      skillIds: ['1'],
      review: ['stat:stamina'],
    };
    const next = applyReads(r, photo());
    expect(next.stats).toMatchObject({ speed: 1500, stamina: 861 });
    expect(next.aptitudes).toEqual({ turf: 8 });
    expect(next.skillIds).toEqual(['1', '2']);
    expect(next.review.sort()).toEqual(['skill:2', 'stat:stamina']);
  });
});

describe('확인한 스탯과 견주기(D351)', () => {
  const mine = { speed: 1400, stamina: 700, power: 1200, guts: 900, wit: 1000 };
  const keys = (stats: Partial<PhotoRead['stats']>, review: string[] = []) =>
    confirmedDiffs(
      { ...empty, stats: mine, review },
      { stats: { speed: null, stamina: null, power: null, guts: null, wit: null, ...stats } },
    ).map((d) => d.key);

  it('둘 이상 다르고 하나는 한 자리 오인식이 아니거나, 셋 이상 다르면 다른 주자다', () => {
    expect(keys({ speed: 1412, stamina: 701 })).toEqual(['speed', 'stamina']);
    expect(keys({ speed: 1401, stamina: 701, power: 1201 })).toHaveLength(3);
  });

  it('하나만 다르거나, 둘 다 한 자리만 다르거나, 못 읽은 칸은 다른 주자로 보지 않는다', () => {
    expect(keys({ speed: 96 })).toEqual([]);
    expect(keys({ speed: 1409, stamina: 780 })).toEqual([]);
    expect(keys({ ...mine })).toEqual([]);
    expect(keys({})).toEqual([]);
  });

  it('확인하지 않은 칸은 견주지 않는다', () => {
    expect(keys({ speed: 1100, stamina: 1105 }, ['stat:stamina'])).toEqual([]);
  });
});
