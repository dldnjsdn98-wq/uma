import { describe, expect, it } from 'vitest';
import type { MissingSkill } from '@uma/domain/runner-analysis';
import type { SkillEntry } from '@uma/domain/skills';
import {
  activeRunner,
  addRunner,
  addSkills,
  confirmOne,
  DECK_CORE,
  deckTargets,
  followName,
  newRunner,
  removeRunner,
  removeSkill,
  restoreRunner,
  setAptitude,
  dropUnconfirmed,
  setCard,
  setStat,
  toInput,
} from './model.ts';
import { runnerSchema, runnersStore, type Runner } from './store.ts';

const base = newRunner('a', '가', { id: '100101', uniqueId: '100011' });
const uniques: Record<string, string[]> = { '100101': ['10011', '100011'], '200201': ['200021'] };
const uniquesOf = (id: string) => uniques[id] ?? [];
const state = (...ids: string[]) =>
  ids.reduce((s, id) => addRunner(s, newRunner(id, id, null)), runnersStore.defaults());

describe('주자 목록', () => {
  it('넣으면 고르고, 지우면 남은 첫 주자를 고르고, 되돌리면 원래 자리로 온다', () => {
    const s = state('a', 'b', 'c');
    expect(s.activeId).toBe('c');
    const b = s.runners[1]!;
    const removed = removeRunner({ ...s, activeId: 'b' }, 'b');
    expect(activeRunner(removed)?.id).toBe('a');
    const back = restoreRunner(removed, b, 1);
    expect(back.runners.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(restoreRunner(back, b, 1)).toBe(back);
  });
});

describe('주자 값', () => {
  it('새 주자는 본체 고유를 가지고 나머지는 비어 있다', () => {
    expect(runnerSchema.parse(base)).toEqual(base);
    expect(toInput(base)).toEqual({
      cardId: '100101',
      stats: { speed: null, stamina: null, power: null, guts: null, wit: null },
      aptitudes: {},
      skillIds: ['100011'],
    });
  });

  it('카드를 바꾸면 본체 고유만 바뀐다', () => {
    const r = setCard(addSkills(base, ['5']), '200201', uniquesOf, () => []);
    expect(r.cardId).toBe('200201');
    expect(r.skillIds).toEqual(['5', '200021']);
  });

  it('카드를 고르기 전에 계승으로 읽은 본체 고유는 본체 고유로 바뀐다', () => {
    const read: Runner = {
      ...newRunner('a', '가', null),
      skillIds: ['900021', '900099'],
      review: ['skill:900021', 'skill:900099'],
    };
    const parentsOf = (id: string) => (id === '900021' ? ['200021'] : ['999']);
    const r = setCard(read, '200201', uniquesOf, parentsOf);
    expect(r.skillIds).toEqual(['900099', '200021']);
    expect(r.review).toEqual(['skill:900099']);
  });

  it('적성을 비우면 칸이 사라지고, 스킬은 중복 없이 들어간다', () => {
    const r = setAptitude(setAptitude(base, 'turf', 7), 'turf', null);
    expect(r.aptitudes).toEqual({});
    expect(addSkills(base, ['100011', '5', '5']).skillIds).toEqual(['100011', '5']);
    expect(removeSkill(base, '100011').skillIds).toEqual([]);
  });
});

describe('확인하지 않은 값', () => {
  it('비우면 확인한 값만 남는다', () => {
    const left = dropUnconfirmed(read);
    expect(left.stats).toEqual({ ...base.stats, power: 900 });
    expect(left).toMatchObject({ aptitudes: { mile: 6 }, skillIds: ['1'], review: [] });
    expect(left.cardId).toBe(read.cardId);
  });

  const read: Runner = {
    ...base,
    stats: { ...base.stats, speed: 1200, power: 900 },
    aptitudes: { turf: 7, mile: 6 },
    skillIds: ['1', '2'],
    review: ['stat:speed', 'apt:turf', 'skill:2'],
  };

  it('분석에 넣지 않는다', () => {
    const input = toInput(read);
    expect(input.stats).toMatchObject({ speed: null, power: 900 });
    expect(input.aptitudes).toEqual({ mile: 6 });
    expect(input.skillIds).toEqual(['1']);
  });

  it('확인하거나 직접 고치면 들어간다', () => {
    expect(toInput(confirmOne(read, 'skill:2')).skillIds).toEqual(['1', '2']);
    expect(toInput(setStat(read, 'speed', 1300)).stats.speed).toBe(1300);
    expect(toInput(setAptitude(read, 'turf', 8)).aptitudes.turf).toBe(8);
    expect(addSkills(read, ['2']).review).toEqual(['stat:speed', 'apt:turf']);
  });
});

it('덱에는 필수와 발동 조건을 모두, 핵심은 앞에서부터 넘기고 고유와 진화는 뺀다', () => {
  const skill = (skillId: string, patch: Partial<MissingSkill> = {}): MissingSkill => ({
    skillId,
    grade: 'core',
    state: 'absent',
    lowerId: null,
    trigger: false,
    ...patch,
  });
  const kinds: Record<string, string> = { i: 'inherited', e: 'evolution', r: 'rare' };
  const index = {
    byId: (id: string) => ({ kind: kinds[id] ?? 'normal' }) as SkillEntry,
  };
  const cores = Array.from({ length: 20 }, (_, i) => skill(`c${i}`));
  const ids = deckTargets(
    [
      skill('t', { trigger: true }),
      skill('r', { grade: 'required' }),
      skill('i'),
      skill('e'),
    ].concat(cores),
    index,
  );
  expect(ids).toEqual(['t', 'r', ...cores.slice(0, DECK_CORE).map((s) => s.skillId)]);
});

describe('이름이 우마무스메를 따라가기(D389)', () => {
  const nameOf = (id: string) => ({ '1': '스틸 인 러브', '2': '스페셜 위크' })[id];
  const runner = (name: string, cardId: string | null): Runner => ({
    ...newRunner('a', name, null),
    cardId,
  });
  const follow = (name: string, from: string | null, to: string) =>
    followName(runner(name, from), to, nameOf).name;

  it('저절로 채운 이름은 고른 우마무스메를 따라 바뀐다', () => {
    expect(follow('스틸 인 러브', '1', '2')).toBe('스페셜 위크');
    expect(follow('주자 3', null, '2')).toBe('스페셜 위크');
  });

  it('직접 쓴 이름은 그대로 둔다', () => {
    expect(follow('에이스', '1', '2')).toBe('에이스');
    expect(follow('스틸 인 러브 2', '1', '2')).toBe('스틸 인 러브 2');
    expect(follow('주자 삼번', null, '2')).toBe('주자 삼번');
    // 지금 카드의 이름이 아니면 직접 쓴 것이다
    expect(follow('스틸 인 러브', '2', '1')).toBe('스틸 인 러브');
    expect(follow('스페셜 위크', '1', '2')).toBe('스페셜 위크');
  });
});
