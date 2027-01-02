import { describe, expect, it } from 'vitest';
import {
  createMediaStore,
  createMemoryBackend,
  createStorage,
  thumbDimensions,
  type ImageCodec,
  type StorageBackend,
} from '@uma/storage';
import { buildFactorCatalog } from '@uma/domain/factors';
import { FACTOR_LIMITS } from '@uma/schema/factors';
import { toIndividualSource } from '@uma/domain/lineage-search';
import {
  addIndividualFromIntent,
  attachReceiptComposite,
  clearDraft,
  entriesFromInput,
  factorsBackupSlice,
  newIndividual,
  reconcileFactors,
  removeIndividual,
  replaceAddedIndividual,
  saveDraft,
  saveIndividual,
  undoAddIndividual,
  type FactorDeps,
} from './actions.ts';
import { holdOpen, keepIndividualsUsed } from './in-use.ts';
import { linkRaising } from './raising.ts';
import { rerollsStore } from './reroll/store.ts';
import {
  draftStore,
  filtersStore,
  individualsStore,
  inheritOnlyStore,
  prefsStore,
  raisingsStore,
} from './store.ts';

const codec: ImageCodec = {
  async analyze(blob, spec) {
    const m = /^img:(\d+)x(\d+)/.exec(await blob.text());
    if (!m) throw new Error('not an image');
    const t = thumbDimensions(Number(m[1]), Number(m[2]), spec);
    return {
      width: Number(m[1]),
      height: Number(m[2]),
      thumb: new Blob([`t:${t.width}x${t.height}`], { type: 'image/webp' }),
    };
  },
};
const png = (name: string) => new Blob([`img:1080x2340:${name}`], { type: 'image/png' });

async function setup(backend: StorageBackend = createMemoryBackend()) {
  const storage = createStorage(backend);
  await storage.register([
    ...[individualsStore, inheritOnlyStore, raisingsStore, rerollsStore],
    ...[draftStore, prefsStore, filtersStore],
  ]);
  const media = createMediaStore(storage, { codec });
  const deps: FactorDeps = {
    individuals: storage.keyed(individualsStore),
    prefs: storage.single(prefsStore),
    filters: storage.single(filtersStore),
    draft: storage.single(draftStore),
    rerolls: storage.keyed(rerollsStore),
    raisings: storage.keyed(raisingsStore),
    marks: storage.keyed(inheritOnlyStore),
    media,
    now: () => new Date('2026-12-10T00:00:00Z'),
  };
  return { storage, media, deps };
}

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});

