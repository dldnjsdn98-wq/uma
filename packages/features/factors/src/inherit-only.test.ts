/** 계승 전용 표시(B12 1단계): 저장·백업·되돌리기와, 점수·판정이 그대로인지 */
import { describe, expect, it } from 'vitest';
import { createMediaStore, createMemoryBackend, createStorage } from '@uma/storage';
import { buildFactorCatalog } from '@uma/domain/factors';
import { FactorIndividual, type FactorEntry } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import {
  addIndividualFromIntent,
  clearDraft,
  factorsBackupSlice,
  newIndividual,
  removeIndividual,
  replaceAddedIndividual,
  saveDraft,
  saveIndividual,
  saveMarkOnly,
  setInheritOnly,
  undoAddIndividual,
  type FactorDeps,
} from './actions.ts';
import { sameBody, withInheritOnly } from './editor.ts';
import { readDraft, readIndividual } from './inherit-only.ts';
import { scoreAll, sortScored } from './model.ts';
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
  // 부를 때마다 하루씩 흐르는 시계: 고친 날이 바뀌었는지 보려고
  let day = 0;
  const deps: FactorDeps = {
    individuals: storage.keyed(individualsStore),
    prefs: storage.single(prefsStore),
    filters: storage.single(filtersStore),
    draft: storage.single(draftStore),
    rerolls: storage.keyed(rerollsStore),
    raisings: storage.keyed(raisingsStore),
    marks: storage.keyed(inheritOnlyStore),
    media: createMediaStore(storage),
    now: () => new Date(Date.UTC(2026, 11, ++day)),
  };
  const get = async (id: string) => (await readIndividual(deps, id))!;
  const add = (name: string, init: Partial<FactorIndividual> = {}) =>
    saveIndividual(deps, newIndividual(deps, { name, ...init }));
  return { deps, get, add };
}

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
const entry = (id: string, name: string, stars: 1 | 2 | 3): FactorEntry => ({
  ...{ id, name, stars, reviewed: true },
  ...{ sources: ['직접 입력'], origin: 'manual' },
});

