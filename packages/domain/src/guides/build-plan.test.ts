/** 무인도 건설 계획의 공략을 덱과 지금 상태에 맞추기(B11) */
import { describe, expect, it } from 'vitest';
import type { SupportType } from '@uma/schema/data';
import { deckChoices, isBuildPlan } from './index.ts';

const BASE = '스피드·스태미나 3(본능), 남는 칸은 파워·근성';
const OWN = '스피드 2·파워 2 덱: 파워·근성 3(본능), 스피드·스태미나 2';
const LESS = '스태미나 카드 없는 덱: 스태미나 자리에 파워';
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
  it('스태미나 카드가 없으면 기본 편성에 그 한 줄을 더한다', () => {
    expect(deck('speed', 'speed', 'power', 'wit', 'wit', 'friend').choices).toEqual([BASE, LESS]);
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
