import { describe, expect, it } from 'vitest';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import { gimmickEditsStore } from './store.ts';

/** T18: 기믹 사용자 편집(GDE-04)이 ZIP 백업 왕복에 들어간다 */
describe('기믹 편집 백업', () => {
  it('내보내고 지운 뒤 가져오면 편집·사용자 기믹이 그대로 돌아온다', async () => {
    const storage = createStorage(createMemoryBackend());
    initRuntime({
      storage,
      platform: { has: () => false } as unknown as Parameters<typeof initRuntime>[0]['platform'],
    });
    const feature = (await import('./index.ts')).default;
    await storage.register(feature.storage!);
    const value = {
      edits: {
        'mujinto/a': {
          choices: [{ text: '가', hidden: false }],
          reason: '내 이유',
          memo: '메모',
          base: { choices: ['가'], reason: '이유' },
        },
      },
      added: [
        {
          id: 'u-1a2b',
          scenarioId: 'mujinto',
          name: '내 기믹',
          timing: { kind: 'turns' as const, from: 1, to: 2 },
          choices: [],
          reason: '',
          memo: '',
        },
      ],
    };
    const store = storage.single(gimmickEditsStore);
    await store.set(value);
    const slices = [feature.backup!];
    const { blob } = await exportBackup(slices, { only: ['guides'] });
    await store.set(gimmickEditsStore.defaults());
    const report = await importBackup(slices, new File([blob], 'b.zip'), { only: ['guides'] });
    expect(report.restored).toContain('guides');
    expect(await store.get()).toEqual(value);
  });
});
