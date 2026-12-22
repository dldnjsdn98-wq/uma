// @vitest-environment jsdom
/** 보관함을 처음 읽지 못했을 때(실행 환경이 준비되자마자 읽으므로 파일을 따로 둔다) */
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import ScreensPage from './ScreensPage.tsx';
import { folderImportStore, screensStore } from './store.ts';

it('첫 읽기가 실패하면 알리고 다시 시도할 수 있다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const backend = createMemoryBackend();
  const storage = createStorage(backend);
  await storage.register([screensStore, folderImportStore]);
  const entries = vi.spyOn(backend, 'entries').mockRejectedValue(new Error('실패'));
  const platform = { kind: 'web', has: () => false, files: {} };
  initRuntime({
    storage,
    platform: platform as unknown as Parameters<typeof initRuntime>[0]['platform'],
  });
  render(<ScreensPage />);
  await waitFor(() => expect(screen.getByText('보관함을 불러오지 못했어요')).toBeTruthy());

  // 다시 시도가 또 실패해도 같은 안내에 머문다
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(entries).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByText('보관함을 불러오지 못했어요')).toBeTruthy());

  entries.mockRestore();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(screen.getByText('보관한 사진이 없어요')).toBeTruthy());
});
