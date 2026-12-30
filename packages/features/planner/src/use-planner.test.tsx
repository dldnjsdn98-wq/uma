// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { signal } from '@preact/signals';
import { act, cleanup, renderHook } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type { PlannerData } from './data.ts';

/** 사용자 일정 보정 흉내: 켜면 모든 예상일이 지난 날이 된다 */
const calibration = signal<object | null>(null);
vi.mock('@uma/feature-shell/selectors', async (original) => ({
  ...(await original<object>()),
  krCalibration: calibration,
  krDates: (dates: object) => (calibration.value ? { ...dates, krEstimated: '2020-01-01' } : dates),
}));

const { default: planner } = await import('./index.ts');
const { plannerState } = await import('./actions.ts');
const { usePlannerCtx } = await import('./use-planner.ts');

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());
afterEach(cleanup);

it('화면을 연 뒤에 일정 보정이 읽히면 고를 수 있는 카드도 바뀐다(6-B2)', async () => {
  const cards = [{ id: '100101', characterId: '1001', dates: { krEstimated: '2099-01-01' } }];
  const data = {
    catalog: { cards, card: () => undefined },
    affinity: buildAffinityIndex({ items: [] }),
    inherited: [],
    skillName: (id: string) => id,
    factorEligible: () => false,
    version: 'v',
  } as unknown as PlannerData;
  const { result } = renderHook(() => usePlannerCtx(data, null));
  expect(result.current!.cards).toEqual([]);
  await act(() => void (calibration.value = {}));
  expect(result.current!.cards.map((c) => c.id)).toEqual(['100101']);
});
