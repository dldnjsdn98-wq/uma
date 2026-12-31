import { describe, expect, it } from 'vitest';
import type { SkillEntry } from '../skills/index.ts';
import { normalizeOwned, ownedLookup } from './owned.ts';
import type { RunnerCard } from './types.ts';

// 금색 10 > 흰색 11, ◎ 20 > ○ 21 > × 22, 본체 고유 30, 그 계승 31, 10의 진화 두 갈래 40·41
const TIERS = [
  ['10', '11'],
  ['20', '21', '22'],
];
const KINDS: Record<string, Partial<SkillEntry>> = {
  10: { kind: 'rare' },
  22: { harm: 'penalty' },
  30: { kind: 'unique' },
  31: { kind: 'inherited', parents: ['30'] },
  40: { kind: 'evolution', evolvesFrom: { skillId: '10', cardId: '1', scenario: null } },
  41: { kind: 'evolution', evolvesFrom: { skillId: '10', cardId: '1', scenario: null } },
};
const ids = [...TIERS.flat(), '30', '31', '40', '41'];
const tier = (id: string) => TIERS.find((t) => t.includes(id)) ?? [id];
const index = {
  byId: (id: string) =>
    ids.includes(id)
      ? ({ id, kind: 'normal', harm: null, parents: [], ...KINDS[id] } as unknown as SkillEntry)
      : undefined,
  upper: (id: string) => tier(id).slice(0, tier(id).indexOf(id)).reverse(),
  lower: (id: string) => tier(id).slice(tier(id).indexOf(id) + 1),
};
const card: RunnerCard = {
  id: '1',
  skills: { unique: ['30'], evolution: ['40', '41'], innate: [], awakening: [], event: [] },
};
const state = (owned: string[], id: string, c: RunnerCard | null = card) =>
  ownedLookup(owned, c, index).state(id);

describe('normalizeOwned', () => {
  it('중복과 상위를 가진 하위를 빼고, 모르는 id는 그대로 둔다', () => {
    expect(normalizeOwned(['11', '10', '10', '21', '999'], index)).toEqual(['10', '21', '999']);
  });

  it('진화로 바뀐 스킬과 그 하위를 뺀다', () => {
    expect(normalizeOwned(['10', '40'], index)).toEqual(['40']);
    expect(normalizeOwned(['11', '40'], index)).toEqual(['40']);
  });
});

describe('ownedLookup', () => {
  it('상위를 가지면 하위도 있다. 하위만 있으면 상위 없음', () => {
    expect(state(['10'], '11').state).toBe('have');
    expect(state(['11'], '10')).toEqual({ state: 'lower-only', lowerId: '11' });
    expect(state(['21'], '20')).toEqual({ state: 'lower-only', lowerId: '21' });
  });

  it('×는 하위 단계로 치지 않는다', () => {
    expect(state(['22'], '20')).toEqual({ state: 'absent', lowerId: null });
  });

  it('카드의 본체 고유는 늘 있고, 그 계승은 요구하지 않는다', () => {
    expect(state([], '30').state).toBe('have');
    expect(state([], '31').state).toBe('have');
    expect(state([], '31', null).state).toBe('absent');
    // 계승만 가졌다고 본체 고유가 있는 것은 아니다
    expect(state(['31'], '30', null).state).toBe('absent');
  });

  it('진화 스킬이 있으면 원래 스킬과 그 하위도 있다. 다른 갈래의 진화는 요구하지 않는다', () => {
    expect(state(['40'], '10').state).toBe('have');
    expect(state(['40'], '11').state).toBe('have');
    expect(state(['40'], '41').state).toBe('have');
    expect(state(['40'], '20').state).toBe('absent');
  });

  it('원래 스킬만 있으면 진화는 상위 스킬 없음이다', () => {
    expect(state(['10'], '40')).toEqual({ state: 'lower-only', lowerId: '10' });
    expect(state(['11'], '40').state).toBe('absent');
  });
});