describe('개체 저장·삭제와 사진 참조', () => {
  it('저장하면 사진을 개체 소유로 잡고, 빠진 사진·삭제한 개체의 사진은 지운다', async () => {
    const { media, deps } = await setup();
    const a = await media.put(png('a'), { owner: 'screens:x' });
    const b = await media.put(png('b'), { owner: 'test:tmp' });
    const ind = await saveIndividual(deps, newIndividual(deps, { images: [a.id, b.id] }));
    await media.release(b.id, 'test:tmp');
    expect((await media.info(b.id))?.owners).toEqual([`factors:${ind.id}`]);
    // b를 빼고 저장 → b 삭제(다른 소유자 없음)
    await saveIndividual(deps, { ...ind, images: [a.id] });
    expect(await media.info(b.id)).toBeUndefined();
    // 개체 삭제 → a는 보관함 소유가 남아 있어 유지
    expect(await removeIndividual(deps, ind.id)).toBe(true);
    expect((await media.info(a.id))?.owners).toEqual(['screens:x']);
    expect(await deps.individuals.get(ind.id)).toBeFalsy();
  });

  it('잘못된 개체는 저장하지 않는다', async () => {
    const { deps } = await setup();
    await expect(saveIndividual(deps, newIndividual(deps, { name: '' }))).rejects.toThrow();
  });

  it('임시 입력은 factors:draft로 잡고, 지우면 놓는다', async () => {
    const { media, deps } = await setup();
    const a = await media.put(png('a'), { owner: 'test:tmp' });
    await saveDraft(deps, newIndividual(deps, { images: [a.id] }));
    await media.release(a.id, 'test:tmp');
    expect((await media.info(a.id))?.owners).toEqual(['factors:draft']);
    await clearDraft(deps);
    expect(await media.info(a.id)).toBeUndefined();
    expect((await deps.draft.get()).individual).toBeNull();
  });

  it('영수증 합성본은 보낸 개체의 임시 입력에만 붙인다', async () => {
    const { media, deps } = await setup();
    const a = await media.put(png('a'), { owner: 'test:tmp' });
    const comp = await media.put(png('comp'), { owner: 'receipts:w1' });
    const sent = newIndividual(deps, { images: [a.id] });
    await saveDraft(deps, sent, { receipts: true });
    // 같은 개체를 다시 임시 저장해도 표시는 남는다
    await saveDraft(deps, { ...sent, memo: '메모' });
    expect(await attachReceiptComposite(deps, comp.id, 1)).toBe('attached');
    const draft = (await deps.draft.get()).individual!;
    expect(draft.composite).toEqual({ mediaId: comp.id, sourceCount: 1 });
    expect((await media.info(comp.id))?.owners.sort()).toEqual(['factors:draft', 'receipts:w1']);
    expect(await attachReceiptComposite(deps, comp.id)).toBe('same');
    expect(await attachReceiptComposite(deps, 'nope')).toBe('missing');
  });

  it('보낸 뒤 다른 개체를 임시 저장했으면 합성본을 붙이지 않는다', async () => {
    const { media, deps } = await setup();
    const comp = await media.put(png('comp'), { owner: 'receipts:w1' });
    await saveDraft(deps, newIndividual(deps, { name: 'A' }), { receipts: true });
    const other = newIndividual(deps, { name: 'B' });
    await saveDraft(deps, other);
    expect((await deps.draft.get()).receiptsFor).toBeUndefined();
    expect(await attachReceiptComposite(deps, comp.id)).toBe('mismatch');
    expect((await deps.draft.get()).individual!.composite).toBeNull();
    expect((await media.info(comp.id))?.owners).toEqual(['receipts:w1']);
  });

  it('정리: 레코드 없는 인자 평가 참조만 놓는다', async () => {
    const { media, deps } = await setup();
    const a = await media.put(png('a'), { owner: 'factors:gone' });
    await media.retain(a.id, 'screens:x');
    const ind = await saveIndividual(deps, newIndividual(deps, { images: [a.id] }));
    expect(await reconcileFactors(deps)).toBe(1);
    expect((await media.info(a.id))?.owners.sort()).toEqual([`factors:${ind.id}`, 'screens:x']);
  });
  it.each([
    { slow: '레코드 쓰기', record: 6, list: 1 },
    { slow: '목록 읽기', record: 1, list: 8 },
  ])(
    '시작 정리와 겹쳐 저장해도 사진이 남는다(4-B3, $slow 느림)',
    async (speed) => {
      const turn = () =>
        new Promise<void>((done) => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => (port1.close(), done());
          port2.postMessage(null);
        });
      const wait = async (n: number) => {
        for (let i = 0; i < n; i++) await turn();
      };
      /** 저장소 호출마다 한 박자 쉬게 해 두 작업이 어디서든 갈마들게 한다 */
      const slowBackend = (): StorageBackend => {
        const b = createMemoryBackend();
        return {
          ...b,
          get: async (...a) => (await turn(), b.get(...a)),
          delete: async (...a) => (await turn(), b.delete(...a)),
          put: async (store, key, value) => {
            await wait(store.startsWith('factors.') ? speed.record : 1);
            return b.put(store, key, value);
          },
          entries: async (store) => (await wait(speed.list), b.entries(store)),
        };
      };
      const lost: string[] = [];
      for (let lead = -24; lead <= 40; lead += 2) {
        const { media, deps } = await setup(slowBackend());
        // 지난 실행에서 남은 임시 입력을 켜자마자 저장한다
        const old = await media.put(png('old'), { owner: 'factors:edit' });
        const draft = newIndividual(deps, { images: [old.id] });
        await saveDraft(deps, draft);
        await media.release(old.id, 'factors:edit');
        const ghost = await media.put(png('ghost'), { owner: 'factors:gone' });
        const saving = wait(Math.max(0, lead)).then(async () => {
          await saveIndividual(deps, draft);
          await clearDraft(deps);
        });
        await wait(Math.max(0, -lead));
        await Promise.all([saving, reconcileFactors(deps)]);
        if (!(await media.get(old.id))) lost.push(`개체 ${lead}`);
        expect(await media.info(ghost.id)).toBeUndefined();

        // 백업을 복원하는 동안에도 같다
        const slice = factorsBackupSlice(() => deps);
        const payload = await slice.export();
        const to = await setup(slowBackend());
        const restoring = wait(Math.max(0, lead)).then(() =>
          factorsBackupSlice(() => to.deps).import(payload),
        );
        await wait(Math.max(0, -lead));
        await Promise.all([restoring, reconcileFactors(to.deps)]);
        for (const { value } of await to.deps.individuals.list())
          for (const id of value.images) if (!(await to.media.get(id))) lost.push(`복원 ${lead}`);
      }
      expect(lost).toEqual([]);
    },
    30_000,
  );
  it('앱을 켜자마자 넣은 사진은 정리하지 않는다', async () => {
    const { media, deps } = await setup();
    const old = await media.put(png('old'), { owner: 'factors:edit' });
    const cleaning = reconcileFactors(deps, new Date(Date.now() + 1000).toISOString());
    await cleaning;
    expect(await media.info(old.id)).toBeFalsy();
    const fresh = await media.put(png('new'), { owner: 'factors:edit' });
    expect(await reconcileFactors(deps, '2000-01-01T00:00:00.000Z')).toBe(0);
    expect((await media.info(fresh.id))?.owners).toEqual(['factors:edit']);
  });
});

