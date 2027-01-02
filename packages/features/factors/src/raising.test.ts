import { describe, expect, it } from 'vitest';
import { IntentError } from '@uma/core';
import type { FactorRaisingInput } from '@uma/schema/factors';
import { createMediaStore, createMemoryBackend, createStorage } from '@uma/storage';
import {
  factorsBackupSlice,
  newIndividual,
  removeIndividual,
  saveIndividual,
  type FactorDeps,
} from './actions.ts';
import { fillCardIds, linkRaising, saveRaising } from './raising.ts';
import { rerollsStore } from './reroll/store.ts';
import {
  draftStore,
  filtersStore,
  individualsStore,
  inheritOnlyStore,
  prefsStore,
  raisingsStore,
} from './store.ts';

async function setup() {
  const storage = createStorage(createMemoryBackend());
  await storage.register([
    ...[individualsStore, inheritOnlyStore, raisingsStore, rerollsStore],
    ...[draftStore, prefsStore, filtersStore],
  ]);
  const deps: FactorDeps = {
    individuals: storage.keyed(individualsStore),
    prefs: storage.single(prefsStore),
    filters: storage.single(filtersStore),
    draft: storage.single(draftStore),
    rerolls: storage.keyed(rerollsStore),
    raisings: storage.keyed(raisingsStore),
    marks: storage.keyed(inheritOnlyStore),
    media: createMediaStore(storage),
    now: () => new Date('2026-12-23T00:00:00Z'),
  };
  const add = async (id: string) => saveIndividual(deps, newIndividual(deps, { id, name: id }));
  return { deps, add };
}

const raising = (over: Partial<FactorRaisingInput> = {}): FactorRaisingInput => ({
  scenario: null,
  trainee: null,
  supports: [null, null, null, null, null, null],
  parents: [null, null],
  hintSkillIds: [],
  source: 'training',
  ...over,
});

describe('factors.linkRaising', () => {
  it('개체의 비어 있던 육성 카드만 채우고 키운 정보를 저장하며, 화면에서 고치면 통째로 바꾼다', async () => {
    const { deps, add } = await setup();
    const kid = await add('kid');
    await add('mom');
    await linkRaising(deps, {
      individualId: 'kid',
      raising: raising({
        scenario: 'mujinto',
        trainee: '100101',
        supports: ['30001', null, null, null, null, null],
        parents: ['mom', null],
        hintSkillIds: ['200011', '200011'],
      }),
    });
    expect(await deps.raisings.get('kid')).toEqual({
      ...raising({ scenario: 'mujinto', trainee: '100101', parents: ['mom', null] }),
      supports: ['30001', null, null, null, null, null],
      hintSkillIds: ['200011'],
      updatedAt: '2026-12-23T00:00:00.000Z',
    });
    expect(await deps.individuals.get('kid')).toEqual({ ...kid, cardId: '100101' });

    await saveRaising(deps, { individualId: 'kid', raising: raising({ source: 'manual' }) });
    expect(await deps.raisings.get('kid')).toMatchObject({ trainee: null, source: 'manual' });
  });

  it('이미 정한 육성 카드는 바꾸지 않고, 육성마를 모르면 채우지 않는다(D347)', async () => {
    const { deps, add } = await setup();
    const kid = await add('kid');
    await linkRaising(deps, { individualId: 'kid', raising: raising({ scenario: 'mujinto' }) });
    expect((await deps.individuals.get('kid'))!.cardId).toBeNull();
    await saveIndividual(deps, { ...kid, cardId: '107702' });
    await linkRaising(deps, { individualId: 'kid', raising: raising({ trainee: '100101' }) });
    expect((await deps.individuals.get('kid'))!.cardId).toBe('107702');
  });

  it('편집 중이던 옛 값을 저장해도 채운 육성 카드를 잃지 않는다', async () => {
    const { deps, add } = await setup();
    const kid = await add('kid');
    await Promise.all([
      linkRaising(deps, { individualId: 'kid', raising: raising({ trainee: '100101' }) }),
      saveIndividual(deps, { ...kid, name: '고친 이름' }),
    ]);
    expect(await deps.individuals.get('kid')).toMatchObject({
      name: '고친 이름',
      cardId: '100101',
    });
    expect((await saveIndividual(deps, kid)).cardId).toBe('100101');
  });

  it('고치기 전에 연결한 개체도 시작할 때 채운다. 지운 개체는 되살리지 않는다', async () => {
    const { deps, add } = await setup();
    const kid = await add('kid');
    await add('gone');
    for (const id of ['kid', 'gone'])
      await deps.raisings.put(id, { ...raising({ trainee: '100101' }), updatedAt: '' });
    await deps.individuals.delete('gone');
    await fillCardIds(deps);
    expect(await deps.individuals.list()).toEqual([
      { id: 'kid', value: { ...kid, cardId: '100101' } },
    ]);
  });

  it('연결할 때 기록에 없는 칸은 앞서 넣은 값을 남긴다(D170). 지워진 부모는 남기지 않는다', async () => {
    const { deps, add } = await setup();
    for (const id of ['kid', 'mom', 'dad']) await add(id);
    await saveRaising(deps, {
      individualId: 'kid',
      raising: raising({ scenario: 'mujinto', parents: ['mom', 'dad'], source: 'manual' }),
    });
    await removeIndividual(deps, 'dad');
    await linkRaising(deps, { individualId: 'kid', raising: raising({ trainee: '100101' }) });
    expect(await deps.raisings.get('kid')).toMatchObject({
      scenario: 'mujinto',
      trainee: '100101',
      parents: ['mom', null],
      source: 'training',
    });
  });

  it('저장되지 않은 개체를 가리키는 부모 칸은 비운다', async () => {
    const { deps, add } = await setup();
    await add('kid');
    await linkRaising(deps, {
      individualId: 'kid',
      raising: raising({ parents: ['gone', null] }),
    });
    expect((await deps.raisings.get('kid'))!.parents).toEqual([null, null]);
  });

  it('없는 개체, 자기 자신이 부모, 같은 부모 둘, 틀린 형식은 IntentError', async () => {
    const { deps, add } = await setup();
    await add('kid');
    await add('mom');
    const bad: [string, FactorRaisingInput][] = [
      ['none', raising()],
      ['kid', raising({ parents: ['kid', null] })],
      ['kid', raising({ parents: ['mom', 'mom'] })],
      ['kid', raising({ supports: [null] })],
      ['kid', raising({ trainee: '이름' })],
    ];
    for (const [individualId, r] of bad)
      await expect(linkRaising(deps, { individualId, raising: r })).rejects.toBeInstanceOf(
        IntentError,
      );
    expect(await deps.raisings.list()).toHaveLength(0);
  });

  it('개체를 지우면 키운 정보도 지운다. 지우는 중에 온 연결도 남지 않는다', async () => {
    const { deps, add } = await setup();
    await add('kid');
    await add('mom');
    await linkRaising(deps, { individualId: 'kid', raising: raising({ parents: ['mom', null] }) });
    await linkRaising(deps, { individualId: 'mom', raising: raising() });
    await Promise.allSettled([
      removeIndividual(deps, 'mom'),
      linkRaising(deps, { individualId: 'mom', raising: raising() }),
    ]);
    // 부모로 가리키던 칸은 그대로 두고 읽을 때 '없음'으로 본다
    expect((await deps.raisings.list()).map((e) => [e.id, e.value.parents])).toEqual([
      ['kid', ['mom', null]],
    ]);
  });
});

