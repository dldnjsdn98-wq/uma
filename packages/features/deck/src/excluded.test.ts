/** 목표별로 인자작 덱에서 뺄 스킬(FAC-12 2단계) */
import { signal } from '@preact/signals';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupSlices, initRuntime, intents, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

const fake = vi.hoisted(() => ({ goals: {} as { value: unknown } }));
vi.mock('@uma/feature-goal/selectors', () => ({
  activeGoalAdjustments: { value: null },
  activeGoalProfile: { value: null },
  goalProfileStatus: { value: 'none' },
  get goalList() {
    return fake.goals;
  },
}));
const goals = signal<{ id: string; name: string; active: boolean }[]>([]);
fake.goals = goals;

import { deckState } from './actions.ts';
import deck from './index.ts';
import { factorExcluded } from './selectors.ts';
import { DEFAULT_DECK_STATE } from './store.ts';

const storage = createStorage(createMemoryBackend());
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage, platform: { kind: 'web', has: () => false } as never });
  ({ stop } = await startFeatures([deck]));
});
afterAll(() => stop());

const show = (active: string, ids = ['g1', 'g2']) =>
  (goals.value = ids.map((id) => ({ id, name: id, active: id === active })));
beforeEach(async () => {
  show('g1');
  await deckState.set(structuredClone(DEFAULT_DECK_STATE));
});
const set = (goalId: string, skillId: string, excluded = true) =>
  intents.send('deck.setFactorExcluded', { goalId, skillId, excluded });
const saved = () => deckState.value.value.factorExcluded;
const now = () => [...factorExcluded.value!.skillIds];

describe('목표별 인자작 제외', () => {
  it('목표마다 따로 두고, 목표를 바꾸면 목록이 따라 바뀐다', async () => {
    await set('g1', '1');
    await set('g2', '2');
    expect(factorExcluded.value).toEqual({ goalId: 'g1', skillIds: new Set(['1']) });
    show('g2');
    expect(factorExcluded.value).toEqual({ goalId: 'g2', skillIds: new Set(['2']) });
    show('g1');
    expect(now()).toEqual(['1']);
    goals.value = [];
    expect(factorExcluded.value).toBeNull();
  });

  it('다시 넣으면 지우고, 같은 값이면 저장하지 않는다', async () => {
    await set('g1', '1');
    await set('g1', '2');
    const write = vi.spyOn(deckState, 'set');
    await set('g1', '1');
    await set('g1', '3', false);
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
    await set('g1', '1', false);
    expect(saved()).toEqual({ g1: ['2'] });
    await set('g1', '2', false);
    expect(saved()).toEqual({});
  });

  it('목표를 지우고 다른 목표의 목록을 바꾼 뒤 되돌려도 그대로다(D261)', async () => {
    await set('g1', '1');
    await set('g2', '2');
    show('g2', ['g2']);
    await set('g2', '3');
    show('g1');
    expect(now()).toEqual(['1']);
    expect(saved()).toEqual({ g1: ['1'], g2: ['2', '3'] });
  });

  it('예전 실행에서 지운 목표의 목록은 다음에 저장할 때 정리한다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, factorExcluded: { old: ['1'] } });
    await set('g1', '2');
    expect(saved()).toEqual({ g1: ['2'] });
  });

  it('없는 목표와 잘못된 스킬 id는 거부하고 아무것도 바꾸지 않는다', async () => {
    await expect(set('없음', '1')).rejects.toThrow('없는 목표');
    await expect(set('g1', 'x')).rejects.toThrow('잘못된 스킬');
    expect(saved()).toEqual({});
  });

  it('백업에 들어가고, v3 백업도 되돌린다', async () => {
    await set('g1', '1');
    const slice = backupSlices().find((s) => s.id === 'deck')!;
    const mine = await slice.export();
    await deckState.set(structuredClone(DEFAULT_DECK_STATE));
    await slice.import(mine);
    await deckState.reload();
    expect(saved()).toEqual({ g1: ['1'] });

    const old = structuredClone(mine) as typeof mine & {
      data: Record<string, { version: number; entries: [string, Record<string, unknown>][] }>;
    };
    const dump = old.data['deck.state']!;
    dump.version = 3;
    delete dump.entries[0]![1].factorExcluded;
    dump.entries[0]![1].excluded = ['7'];
    await slice.import(old);
    await deckState.reload();
    expect(deckState.value.value).toEqual({ ...DEFAULT_DECK_STATE, excluded: ['7'] });
  });
});