describe('factors.addIndividual', () => {
  it('확인 전 개체를 만들고 사진을 잡는다', async () => {
    const { media, deps } = await setup();
    const a = await media.put(png('a'), { owner: 'screens:x' });
    const { individualId } = await addIndividualFromIntent(
      deps,
      {
        images: [a.id, a.id],
        source: 'capture',
        factors: [
          { name: '스피드', stars: 3, colorCategory: 'stat' },
          { name: '  ' },
          { bad: 1 } as never,
        ],
      },
      catalog,
    );
    const ind = (await deps.individuals.get(individualId))!;
    expect(ind).toMatchObject({
      source: 'capture',
      images: [a.id],
      complete: false,
      name: '가져온 개체',
    });
    expect(ind.factors).toHaveLength(1);
    expect(ind.factors[0]).toMatchObject({
      name: '스피드',
      stars: 3,
      reviewed: false,
      origin: 'intent',
      colorCategory: 'stat',
      nameMethod: 'exact',
    });
    expect((await media.info(a.id))?.owners).toContain(`factors:${individualId}`);
  });
  it('육성 카드를 받으면 개체에 적고, 이름이 없으면 카드 이름으로 짓는다(D347)', async () => {
    const { deps } = await setup();
    const add = async (
      p: { cardId?: string; name?: string },
      cardName: string | null = '[꿈] 말',
    ) =>
      deps.individuals.get(
        (await addIndividualFromIntent(deps, { source: 'capture', ...p }, catalog, cardName))
          .individualId,
      );
    expect(await add({ cardId: '100101' })).toMatchObject({ cardId: '100101', name: '[꿈] 말' });
    // 같은 우마무스메의 다른 개체와 섞이지 않게 번호를 붙인다
    expect(await add({ cardId: '100101' })).toMatchObject({ name: '[꿈] 말 2' });
    expect(await add({ cardId: '100101', name: '내 이름' })).toMatchObject({ name: '내 이름' });
    expect(await add({ cardId: '100101' }, null)).toMatchObject({ name: '가져온 개체' });
    // 틀린 카드 id 때문에 인자까지 잃지 않는다
    expect(await add({ cardId: '모름' }, null)).toMatchObject({ cardId: null });
    expect(await add({}, null)).toMatchObject({ cardId: null });
  });
  it('가져온 개체가 육성 카드를 알면 가계도 후보가 된다(D347)', async () => {
    const { deps } = await setup();
    const { individualId } = await addIndividualFromIntent(
      deps,
      { source: 'capture', cardId: '100101', factors: [{ name: '잔디', stars: 2 }] },
      catalog,
    );
    const ind = (await deps.individuals.get(individualId))!;
    expect(toIndividualSource(ind, catalog)).toMatchObject({ cardId: '100101' });
  });
  it('보낸 쪽에서 사용자가 확인한 줄만, 본 이름 그대로일 때 확인으로 둔다', async () => {
    const { deps } = await setup();
    const { individualId } = await addIndividualFromIntent(
      deps,
      {
        source: 'capture',
        factors: [
          { name: '스피드', stars: 3, confirmed: true },
          { name: '파워', stars: 2 },
          { name: '근성', confirmed: true },
          // 사전 이름으로 고치면 사용자가 본 이름이 아니다
          { name: '스태미너', stars: 1, confirmed: true },
          { name: '지능', stars: 1, confirmed: 'yes' } as never,
          { name: '사전에 없는 인자', stars: 1, confirmed: true },
        ],
      },
      catalog,
    );
    const ind = (await deps.individuals.get(individualId))!;
    expect(ind.factors.map((f) => [f.name, f.reviewed])).toEqual([
      ['스피드', true],
      ['파워', false],
      ['근성', false],
      ['스태미나', false],
      ['지능', false],
      ['사전에 없는 인자', true],
    ]);
    expect(ind.complete).toBe(false);
  });
  it('없는 사진은 거부', async () => {
    const { deps } = await setup();
    await expect(
      addIndividualFromIntent(deps, { images: ['nope'], source: 'x' }, null),
    ).rejects.toThrow();
  });
  it('모르는 색 후보·범위 밖 일치도는 그 필드만 버린다', () => {
    const rows = entriesFromInput(
      [{ name: '파워', stars: 2, colorCategory: 'white', confidence: 500 }],
      'capture',
      null,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.colorCategory).toBeUndefined();
    expect(rows[0]!.confidence).toBeUndefined();
  });
  it('입력 정리: 별 없음 허용, 잘못된 별은 버림', () => {
    const rows = entriesFromInput([{ name: '파워' }, { name: '근성', stars: 5 }], 'training', null);
    expect(rows.map((r) => [r.name, r.stars])).toEqual([['파워', null]]);
  });
});