describe('키운 정보 백업', () => {
  it('왕복해도 같고, 이 항목이 없던 예전 백업이면 남은 연결을 비운다', async () => {
    const one = await setup();
    await one.add('kid');
    await linkRaising(one.deps, { individualId: 'kid', raising: raising({ trainee: '100101' }) });
    const payload = await factorsBackupSlice(() => one.deps).export();

    const two = await setup();
    await two.add('other');
    await linkRaising(two.deps, { individualId: 'other', raising: raising() });
    const slice = factorsBackupSlice(() => two.deps);
    await slice.validate!(payload);
    await slice.import(payload);
    expect(await two.deps.raisings.list()).toEqual(await one.deps.raisings.list());
    expect((await slice.export()).data).toEqual(payload.data);

    const { raisings: _, ...old } = payload.data as Record<string, unknown>;
    await slice.validate!({ ...payload, data: old });
    await slice.import({ ...payload, data: old });
    expect(await two.deps.individuals.list()).toHaveLength(1);
    expect(await two.deps.raisings.list()).toHaveLength(0);
  });

  it('백업에 없는 개체의 키운 정보는 버리고, 형식이 틀리면 거부한다', async () => {
    const { deps, add } = await setup();
    await add('kid');
    await linkRaising(deps, { individualId: 'kid', raising: raising() });
    const slice = factorsBackupSlice(() => deps);
    const payload = await slice.export();
    const data = payload.data as { raisings: { individualId: string; raising: object }[] };
    const stray = { individualId: 'gone', raising: data.raisings[0]!.raising };
    await slice.import({ ...payload, data: { ...data, raisings: [...data.raisings, stray] } });
    expect((await deps.raisings.list()).map((e) => e.id)).toEqual(['kid']);
    await expect(
      slice.validate!({ ...payload, data: { ...data, raisings: [{ individualId: 'kid' }] } }),
    ).rejects.toThrow();
  });
});
