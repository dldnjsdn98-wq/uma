import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { OffsetModel } from '@uma/domain/kr-release';
import { backupSlices, getStorage, initRuntime, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage, exportBackup, importBackup } from '@uma/storage';
import shell from './index.ts';
import { krCalibrationStore } from './kr-calibration.ts';
import { krBaseModel } from './kr-model.ts';
import { krBasis, krCalibration, krDates } from './selectors.ts';

const model: OffsetModel = {
  anchors: [
    { jpDate: '2021-08-20', krDate: '2022-12-09', offsetDays: 476, support: 4 },
    { jpDate: '2025-06-27', krDate: '2026-10-16', offsetDays: 476, support: 100 },
  ],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2025-10-28', fittedTo: '2026-10-16' },
};
const platform = { kind: 'web', has: () => false } as unknown as Platform;
const store = persisted(krCalibrationStore);
const settle = () => new Promise((r) => setTimeout(r, 0));
let stop = () => {};

beforeAll(async () => {
  krBaseModel.value = model; // 네트워크 없이 기본 모델을 넣는다
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([shell]));
  await settle();
});
afterAll(() => stop());

// 일본 2025-09-01 예상: 기본 2026-12-21(476일)
const upcoming = { krDate: null, krEstimated: '2026-12-21', jpDate: '2025-09-01' };

describe('한국 서버 일정 보정', () => {
  it('보정이 없으면 빌드 예상일 그대로, 근거는 기본 모델', async () => {
    await store.set({ pairs: [] });
    expect(krCalibration.value).toBeNull();
    expect(krDates(upcoming)).toBe(upcoming);
    expect(krBasis(upcoming)).toBe('model');
  });

  it('보정 쌍을 저장하면 예상일과 근거가 바로 바뀐다', async () => {
    await store.set({ pairs: [{ jpDate: '2025-08-01', krDate: '2026-11-10', note: '픽업' }] });
    expect(krDates(upcoming).krEstimated).toBe('2026-12-11'); // 10일 빠른 격차
    expect(krBasis(upcoming)).toBe('user');
    // 확정일은 그대로
    const confirmed = { krDate: '2026-11-10', krEstimated: null, jpDate: '2025-07-22' };
    expect(krDates(confirmed)).toBe(confirmed);
  });

  it('보정은 설정 백업에 들어가고 복원된다', async () => {
    const { blob } = await exportBackup(backupSlices(), { only: ['shell'] });
    await store.set({ pairs: [] });
    expect(krCalibration.value).toBeNull();
    await importBackup(backupSlices(), blob);
    await store.reload();
    expect(store.value.value.pairs).toEqual([
      { jpDate: '2025-08-01', krDate: '2026-11-10', note: '픽업' },
    ]);
    expect(await getStorage().single(krCalibrationStore).get()).toEqual(store.value.value);
  });
});