describe('표시 저장', () => {
  it('그 개체만 켜고 끈다. 같은 카드의 다른 개체와 카드를 모르는 개체는 그대로다', async () => {
    const { deps, get, add } = await setup();
    const [a, b, c] = [
      await add('가', { cardId: '100101' }),
      await add('나', { cardId: '100101' }),
      await add('다', { cardId: null }),
    ];
    expect(await setInheritOnly(deps, a.id, true)).toBe(true);
    expect(await get(a.id)).toEqual({ ...a, inheritOnly: true });
    expect([await get(b.id), await get(c.id)]).toEqual([b, c]);
    expect(await setInheritOnly(deps, c.id, true)).toBe(true);
    expect(await get(c.id)).toMatchObject({ cardId: null, inheritOnly: true });
    // 끄면 표시가 생기기 전과 같은 모양으로 돌아간다
    await setInheritOnly(deps, a.id, false);
    expect(await get(a.id)).toStrictEqual(a);
  });

  it('편집기에서 표시만 건드렸으면 표시만 저장한다: 고친 날이 그대로라 목록 순서가 바뀌지 않는다', async () => {
    const { deps, get, add } = await setup();
    const a = await add('가', { factors: [entry('r1', '스피드', 3)] });
    expect(await saveMarkOnly(deps, a.id, true)).toEqual({ ...a, inheritOnly: true });
    // 표시를 주지 않으면 지금 표시를 둔다
    expect(await saveMarkOnly(deps, a.id)).toEqual({ ...a, inheritOnly: true });
    expect(await get(a.id)).toEqual({ ...a, inheritOnly: true });
    // 그 사이 다른 곳이 채운 값을 화면의 옛 값으로 덮지 않는다
    await deps.individuals.put(a.id, { ...a, cardId: '100101' });
    expect(await saveMarkOnly(deps, a.id, false)).toEqual({ ...a, cardId: '100101' });
    expect(await saveMarkOnly(deps, 'gone', true)).toBeNull();
    expect(await deps.marks.get('gone')).toBeUndefined();
    // 표시와 고친 날만 다르면 내용은 같다
    expect(sameBody({ ...withInheritOnly(a, true), updatedAt: 'x' }, a)).toBe(true);
    for (const patch of [{ name: '나' }, { memo: 'x' }, { cardId: '1' }, { factors: [] }])
      expect(sameBody({ ...a, ...patch }, a)).toBe(false);
    // 통째로 저장할 때도 누르지 않은 표시는 저장된 것을 둔다
    await setInheritOnly(deps, a.id, true);
    expect(await saveIndividual(deps, { ...a, name: '다' }, { keepMark: true })).toMatchObject({
      name: '다',
      inheritOnly: true,
    });
    await saveIndividual(deps, { ...withInheritOnly(a, true), name: '나' });
    expect(await get(a.id)).toMatchObject({ name: '나', inheritOnly: true });
    expect((await get(a.id)).updatedAt > a.updatedAt).toBe(true);
  });

  it('개체 레코드와 설정에는 아무것도 더하지 않는다', async () => {
    const { deps, add } = await setup();
    const a = await add('가', { inheritOnly: true });
    expect(a.inheritOnly).toBe(true);
    expect(await deps.individuals.get(a.id)).toStrictEqual(withInheritOnly(a, false));
    expect(await deps.marks.list()).toEqual([{ id: a.id, value: { on: true } }]);
    await removeIndividual(deps, a.id);
    expect(await deps.marks.list()).toEqual([]);
  });

  it('임시 입력에 있는 같은 개체도 함께 바뀐다(이어서 저장해도 표시가 돌아가지 않게)', async () => {
    const { deps, add } = await setup();
    const [a, b] = [await add('가'), await add('나')];
    await saveDraft(deps, { ...a, memo: '고치는 중' });
    await setInheritOnly(deps, b.id, true);
    expect(await readDraft(deps)).toEqual({ ...a, memo: '고치는 중' });
    await setInheritOnly(deps, a.id, true);
    expect(await readDraft(deps)).toEqual({ ...a, memo: '고치는 중', inheritOnly: true });
    // 임시 입력에서 바꾼 표시는 저장할 때까지 개체의 것과 따로다
    await saveDraft(deps, { ...a, memo: '고치는 중' });
    expect(await readDraft(deps)).toEqual({ ...a, memo: '고치는 중' });
    expect(await readIndividual(deps, a.id)).toMatchObject({ inheritOnly: true });
    await clearDraft(deps);
    expect((await deps.marks.list()).map((e) => e.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('지운 개체는 되살리지 않는다', async () => {
    const { deps, add } = await setup();
    const a = await add('가');
    await setInheritOnly(deps, a.id, true);
    const [removed, tagged] = await Promise.all([
      removeIndividual(deps, a.id),
      setInheritOnly(deps, a.id, false),
    ]);
    expect([removed, tagged]).toEqual([true, false]);
    expect(await deps.individuals.list()).toEqual([]);
  });

  it('방금 등록한 개체에 표시했으면 사용자가 손댄 것이라, 도로 꺼도 되돌리거나 바꾸지 않는다', async () => {
    const { deps, get } = await setup();
    const add = async () =>
      (
        await addIndividualFromIntent(
          deps,
          { name: '가', factors: [{ name: '스피드', stars: 3 }], source: 'capture' },
          null,
        )
      ).individualId;
    const replace = (individualId: string) =>
      replaceAddedIndividual(
        deps,
        { individualId, factors: [{ name: '파워', stars: 1 }], source: 'capture' },
        null,
      );
    const id = await add();
    const before = await get(id);
    for (const on of [true, false]) {
      await setInheritOnly(deps, id, on);
      expect(await undoAddIndividual(deps, id)).toBe(false);
      expect(await replace(id)).toEqual({ status: 'kept' });
    }
    expect(await get(id)).toEqual(before);
    // 표시한 적이 없으면 전처럼 바꾸고 되돌린다
    const other = await add();
    expect(await replace(other)).toEqual({ status: 'replaced' });
    expect(await undoAddIndividual(deps, other)).toBe(true);
  });
});

describe('예전 저장값과 백업(v1)', () => {
  it('칸이 없는 개체와 설정을 그대로 읽고, 없는 칸을 만들지 않는다', async () => {
    const { deps, add } = await setup();
    const a = await add('가');
    expect(Object.keys(a)).not.toContain('inheritOnly');
    expect(FactorIndividual.parse(a)).toStrictEqual(a);
    expect(await deps.filters.get()).toEqual({ inheritOnly: false });
    expect(() => FactorIndividual.parse({ ...a, inheritOnly: 'yes' })).toThrow();
  });

  it('내보내고 복원하면 표시와 필터가 그대로고, 표시하지 않은 개체에는 칸이 생기지 않는다', async () => {
    const one = await setup();
    const [a, b] = [
      await one.add('가', { cardId: '100101' }),
      await one.add('나', { cardId: '100101' }),
    ];
    await setInheritOnly(one.deps, a.id, true);
    await one.deps.filters.set({ inheritOnly: true });
    const payload = await factorsBackupSlice(() => one.deps).export();
    expect(payload.version).toBe(1);

    const two = await setup();
    const slice = factorsBackupSlice(() => two.deps);
    await slice.validate!(payload);
    await slice.import(payload);
    expect(await two.get(a.id)).toStrictEqual({ ...a, inheritOnly: true });
    expect(await two.get(b.id)).toStrictEqual(b);
    expect(await two.deps.filters.get()).toEqual({ inheritOnly: true });
    // 백업에 없는 개체의 표시는 버리고, 형식이 틀리면 거부한다
    const data = payload.data as object;
    await slice.import({ ...payload, data: { ...data, inheritOnly: [a.id, 'gone'] } });
    expect((await two.deps.marks.list()).map((e) => e.id)).toEqual([a.id]);
    await expect(
      slice.validate!({ ...payload, data: { ...data, inheritOnly: 'all' } }),
    ).rejects.toThrow();
    expect((await slice.export()).data).toEqual(payload.data);
  });

  it('표시가 생기기 전 백업도 복원된다', async () => {
    const one = await setup();
    const a = await one.add('가');
    const payload = await factorsBackupSlice(() => one.deps).export();
    const { inheritOnly: _, filters: __, ...data } = payload.data as Record<string, unknown>;
    expect(JSON.stringify(data)).not.toContain('inheritOnly');
    const two = await setup();
    const b = await two.add('나', { inheritOnly: true });
    await two.deps.filters.set({ inheritOnly: true });
    await factorsBackupSlice(() => two.deps).import({ version: 1, data });
    expect(await two.get(a.id)).toStrictEqual(a);
    expect(await two.deps.marks.get(b.id)).toBeUndefined();
    expect(await two.deps.filters.get()).toEqual({ inheritOnly: false });
  });
});

describe('점수와 판정(FAC-12)', () => {
  const profile = {
    goal: { id: 'g', name: '', pace: '1', runnerCardId: null, target: { kind: 'custom' } },
    race: {
      ...{ ground: 1, distance: 1600, trackId: null, banned: [] },
      ...{ competitionId: 'c', status: 'confirmed' },
    },
    course: { distanceType: 'mile', trackName: null },
    skills: [],
    index: {},
    balance: [],
    statProfile: { weights: { speed: 1, stamina: 0, power: 0, guts: 0, wit: 0 } },
  } as unknown as GoalProfile;
  const criteria = {
    minSkills: 0,
    minHidden: 0,
    required: [{ name: '스피드', stars: 2 as const }],
  };

  it('표시를 켜도 점수, 판정, 통과 여부와 정렬이 같다', async () => {
    const { add } = await setup();
    const list = [
      await add('가', { complete: true, factors: [entry('r1', '스피드', 3)] }),
      await add('나', { complete: true, factors: [entry('r2', '마일', 2)] }),
      await add('다', { factors: [entry('r3', '스피드', 1)] }),
    ];
    const view = (xs: readonly FactorIndividual[]) =>
      sortScored(scoreAll(xs, catalog, profile, criteria), 'score').map((s) => [
        s.individual.id,
        s.evaluation,
        s.score,
      ]);
    const before = view(list);
    expect(before[0]![2]).toMatchObject({ score: expect.any(Number) });
    expect(new Set(before.map((x) => (x[1] as { status: string }).status)).size).toBeGreaterThan(1);
    expect(view(list.map((x) => withInheritOnly(x, true)))).toEqual(before);
    expect(view([list[0]!, withInheritOnly(list[1]!, true), list[2]!])).toEqual(before);
  });
});
