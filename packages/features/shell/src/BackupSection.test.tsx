// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import {
  BACKUP_FOLDER_UNSET,
  createWebPlatform,
  type AppFolders,
  type Platform,
} from '@uma/platform';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import shell from './index.ts';
import { BackupSection } from './BackupSection.tsx';

let backup: string | null = null;
const paths = (): AppFolders => ({ data: '/d', backup, logs: '/d/logs', screenshots: null });
const folders = {
  get: vi.fn(async () => paths()),
  choose: vi.fn(async () => {
    backup = '/home/a/백업';
    return paths();
  }),
  open: vi.fn(async () => {}),
};
const backupFolder = {
  write: vi.fn(async () => {}),
  list: vi.fn(async () => {
    if (!backup) throw new Error(BACKUP_FOLDER_UNSET);
    return [];
  }),
  remove: vi.fn(async () => {}),
};
const web = createWebPlatform();
const platform = {
  ...web,
  kind: 'desktop',
  has: (c: string) => c === 'backupFolder' || web.has(c as never),
  folders,
  backupFolder,
} as unknown as Platform;
let stop = () => {};

beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([shell]));
});
afterAll(() => {
  cleanup();
  stop();
});

describe('설정 > 백업 > 백업 폴더(한 곳)', () => {
  it('폴더를 고르면 경로·열기가 보이고, 바꾸기로 다시 고른다', async () => {
    render(<BackupSection />);
    expect(await screen.findAllByText('백업 폴더')).toHaveLength(1);
    const choose = await screen.findByRole('button', { name: '폴더 선택' });
    expect(screen.queryByRole('button', { name: '열기' })).toBeNull();

    fireEvent.click(choose);
    expect(await screen.findByText('/home/a/백업')).toBeTruthy();
    expect(folders.choose).toHaveBeenCalledWith('backup');

    fireEvent.click(screen.getByRole('button', { name: '열기' }));
    await waitFor(() => expect(folders.open).toHaveBeenCalledWith('backup'));
    expect(screen.getByRole('button', { name: '바꾸기' })).toBeTruthy();
  });
});
