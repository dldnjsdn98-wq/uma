import { describe, expect, it } from 'vitest';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import type { MyEvent } from '@uma/domain/training';
import { myEventSchema, myEventsStore } from './store.ts';

const ev: MyEvent = {
  id: 'myev-1',
  title: '무인도 프로젝트, 시동!',
  choices: [
    { label: '힘차게 간다', result: '「외장 탱크」의 힌트 Lv이 1 올랐다' },
    { label: '천천히 간다', result: null },
  ],
  scenarioId: 'mujinto',
  owner: { kind: 'scenario', id: null },
  trainee: '100101',
  picked: 0,
  memo: '',
  savedAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};

/** TRN-10: 내 이벤트 기록 스토어(training.myEvents, v1) */
describe('내 이벤트 기록 저장', () => {
  it('형식: 글자만(화면 원본 없음), 알 수 없는 칸·너무 긴 글자는 거부', () => {
    expect(myEventSchema.parse(ev)).toEqual(ev);
    expect(() => myEventSchema.parse({ ...ev, image: 'data:image/png;base64,AAAA' })).toThrow();
    expect(() => myEventSchema.parse({ ...ev, title: '' })).toThrow();
    expect(() => myEventSchema.parse({ ...ev, picked: 9 })).toThrow();
  });

  it('새 스토어 v1: 처음 등록하면 비어 있고 버전이 1', async () => {
    const backend = createMemoryBackend();
    const storage = createStorage(backend);
    await storage.register([myEventsStore]);
    expect(await storage.keyed(myEventsStore).list()).toEqual([]);
    expect(await backend.getVersion('training.myEvents')).toBe(1);
  });

  it('ZIP 백업 왕복: 내보내고 지운 뒤 가져오면 그대로', async () => {
    const storage = createStorage(createMemoryBackend());
    initRuntime({
      storage,
      platform: { has: () => false } as unknown as Parameters<typeof initRuntime>[0]['platform'],
    });
    const feature = (await import('./index.ts')).default;
    await storage.register(feature.storage!);
    const store = storage.keyed(myEventsStore);
    await store.put(ev.id, ev);
    const slices = [feature.backup!];
    const { blob } = await exportBackup(slices, { only: ['training'] });
    await store.clear();
    expect(await store.list()).toEqual([]);
    const report = await importBackup(slices, new File([blob], 'b.zip'), { only: ['training'] });
    expect(report.restored).toContain('training');
    expect(await store.get(ev.id)).toEqual(ev);
  });
});
