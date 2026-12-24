import { describe, expect, it } from 'vitest';
import { newRunner, toInput } from '../model.ts';
import type { Runner } from '../store.ts';
import { applyReads, mergeCards, mergeReads } from './merge.ts';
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
  const of = (...found: string[][]) => mergeCards(found.map((cardIds) => ({ cardIds })));

  it('머리가 안 보인 사진은 세지 않고, 여러 장이면 겹치는 후보로 좁힌다', () => {
    expect(of([], [])).toEqual({ cardIds: [], mixed: false });
    expect(of([], ['1'], [])).toEqual({ cardIds: ['1'], mixed: false });
    expect(of(['1', '2'], ['2'])).toEqual({ cardIds: ['2'], mixed: false });
  });

  it('겹치는 후보가 없으면 다른 우마무스메의 사진이 섞인 것이다', () => {
    expect(of(['1', '2'], [], ['3'])).toEqual({ cardIds: [], mixed: true });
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