describe('백업', () => {
  it('내보내고 복원하면 개체·기준·사진이 돌아온다', async () => {
    const one = await setup();
    const a = await one.media.put(png('a'), { owner: 'test:tmp' });
    const c = await one.media.put(png('c'), { owner: 'test:tmp' });
    const ind = await saveIndividual(
      one.deps,
      newIndividual(one.deps, {
        name: 'A',
        images: [a.id],
        composite: { mediaId: c.id, sourceCount: 1 },
      }),
    );
    await one.deps.prefs.set({ ...(await one.deps.prefs.get()), sort: 'name' });
    const payload = await factorsBackupSlice(() => one.deps).export();

    const two = await setup();
    const slice = factorsBackupSlice(() => two.deps);
    await slice.validate!(payload);
    await slice.import(payload);
    const back = (await two.deps.individuals.get(ind.id))!;
    expect(back).toMatchObject({ name: 'A', images: [a.id], composite: { mediaId: c.id } });
    expect((await two.media.info(a.id))?.owners).toEqual([`factors:${ind.id}`]);
    expect((await two.deps.prefs.get()).sort).toBe('name');
  });
  it('사진 경로가 빠진 백업은 거부', async () => {
    const one = await setup();
    const a = await one.media.put(png('a'), { owner: 't:t' });
    await saveIndividual(one.deps, newIndividual(one.deps, { images: [a.id] }));
    const payload = await factorsBackupSlice(() => one.deps).export();
    await expect(
      factorsBackupSlice(() => one.deps).validate!({ ...payload, media: [] }),
    ).rejects.toThrow();
  });
});

