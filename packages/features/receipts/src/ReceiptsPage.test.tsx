// @vitest-environment jsdom
/** 영수증 화면의 동작(저장소는 메모리, 이미지 해석·비전 Worker는 흉내) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { getStorage, initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage, mediaOf } from '@uma/storage';
import { setCrop, setCut, setMode } from './actions.ts';
import ReceiptsPage from './ReceiptsPage.tsx';
import { activeWork, deps, openWithImages, works } from './state.ts';
import { stateStore, worksStore } from './store.ts';

// jsdom의 Blob은 structuredClone(메모리 저장소의 복사)을 거치면 Blob이 아니게 된다: node 것을 쓴다
await vi.hoisted(async () => {
  const node = 'node:buffer';
  const { Blob, File } = (await import(node)) as typeof globalThis;
  Object.assign(globalThis, { Blob, File });
});

const { stitch } = vi.hoisted(() => ({ stitch: vi.fn<() => Promise<unknown>>() }));
vi.mock('@uma/workers/vision', () => ({ visionWorker: () => ({ call: stitch }) }));

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];

const step = (fn: () => unknown) => act(async () => void (await fn()));
const button = (name: string) => screen.getByRole('button', { name });
const status = () => document.querySelector('.receipts-status')!.textContent;
const FAILED = '충분한 공통 내용을 찾지 못했습니다.';

/** 다른 기능이 사진 두 장을 넘겨 새 작업을 연다 */
async function openShots(name: string): Promise<string> {
  const media = mediaOf(getStorage());
  const ids: string[] = [];
  for (const i of [1, 2]) {
    const shot = new File([`${name}-${i}`], `${name}-${i}.png`, { type: 'image/png' });
    ids.push((await media.put(shot, { owner: `test:${name}` })).id);
  }
  const before = new Set(works.value.map((w) => w.id));
  await openWithImages(ids, '/screens');
  await waitFor(() => expect(activeWork.value && before.has(activeWork.value.id)).toBe(false));
  return activeWork.value!.id;
}

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  await storage.register([worksStore, stateStore]);
  initRuntime({ storage, platform });
});
beforeEach(() => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 540, height: 1170, close() {} }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({
        drawImage() {},
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      });
      convertToBlob = async () => new Blob(['thumb'], { type: 'image/webp' });
    },
  );
  URL.createObjectURL = vi.fn(() => 'blob:t');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('합치기 실패 표시', () => {
  it('합치는 중에 다른 작업이 열리면 실패는 원래 작업에서만 보인다', async () => {
    const a = await openShots('a');
    let finish!: (r: unknown) => void;
    stitch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await step(() => render(<ReceiptsPage />));
    await step(() => fireEvent.click(button('합치기')));
    await waitFor(() => expect(stitch).toHaveBeenCalled());

    let b = '';
    await step(async () => (b = await openShots('b')));
    await step(() => finish({ ok: false, code: 'no-overlap', images: [0, 1] }));
    await waitFor(() => expect(button('합치기')).toBeTruthy());
    expect(activeWork.value!.id).toBe(b);
    expect(status()).not.toContain(FAILED);

    // 원래 작업으로 돌아가면 사유와 사진 번호가 보인다
    const select = screen.getByRole('combobox', { name: '작업' });
    await step(() => fireEvent.change(select, { target: { value: a } }));
    await waitFor(() => expect(activeWork.value!.id).toBe(a));
    expect(status()).toBe(`${FAILED} 확인할 사진: 1 → 2`);

    // 입력을 고치면 지난 실패를 지운다
    await step(() => fireEvent.click(button('뒤로 1')));
    await waitFor(() => expect(status()).not.toContain(FAILED));
  });

  it('화면을 닫은 사이 입력이 바뀌면 지난 실패를 보이지 않는다', async () => {
    const id = await openShots('closed');
    stitch.mockResolvedValue({ ok: false, code: 'no-overlap', images: [0, 1] });
    await step(() => render(<ReceiptsPage />));
    await step(() => fireEvent.click(button('합치기')));
    await waitFor(() => expect(status()).toContain(FAILED));
    cleanup();
    await setCrop(deps(), id, activeWork.value!.value.entries[0]!.mediaId, { top: 5 });
    await waitFor(() => expect(activeWork.value!.value.entries[0]!.crop.top).toBe(5));
    await step(() => render(<ReceiptsPage />));
    expect(status()).not.toContain(FAILED);
  });
});

describe('이음매 보정 −/+', () => {
  it('저장이 끝나기 전에 연달아 눌러도 누른 만큼 바뀐다', async () => {
    const id = await openShots('seam');
    await setMode(deps(), id, 'manual');
    await setCut(deps(), id, 0, 500);
    await step(() => render(<ReceiptsPage />));
    const cut = async () => (await deps().works.get(id))!.cuts[0];
    await waitFor(() => expect(screen.getByDisplayValue('500')).toBeTruthy());
    const [more, less] = [button('겹침 늘리기'), button('겹침 줄이기')];
    await step(() => {
      for (let i = 0; i < 3; i++) fireEvent.click(more);
    });
    await waitFor(async () => expect(await cut()).toBe(503));
    await step(() => {
      for (let i = 0; i < 2; i++) fireEvent.click(less);
    });
    await waitFor(async () => expect(await cut()).toBe(501));
  });
});
