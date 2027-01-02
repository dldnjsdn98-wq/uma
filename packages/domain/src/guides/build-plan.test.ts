/** 무인도 건설 계획의 공략을 덱과 지금 상태에 맞추기(B11) */
import { describe, expect, it } from 'vitest';
import type { SupportType } from '@uma/schema/data';
import { deckChoices, isBuildPlan } from './index.ts';

const BASE = '스피드·스태미나 3(본능), 남는 칸은 파워·근성';
const OWN = '스피드 2·파워 2 덱: 파워·근성 3(본능), 스피드·스태미나 2';
const LESS = '스태미나 카드 없는 덱: 스피드·파워 3(본능), 스태미나·근성 2';
const choices = [BASE, OWN, LESS];
const deck = (...types: SupportType[]) => deckChoices(choices, types);

describe('덱에 맞는 편성만', () => {
  it('조건에 맞는 덱이면 그 편성만 남기고, 어느 덱의 것인지 따로 준다', () => {
    expect(deck('speed', 'speed', 'power', 'power', 'wit', 'friend')).toEqual({
      choices: ['파워·근성 3(본능), 스피드·스태미나 2'],
      deck: '스피드 2·파워 2 덱',
    });
  });
  it('고른 덱이면 기본 편성만 남긴다', () => {
    expect(deck('speed', 'stamina', 'power', 'guts', 'wit', 'friend')).toEqual({
      choices: [BASE],
      deck: null,
    });
  });
  it('스태미나 카드가 없으면 기본 편성 대신 그 편성만 남긴다(D501)', () => {
    const less = {
      choices: ['스피드·파워 3(본능), 스태미나·근성 2'],
      deck: '스태미나 카드 없는 덱',
    };
    expect(deck('speed', 'speed', 'power', 'guts', 'wit', 'friend')).toEqual(less);
    expect(deck('speed', 'power', 'guts', 'wit', 'wit', 'friend')).toEqual(less);
    // 스피드 2·파워 2보다 많이 넣은 덱도 스태미나 카드가 없으면 하나다
    expect(deck('speed', 'speed', 'speed', 'power', 'power', 'wit')).toEqual(less);
  });
  it('스피드 2·파워 2 덱은 스태미나 카드가 없어도 제 편성이다. 글의 차례와 상관없다', () => {
    const types: SupportType[] = ['speed', 'speed', 'power', 'power', 'wit', 'friend'];
    for (const list of [choices, [LESS, BASE, OWN]])
      expect(deckChoices(list, types).deck).toBe('스피드 2·파워 2 덱');
  });
  it('스태미나 카드 없는 덱의 편성이 적히지 않은 계획은 기본 편성이다', () => {
    const one: SupportType[] = ['speed', 'speed', 'power', 'guts', 'wit', 'friend'];
    // 더 많이 넣은 덱도 같다: 다음 계획부터 스태미나 카드 없는 덱의 편성을 따른다
    const over: SupportType[] = ['speed', 'speed', 'speed', 'power', 'power', 'wit'];
    for (const types of [one, over])
      expect(deckChoices([BASE, OWN], types)).toEqual({ choices: [BASE], deck: null });
  });
  it('조건보다 많이 넣은 덱은 어느 쪽인지 몰라 둘 다 둔다', () => {
    expect(deck('speed', 'speed', 'speed', 'power', 'power', 'stamina')).toEqual({
      choices: [BASE, OWN],
      deck: null,
    });
  });
  it('덱을 모르거나 조건이 없는 글이면 그대로다', () => {
    expect(deckChoices(choices, null)).toEqual({ choices, deck: null });
    const plain = ['휴식', '스피드 2회 훈련', '도주 덱: 단독'];
    expect(deckChoices(plain, ['speed'])).toEqual({ choices: plain, deck: null });
  });
});

describe('스피드 2장 덱에는 33551(선바다)도 함께(B4g)', () => {
  const SUMMER = '33551(선바다): 파워 3(본능)·스피드 2 / 근성 3(본능)·스태미나 2';
  const all = [...choices, SUMMER];
  const at = (...types: SupportType[]) => deckChoices(all, types);
  const LESS_PLAN = '스피드·파워 3(본능), 스태미나·근성 2';
  it('기본 편성, 스태미나 카드 없는 덱, 스피드 2·파워 2 덱 모두 원래 추천이 먼저고 이름표를 남긴다', () => {
    expect(at('speed', 'speed', 'stamina', 'power', 'guts', 'wit')).toEqual({
      choices: [BASE, SUMMER],
      deck: null,
    });
    expect(at('speed', 'speed', 'power', 'guts', 'wit', 'friend')).toEqual({
      choices: [LESS_PLAN, SUMMER],
      deck: '스태미나 카드 없는 덱',
    });
    for (const last of ['stamina', 'friend'] as const)
      expect(at('speed', 'speed', 'power', 'power', 'wit', last)).toEqual({
        choices: ['파워·근성 3(본능), 스피드·스태미나 2', SUMMER],
        deck: '스피드 2·파워 2 덱',
      });
  });
  it('파워를 더 넣은 스피드 2장 덱도 원래 보이던 것에 더한다', () => {
    expect(at('speed', 'speed', 'power', 'power', 'power', 'stamina').choices).toEqual([
      BASE,
      OWN,
      SUMMER,
    ]);
  });
  it('스피드가 2장이 아니면 숨기고, 나머지는 33551이 없을 때와 같다', () => {
    for (const speed of [0, 1, 3, 4, 5, 6])
      for (const rest of ['stamina', 'power', 'wit'] as const) {
        const types = Array.from({ length: 6 }, (_, i) => (i < speed ? 'speed' : rest));
        expect(deckChoices(all, types), types.join()).toEqual(deckChoices(choices, types));
      }
  });
  it('글의 차례와 상관없이 뒤에 둔다', () => {
    const types: SupportType[] = ['speed', 'speed', 'power', 'power', 'wit', 'friend'];
    expect(deckChoices([SUMMER, ...choices], types)).toEqual(deckChoices(all, types));
  });
  it('덱을 모르면 모두 보인다', () => {
    expect(deckChoices(all, null)).toEqual({ choices: all, deck: null });
  });
});

describe('건설 계획의 공략인지', () => {
  const g = { scenarioId: 'mujinto', id: 'plan-2', origin: 'default' as const };
  it('무인도의 기본 공략만. 사용자가 더한 것과 다른 시나리오는 아니다', () => {
    expect(isBuildPlan(g)).toBe(true);
    expect(isBuildPlan({ ...g, origin: 'edited' })).toBe(true);
    expect(isBuildPlan({ ...g, origin: 'user' })).toBe(false);
    expect(isBuildPlan({ ...g, scenarioId: 'onsen' })).toBe(false);
    expect(isBuildPlan({ ...g, id: 'classic-camp-ticket' })).toBe(false);
  });
});
