import { describe, expect, it } from 'vitest';
import {
  collectBackup,
  createMemoryBackend,
  createStorage,
  defineStore,
  restoreBackup,
  storeBackupSlice,
  type Storage,
} from '@uma/storage';
import { DEFAULT_CUSTOM, prefsStore, prefsV1Schema, type SkillPrefs } from './store.ts';

/** 옛 앱(v1)이 쓰던 정의: 전역 bookmarks·required */
const prefsStoreV1 = defineStore({
  name: 'skills.prefs',
  version: 1,
  schema: prefsV1Schema,
  defaults: () => ({
    raceId: null,
    pace: '2' as const,
    useCustom: false,
    custom: DEFAULT_CUSTOM,
    bookmarks: [],
    required: [],
  }),
});

const v1Value = {
  raceId: 'cm39',
  pace: '3' as const,
  useCustom: false,
  custom: DEFAULT_CUSTOM,
  bookmarks: ['200011', '200332'],
  required: ['201591'],
};

const slice = (st: Storage, stores: readonly unknown[]) =>
  storeBackupSlice(() => st, { id: 'skills', title: '스킬 도감', stores: stores as never });

/** ZIP에 쓰는 것처럼 JSON으로 직렬화했다가 되읽는다 */
const viaWire = (b: Awaited<ReturnType<typeof collectBackup>>) => {
  const w = JSON.parse(JSON.stringify({ manifest: b.manifest, payloads: [...b.payloads] })) as {
    manifest: typeof b.manifest;
    payloads: [string, never][];
  };
  return { manifest: w.manifest, payloads: new Map(w.payloads) };
};

describe('skills.prefs 저장 형식(SKL-03)', () => {
  it('v1 → v2: 전역 북마크·필수가 base로 옮겨지고 손실이 없다', async () => {
    const backend = createMemoryBackend();
    const oldApp = createStorage(backend);
    await oldApp.register([prefsStoreV1]);
    await oldApp.single(prefsStoreV1).set(v1Value);

    const newApp = createStorage(backend);
    await newApp.register([prefsStore]);
    expect(await newApp.single(prefsStore).get()).toEqual({
      raceId: 'cm39',
      pace: '3',
      useCustom: false,
      custom: DEFAULT_CUSTOM,
      base: { bookmarks: ['200011', '200332'], required: ['201591'] },
      byGoal: {},
    } satisfies SkillPrefs);
  });

  it('백업 왕복: v2를 백업했다가 복원하면 목표별 북마크까지 같다', async () => {
    const src = createStorage(createMemoryBackend());
    await src.register([prefsStore]);
    const value: SkillPrefs = {
      ...prefsStore.defaults(),
      base: { bookmarks: ['1'], required: ['2'] },
      byGoal: { g1: { bookmarks: ['3'] }, g2: { bookmarks: null } },
    };
    await src.single(prefsStore).set(value);
    const backup = viaWire(await collectBackup([slice(src, [prefsStore])]));

    const dst = createStorage(createMemoryBackend());
    await dst.register([prefsStore]);
    const report = await restoreBackup([slice(dst, [prefsStore])], backup);
    expect(report.restored).toContain('skills');
    expect(await dst.single(prefsStore).get()).toEqual(value);
  });

  it('옛 백업(v1)을 새 앱에 복원하면 v2로 올라간다', async () => {
    const old = createStorage(createMemoryBackend());
    await old.register([prefsStoreV1]);
    await old.single(prefsStoreV1).set(v1Value);
    const backup = viaWire(await collectBackup([slice(old, [prefsStoreV1])]));

    const dst = createStorage(createMemoryBackend());
    await dst.register([prefsStore]);
    await restoreBackup([slice(dst, [prefsStore])], backup);
    const got = await dst.single(prefsStore).get();
    expect(got.base).toEqual({ bookmarks: ['200011', '200332'], required: ['201591'] });
    expect(got.byGoal).toEqual({});
  });
});
