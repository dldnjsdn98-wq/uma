import { computed, effect } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const load = vi.fn();
vi.mock('@uma/data', () => ({
  createDataClient: () => ({ load, guides: vi.fn() }),
  fetchFromBaseUrl: () => () => Promise.reject(new Error('unused')),
}));

describe('selector용 지연 로드', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('retryDelay: 2초부터 두 배, 최대 1분', async () => {
    const { retryDelay } = await import('./data.ts');
    expect([1, 2, 3, 6, 20].map(retryDelay)).toEqual([2000, 4000, 8000, 60000, 60000]);
  });

  it('첫 로드가 실패하면 잠시 뒤 다시 읽어 값을 채운다', async () => {
    const { gimmicksLoaded, requestGimmicks } = await import('./data.ts');
    load.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ items: [] });
    const view = computed(() => {
      const v = gimmicksLoaded.value;
      if (!v) requestGimmicks();
      return v;
    });
    const stop = effect(() => void view.value);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(view.value).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(view.value).toEqual([]);
    stop();
  });
});
