// @vitest-environment jsdom
/** 백업 가져오기 확인 창: 복원하는 동안 닫거나 다시 시작할 수 없다(외부 리뷰 5-B3) */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Platform } from '@uma/platform';
import { initRuntime, startFeatures } from '@uma/runtime';
import type * as StorageModule from '@uma/storage';
import { createMemoryBackend, createStorage, exportBackup } from '@uma/storage';
import { backupSlices } from '@uma/runtime';
import { BackupSection } from './BackupSection.tsx';
import shell from './index.ts';

const restore = vi.hoisted(() => ({ finish: [] as (() => void)[] }));
vi.mock('@uma/storage', async (orig) => ({
  ...(await orig<typeof StorageModule>()),
  restoreBackup: () =>
    new Promise((resolve) =>
      restore.finish.push(() => resolve({ restored: ['shell'], unknown: [] })),
    ),
}));

let zip: Blob;
const open = vi.fn(async () => [zip]);
let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false, info: {}, files: { open } } as unknown as Platform,
  });
  ({ stop } = await startFeatures([shell]));
  zip = (await exportBackup(backupSlices())).blob;
});
beforeEach(() => void (restore.finish.length = 0));
afterEach(cleanup);
afterAll(() => stop());

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const dialog = () => screen.queryByRole('dialog', { name: '이 백업을 가져올까요?' });

async function startRestore() {
  render(<BackupSection />);
  await click(button('가져오기'));
  await waitFor(() => expect(dialog()).toBeTruthy());
  expect(button('닫기')).toBeTruthy();
  await click(button('백업으로 바꾸기'));
  expect(restore.finish).toHaveLength(1);
}

it('복원하는 동안에는 닫기·Esc·다시 누르기가 듣지 않고, 끝나면 닫힌다', async () => {
  await startRestore();
  await click(button('백업으로 바꾸기'));
  await act(async () => void fireEvent.keyDown(document, { key: 'Escape' }));
  expect(dialog()).toBeTruthy();
  expect(screen.queryByRole('button', { name: '닫기' })).toBeNull();
  expect(restore.finish).toHaveLength(1);
  await act(async () => restore.finish[0]!());
  await waitFor(() => expect(dialog()).toBeNull());
});

it('복원 중에 다른 화면에 다녀와도 다시 시작할 수 없다', async () => {
  await startRestore();
  cleanup();
  render(<BackupSection />);
  await waitFor(() => expect(dialog()).toBeTruthy());
  expect(button('백업으로 바꾸기').disabled).toBe(true);
  await click(button('백업으로 바꾸기'));
  expect(restore.finish).toHaveLength(1);
  await act(async () => restore.finish[0]!());
  await waitFor(() => expect(dialog()).toBeNull());
});
