import { describe, expect, it } from 'vitest';
import { IntentError } from '@uma/core';
import type { IntentPayload } from '@uma/schema';
import { FactorReroll } from '@uma/schema/factors';
import { createMediaStore, createMemoryBackend, createStorage } from '@uma/storage';
import { buildFactorCatalog } from '@uma/domain/factors';
import { factorsBackupSlice, type FactorDeps } from '../actions.ts';
import { draftStore, individualsStore, prefsStore, raisingsStore } from '../store.ts';
import { addRerollRound } from './actions.ts';
import { rerollsStore } from './store.ts';

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});

async function setup() {
  const storage = createStorage(createMemoryBackend());
  await storage.register([individualsStore, prefsStore, draftStore, rerollsStore, raisingsStore]);
  const deps: FactorDeps = {
    individuals: storage.keyed(individualsStore),
    prefs: storage.single(prefsStore),
    draft: storage.single(draftStore),
    rerolls: storage.keyed(rerollsStore),
    raisings: storage.keyed(raisingsStore),
    media: createMediaStore(storage),
    now: () => new Date('2026-12-22T00:00:00Z'),
  };
  type P = IntentPayload<'factors.addRerollRound'>;
  const add = (p: Partial<P> & Pick<P, 'round'>) =>
    addRerollRound(deps, { factors: [], complete: true, source: 'capture', ...p }, catalog);
  const get = async (id: string) => (await deps.rerolls.get(id))!;
  return { deps, add, get };
}
const rows = (b: FactorReroll, round: number) =>
  b.rounds.find((r) => r.round === round)!.factors.map((f) => [f.name, f.stars, f.reviewed]);

