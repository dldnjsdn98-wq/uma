/** 비전 Worker의 실제 처리기를 같은 스레드에서 돌린다. OpenCV와 대조기만 가짜다 */
import { expect, it, vi } from 'vitest';
import type * as Vision from '@uma/vision';
import { AbortError, type FeatureMatcher } from '@uma/vision';
import { createWorkerClient } from './client.ts';
import type { WorkerLike } from './protocol.ts';
import type { VisionApi } from './vision-api.ts';

/** 취소할 때까지 끝나지 않는 대조 */
const matching = { running: 0 };
const endless: FeatureMatcher = {
  async match(_image, _templates, opts) {
    matching.running++;
    try {
      for (;;) {
        await new Promise((r) => setTimeout(r, 2));
        if (opts?.signal?.aborted) throw new AbortError();
      }
    } finally {
      matching.running--;
    }
  },
  dispose() {},
};
vi.mock('@techstark/opencv-js', () => ({ default: {} }));
vi.mock('@uma/vision', async (original) => ({
  ...(await original<typeof Vision>()),
  resolveOpenCv: async () => ({ cv: {} }),
  createPhotoMatcher: () => endless,
  createPooledOrbMatcher: () => endless,
}));
vi.mock('./templates.ts', () => ({
  createTemplateLoader: () => ({ load: async () => ({ templates: [], downloaded: false }) }),
}));

it('실시간 대조를 취소하면 대조가 멈추고 Worker는 살아 있다(D426)', async () => {
  type Listener = (e: { data: unknown }) => void;
  const [toMain, toWorker] = [new Set<Listener>(), new Set<Listener>()];
  let alive = true;
  const deliver = (set: Set<Listener>, data: unknown) =>
    setTimeout(() => alive && set.forEach((fn) => fn({ data })), 0);
  vi.stubGlobal('self', {
    postMessage: (m: unknown) => deliver(toMain, m),
    addEventListener: (_t: string, fn: Listener) => toWorker.add(fn),
  });
  await import('./vision.worker.ts');
  const client = createWorkerClient<VisionApi>(
    () =>
      ({
        postMessage: (m: unknown) => deliver(toWorker, m),
        addEventListener: (t: string, fn: Listener) => t === 'message' && toMain.add(fn),
        terminate: () => {
          alive = false;
        },
      }) as unknown as WorkerLike,
    { hardCancelMs: 100 },
  );
  const ingest = () => {
    const [width, height] = [90, 160];
    const pixels = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
    return client.call('frameIngest', { pixels, profiles: [] });
  };
  const { id } = await ingest();
  const ac = new AbortController();
  const rect = { x: 0, y: 0, width: 90, height: 160 };
  const match = client.call(
    'frameMatch',
    { id, rect, kind: 'cards', assetBase: '' },
    { signal: ac.signal },
  );
  match.catch(() => undefined);
  await vi.waitFor(() => expect(matching.running).toBe(1));
  ac.abort();
  await expect(match).rejects.toMatchObject({ code: 'aborted' });
  await new Promise((r) => setTimeout(r, 200));
  expect(alive).toBe(true);
  expect(matching.running).toBe(0);
  expect((await ingest()).id).not.toBe(id);
});
