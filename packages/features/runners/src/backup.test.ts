import { expect, it } from 'vitest';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import { runnersStore, type RunnersState } from './store.ts';

/** 완료 기준 5: 저장·백업·복원 뒤 값이 같다 */
it('내보내고 지운 뒤 가져오면 주자가 그대로 돌아온다', async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({
    storage,
    platform: { has: () => false } as unknown as Parameters<typeof initRuntime>[0]['platform'],
  });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  const value: RunnersState = {
    activeId: 'b',
    runners: [
      {
        id: 'a',
        name: '1월 선입',
        cardId: '109701',
        stats: { speed: 1600, stamina: 1000, power: 1200, guts: null, wit: 900 },
        aptitudes: { turf: 7, middle: 8 },
        skillIds: ['100971', '203781'],
        review: ['skill:203781'],
      },
      {
        id: 'b',
        name: '빈 주자',
        cardId: null,
        stats: { speed: null, stamina: null, power: null, guts: null, wit: null },
        aptitudes: {},
        skillIds: [],
        review: [],
      },
    ],
  };
  const store = storage.single(runnersStore);
  await store.set(value);
  expect(await store.get()).toEqual(value);
  const { blob } = await exportBackup([feature.backup!], { only: ['runners'] });
  await store.set(runnersStore.defaults());
  const report = await importBackup([feature.backup!], new File([blob], 'b.zip'), {
    only: ['runners'],
  });
  expect(report.restored).toContain('runners');
  expect(await store.get()).toEqual(value);
});