describe('factors.addRerollRound', () => {
  it('처음 회차로 묶음을 만들고, 돌려받은 id로 다음 회차를 순서대로 담는다', async () => {
    const { add, get } = await setup();
    const { rerollId } = await add({ round: 0, factors: [{ name: '스피드', stars: 2 }] });
    // 동시에 보내도 빠지지 않는다
    await Promise.all([
      add({ rerollId, round: 2, factors: [{ name: '파워', stars: 3 }], complete: false }),
      add({ rerollId, round: 1, factors: [{ name: '근성' }] }),
    ]);
    const b = await get(rerollId);
    expect(b.rounds.map((r) => [r.round, r.complete])).toEqual([
      [0, true],
      [1, true],
      [2, false],
    ]);
    expect(rows(b, 1)).toEqual([['근성', null, false]]);
    expect(b).toMatchObject({ name: '육성 결과', keptRound: null, individualId: null });
  });

  it('덜 읽은 회차를 이어 읽으면 줄을 더하고, 끝까지 읽은 뒤에는 덜 읽음으로 돌아가지 않는다', async () => {
    const { add, get } = await setup();
    const { rerollId } = await add({
      round: 1,
      complete: false,
      factors: [{ name: '스피드', stars: 1 }, { name: '파워' }],
    });
    await add({ rerollId, round: 1, complete: false, factors: [{ name: '파워', stars: 3 }] });
    expect(rows(await get(rerollId), 1)).toEqual([
      ['스피드', 1, false],
      ['파워', 3, false],
    ]);
    // 별을 못 읽은 줄은 전에 읽은 별을 지우지 않고, 마지막 조각이 와도 앞 조각이 남는다
    await add({ rerollId, round: 1, factors: [{ name: '파워' }, { name: '근성', stars: 2 }] });
    expect(rows(await get(rerollId), 1)).toEqual([
      ['스피드', 1, false],
      ['파워', 3, false],
      ['근성', 2, false],
    ]);
    await add({ rerollId, round: 1, factors: [{ name: '근성', stars: 2 }] });
    expect(rows(await get(rerollId), 1)).toEqual([['근성', 2, false]]);
    await add({ rerollId, round: 1, complete: false, factors: [{ name: '지능', stars: 1 }] });
    expect((await get(rerollId)).rounds[0]!.complete).toBe(true);
  });

  it('사용자가 확인한 줄은 다시 읽어도 바꾸지 않는다', async () => {
    const { deps, add, get } = await setup();
    const { rerollId } = await add({ round: 0, factors: [{ name: '스피드', stars: 2 }] });
    const b = await get(rerollId);
    b.rounds[0]!.factors[0]!.reviewed = true;
    await deps.rerolls.put(rerollId, b);
    await add({
      rerollId,
      round: 0,
      factors: [
        { name: '스피드', stars: 3 },
        { name: '파워', stars: 1 },
      ],
    });
    expect(rows(await get(rerollId), 0)).toEqual([
      ['스피드', 2, true],
      ['파워', 1, false],
    ]);
  });

  it('사용자가 고친 이름은 같은 원문을 다시 읽어도 두 줄이 되지 않는다', async () => {
    const { deps, add, get } = await setup();
    const misread = { name: '스피트', raw: '스피트', stars: 2 as const };
    const { rerollId } = await add({ round: 0, factors: [misread] });
    const b = await get(rerollId);
    Object.assign(b.rounds[0]!.factors[0]!, { name: '스피드', reviewed: true });
    await deps.rerolls.put(rerollId, b);
    await add({ rerollId, round: 0, factors: [misread] });
    expect(rows(await get(rerollId), 0)).toEqual([['스피드', 2, true]]);
  });

  it('버린 줄이 있으면 덜 읽음으로 두고, 사전이 없어도 같은 이름은 합친다', async () => {
    const { deps, add, get } = await setup();
    const lost = await add({ round: 0, factors: [{ name: '' }, { name: '파워', stars: 1 }] });
    expect((await get(lost.rerollId)).rounds[0]!.complete).toBe(false);
    const factors = [2, 3].map((stars) => ({ name: '스피드', stars: stars as 2 | 3 }));
    const payload = { round: 0, factors, complete: true, source: 'capture' };
    const { rerollId } = await addRerollRound(deps, payload, null);
    expect((await get(rerollId)).rounds[0]!.factors).toMatchObject([
      { stars: null, conflict: true },
    ]);
  });

  it('없는 묶음과 잘못된 회차는 거부하고, 그 뒤 요청은 그대로 처리한다', async () => {
    const { deps, add } = await setup();
    await expect(add({ rerollId: 'x', round: 1 })).rejects.toBeInstanceOf(IntentError);
    for (const round of [-1, 1.5, NaN]) await expect(add({ round })).rejects.toThrow();
    expect(await deps.rerolls.list()).toHaveLength(0);
    await expect(add({ round: 0 })).resolves.toBeTruthy();
  });
});

describe('저장 형식', () => {
  it('겹치거나 뒤섞인 회차, 묶음에 없는 남긴 회차는 거부한다', async () => {
    const { add, get } = await setup();
    const { rerollId } = await add({ round: 0 });
    await add({ rerollId, round: 1 });
    const b = await get(rerollId);
    expect(FactorReroll.safeParse({ ...b, keptRound: 1 }).success).toBe(true);
    expect(FactorReroll.safeParse({ ...b, keptRound: 2 }).success).toBe(false);
    expect(FactorReroll.safeParse({ ...b, rounds: [...b.rounds].reverse() }).success).toBe(false);
    expect(FactorReroll.safeParse({ ...b, rounds: [b.rounds[0], b.rounds[0]] }).success).toBe(
      false,
    );
  });

  it('백업으로 돌아오고, 재획득이 없던 예전 백업도 읽는다', async () => {
    const one = await setup();
    const { rerollId } = await one.add({ round: 0, factors: [{ name: '스피드', stars: 2 }] });
    const payload = await factorsBackupSlice(() => one.deps).export();
    const two = await setup();
    await two.add({ round: 3 });
    const slice = factorsBackupSlice(() => two.deps);
    await slice.validate!(payload);
    await slice.import(payload);
    expect((await two.deps.rerolls.list()).map((e) => e.value)).toEqual([await one.get(rerollId)]);

    const { rerolls: _, ...old } = payload.data as Record<string, unknown>;
    await slice.validate!({ ...payload, data: old });
    await slice.import({ ...payload, data: old });
    expect(await two.deps.rerolls.list()).toHaveLength(0);
  });
});