describe('현행 JSON 가져오기', async () => {
  const { importLegacyBackup, legacyFactor } = await import('./legacy-import.ts');
  it('새 id로 기존 뒤에 더하고 기준을 덮어쓴다, 사진 복원', async () => {
    const { media, deps } = await setup();
    await saveIndividual(deps, newIndividual(deps, { name: '기존' }));
    const png64 = btoa('img:1080x2340:x');
    const n = await importLegacyBackup(deps, {
      kind: 'factor-evaluation-backup',
      version: 1,
      model: {
        criteria: {
          minSkills: 3,
          minHidden: 1,
          required: [
            { name: '스피드', stars: 2 },
            { name: '', stars: 1 },
          ],
        },
        individuals: [
          {
            id: 'old',
            name: '개체 1',
            complete: true,
            imageSettings: { crop: { top: 46, bottom: 19, left: 18, right: 6 }, columns: 2 },
            factors: [
              {
                name: '스피드',
                stars: 3,
                reviewed: true,
                category: '청인자',
                origin: 'ocr',
                sources: ['사진 1 · 1열'],
              },
              { name: '파워', stars: 9, reviewed: true, colorCategory: '청인자' },
              { name: '' },
            ],
          },
        ],
      },
      media: [
        { id: 'old', files: [{ name: 'a.png', type: 'image/png', data: png64 }], composite: null },
      ],
    });
    expect(n).toBe(1);
    const all = (await deps.individuals.list()).map((e) => e.value);
    expect(all).toHaveLength(2);
    const imp = all.find((i) => i.name === '개체 1')!;
    expect(imp.id).not.toBe('old');
    expect(
      imp.factors.map((f) => [f.name, f.stars, f.reviewed, f.category ?? f.colorCategory]),
    ).toEqual([
      ['스피드', 3, true, 'stat'],
      ['파워', null, false, 'stat'],
    ]);
    expect(imp.images).toHaveLength(1);
    expect((await media.info(imp.images[0]!))?.owners).toEqual([`factors:${imp.id}`]);
    expect((await deps.prefs.get()).criteria).toEqual({
      minSkills: 3,
      minHidden: 1,
      required: [{ name: '스피드', stars: 2 }],
    });
  });
  it('다른 형식은 거부', async () => {
    const { deps } = await setup();
    await expect(importLegacyBackup(deps, { kind: 'x' } as never)).rejects.toThrow();
    expect(legacyFactor({ name: '  ' })).toBeNull();
  });
});

