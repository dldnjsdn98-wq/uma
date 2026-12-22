// @vitest-environment jsdom
/** 실시간 가져오기 화면: 보관한 인자 보내기(저장소는 메모리) */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { getStorage, initRuntime, intents } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { LiveImport } from './LiveImport.tsx';
import { sendPending } from './live-state.ts';
import { liveStore } from './live-store.ts';
import { m } from './messages.ts';

type Runtime = Parameters<typeof initRuntime>[0];
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const click = (el: Element) => act(async () => void fireEvent.click(el));

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  const platform = { kind: 'web', has: () => false } as unknown as Runtime['platform'];
  initRuntime({ storage, platform });
  await storage.register([liveStore]);
  await storage.single(liveStore).set({
    threshold: 0.5,
    pendingFactors: [
      { id: 'p1', createdAt: '2026-12-22T00:00:00Z', factors: [{ name: '파워', stars: 2 }] },
    ],
  });
});
afterEach(cleanup);

describe('보관한 인자', () => {
  it('보내는 동안 보내기와 지우기를 막고, 같은 묶음을 두 번 보내지 않는다', async () => {
    let finish = (_ok: boolean) => {};
    const send = vi.fn(
      () =>
        new Promise<{ individualId: string }>((resolve, reject) => {
          finish = (ok) => (ok ? resolve({ individualId: 'i1' }) : reject(new Error('fail')));
        }),
    );
    const off = intents.register('test', { 'factors.addIndividual': send });
    render(<LiveImport />);
    await waitFor(() => expect(button(m.live.send)).toBeTruthy());

    await click(button(m.live.send));
    expect(button(m.live.send).disabled).toBe(true);
    expect(button(m.live.remove).disabled).toBe(true);
    // 화면이 막기 전에 들어온 두 번째 요청도 보내지 않는다
    expect(await sendPending('p1')).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);

    // 실패하면 다시 누를 수 있다
    await act(async () => finish(false));
    await waitFor(() => expect(button(m.live.send).disabled).toBe(false));
    expect(button(m.live.remove).disabled).toBe(false);

    await click(button(m.live.send));
    await act(async () => finish(true));
    await waitFor(() => expect(screen.queryByText(m.live.pending)).toBeNull());
    expect(send).toHaveBeenCalledTimes(2);
    expect((await getStorage().single(liveStore).get()).pendingFactors).toEqual([]);
    off();
  });
});