describe('등록한 개체 되돌리기와 바꾸기', () => {
  const raising = (over: object = {}) => ({
    scenario: null,
    trainee: null,
    supports: [null, null, null, null, null, null],
    parents: [null, null],
    hintSkillIds: [],
    source: 'training',
    ...over,
  });
  /** 저장할 때마다 시각이 흐른다 */
  async function world() {
    const w = await setup();
    let t = Date.parse('2026-12-27T00:00:00Z');
    w.deps.now = () => new Date((t += 1000));
    const add = async (images: string[] = []) =>
      (
        await addIndividualFromIntent(
          w.deps,
          { source: 'capture', images, factors: [{ name: '스피드', stars: 3 }] },
          catalog,
        )
      ).individualId;
    const undo = (id: string) => undoAddIndividual(w.deps, id);
    const has = async (id: string) => !!(await w.deps.individuals.get(id));
    return { ...w, add, undo, has };
  }

  const replace = (
    deps: FactorDeps,
    individualId: string,
    names: string[],
    over: { name?: string; cardId?: string } = {},
    cardName: string | null = null,
  ) =>
    replaceAddedIndividual(
      deps,
      {
        individualId,
        source: 'capture',
        factors: names.map((name) => ({ name, stars: 3 as const, confirmed: true })),
        ...over,
      },
      catalog,
      cardName,
    ).then((r) => r.status);

  it('개체 200개에서도 같은 id에 덮어쓰고, 비교 목록과 사진이 남는다(D453, D454)', async () => {
    const { media, deps, add, undo } = await world();
    for (let i = 1; i < FACTOR_LIMITS.individuals; i++) {
      const x = newIndividual(deps, { name: `${i}` });
      await deps.individuals.put(x.id, x);
    }
    const a = await media.put(png('a'), { owner: 'screens:x' });
    const id = await add([a.id]);
    await deps.prefs.set({ ...(await deps.prefs.get()), compare: [id] });
    expect(await replace(deps, id, ['스피드', '파워'])).toBe('replaced');
    expect(await deps.individuals.list()).toHaveLength(FACTOR_LIMITS.individuals);
    const now = (await deps.individuals.get(id))!;
    expect(now.factors.map((f) => [f.name, f.reviewed])).toEqual([
      ['스피드', true],
      ['파워', true],
    ]);
    expect([now.name, now.images, now.complete]).toEqual(['가져온 개체', [a.id], false]);
    expect((await media.info(a.id))?.owners).toContain(`factors:${id}`);
    expect((await deps.prefs.get()).compare).toEqual([id]);
    // 바꾼 뒤에도 손대지 않았으면 다시 바꾸고 되돌릴 수 있다
    expect(await replace(deps, id, ['스피드'])).toBe('replaced');
    expect(await undo(id)).toBe(true);
  });

  it('이름은 그대로 두고, 카드를 이제 알았으면 그 이름으로, 이름을 보내면 그 이름과 카드로 바꾼다', async () => {
    const { deps, add } = await world();
    const [id, other] = [await add(), await add()];
    await deps.individuals.put(other, {
      ...(await deps.individuals.get(other))!,
      name: '골드 쉽',
    });
    const now = async () => {
      const x = (await deps.individuals.get(id))!;
      return [x.name, x.cardId];
    };
    await replace(deps, id, ['스피드'], { cardId: '100701' }, '골드 쉽');
    expect(await now()).toEqual(['골드 쉽 2', '100701']);
    await replace(deps, id, ['스피드'], { cardId: '100701' }, '골드 쉽');
    expect(await now()).toEqual(['골드 쉽 2', '100701']);
    await replace(deps, id, ['스피드'], { name: '가져온 개체' });
    expect(await now()).toEqual(['가져온 개체', null]);
  });

  it('고쳤거나 연결했거나 쓰고 있으면 바꾸지 않고, 지운 개체는 되살리지 않는다', async () => {
    const { deps, add, has } = await world();
    const [saved, kid, mom, opened, gone] = await Promise.all([add(), add(), add(), add(), add()]);
    await saveIndividual(deps, (await deps.individuals.get(saved!))!);
    await linkRaising(deps, { individualId: kid!, raising: raising({ parents: [mom!, null] }) });
    const close = holdOpen(opened!);
    for (const id of [saved, kid, mom, opened]) {
      const before = await deps.individuals.get(id!);
      expect(await replace(deps, id!, ['파워'])).toBe('kept');
      expect(await deps.individuals.get(id!)).toEqual(before);
    }
    close();
    expect(await replace(deps, opened!, ['파워'])).toBe('replaced');
    await removeIndividual(deps, gone!);
    expect(await replace(deps, gone!, ['파워'])).toBe('missing');
    expect(await has(gone!)).toBe(false);
  });

  it('방금 등록한 개체를 지우고 사진은 보낸 쪽 것을 남긴다. 이미 없으면 true', async () => {
    const { media, deps, add, undo, has } = await world();
    const a = await media.put(png('a'), { owner: 'screens:x' });
    const [id, other] = [await add([a.id]), await add()];
    await deps.prefs.set({ ...(await deps.prefs.get()), compare: [id, other] });
    expect(await undo(id)).toBe(true);
    expect([await has(id), await has(other)]).toEqual([false, true]);
    expect((await media.info(a.id))?.owners).toEqual(['screens:x']);
    expect((await deps.prefs.get()).compare).toEqual([other]);
    expect(await undo(id)).toBe(true);
  });

  it('저장한 개체와 직접 등록한 개체는 지우지 않는다', async () => {
    const { deps, add, undo, has } = await world();
    const id = await add();
    await saveIndividual(deps, (await deps.individuals.get(id))!);
    const at = '2026-12-27T00:00:00.000Z';
    const mine = newIndividual(deps, { createdAt: at, source: 'capture' });
    deps.now = () => new Date(at);
    await saveIndividual(deps, mine);
    for (const x of [id, mine.id]) expect([await undo(x), await has(x)]).toEqual([false, true]);
  });

  it('키운 정보가 연결됐거나 다른 개체의 부모면 지우지 않는다. 동시에 연결해도 어긋나지 않는다', async () => {
    const { deps, add, undo, has } = await world();
    const [kid, mom] = [await add(), await add()];
    const link = linkRaising(deps, {
      individualId: kid,
      raising: raising({ parents: [mom, null] }),
    });
    expect(await Promise.all([undo(kid), undo(mom)])).toEqual([false, false]);
    await link;
    expect([await has(kid), await has(mom)]).toEqual([true, true]);

    // 되돌리기가 먼저면 연결이 실패하고 주인 없는 키운 정보가 남지 않는다
    const gone = await add();
    const [removed, late] = await Promise.allSettled([
      undo(gone),
      linkRaising(deps, { individualId: gone, raising: raising() }),
    ]);
    expect(removed).toMatchObject({ value: true });
    expect(late.status).toBe('rejected');
    expect(await deps.raisings.get(gone)).toBeUndefined();
  });

  it('임시 입력이 저장된 것과 같으면 손대지 않은 것으로 보고, 지우거나 바꿀 때 함께 비운다(D479)', async () => {
    const { media, deps, add, undo } = await world();
    const a = await media.put(png('a'), { owner: 'screens:x' });
    const draftOf = async () => (await deps.draft.get()).individual;
    const same = async (id: string) => saveDraft(deps, (await deps.individuals.get(id))!);
    const id = await add([a.id]);
    await same(id);
    expect(await replace(deps, id, ['파워'])).toBe('replaced');
    expect(await draftOf()).toBeNull();
    await same(id);
    // 임시 입력을 열어 두었거나 영수증을 기다리면 쓰는 중이다
    const close = holdOpen('draft');
    expect(await undo(id)).toBe(false);
    close();
    await saveDraft(deps, (await deps.individuals.get(id))!, { receipts: true });
    expect(await undo(id)).toBe(false);
    await clearDraft(deps);
    await same(id);
    expect(await undo(id)).toBe(true);
    expect(await draftOf()).toBeNull();
    expect((await media.info(a.id))?.owners).toEqual(['screens:x']);
    // 다른 개체의 임시 입력은 그대로 둔다
    const [x, y] = [await add(), await add()];
    await same(y);
    expect(await undo(x)).toBe(true);
    expect((await draftOf())?.id).toBe(y);
  });

  it('편집기·임시 입력에 있거나 다른 기능이 쓰면 지우지 않고, 놓으면 지운다', async () => {
    const { deps, add, undo } = await world();
    const id = await add();
    const close = [holdOpen(id), holdOpen(id)];
    close[0]!();
    expect(await undo(id)).toBe(false);
    close[1]!();
    await saveDraft(deps, { ...(await deps.individuals.get(id))!, memo: '고침' });
    expect(await undo(id)).toBe(false);
    await clearDraft(deps);
    const off = keepIndividualsUsed(async (x) => x === id);
    expect(await undo(id)).toBe(false);
    off();
    const broken = keepIndividualsUsed(() => Promise.reject(new Error('못 읽음')));
    expect(await undo(id)).toBe(false);
    broken();
    expect(await undo(id)).toBe(true);
  });
});
