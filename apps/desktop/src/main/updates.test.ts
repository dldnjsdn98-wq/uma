import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { UpdateStatus } from '@uma/platform';
import {
  createUpdateService,
  isNoReleaseError,
  updateErrorMessage,
  type UpdaterLike,
} from './updates.ts';

class FakeUpdater extends EventEmitter implements UpdaterLike {
  channel: string | null = null;
  allowPrerelease = false;
  allowDowngrade = true;
  autoDownload = false;
  autoInstallOnAppQuit = false;
  checkForUpdates = vi.fn(async () => {
    this.emit('checking-for-update');
    return null;
  });
  quitAndInstall = vi.fn();
}

const log = { dir: '', write: vi.fn() };

function setup(channel: 'stable' | 'beta' = 'stable') {
  const updater = new FakeUpdater();
  const seen: UpdateStatus[] = [];
  const svc = createUpdateService({ updater, channel, log, onStatus: (s) => seen.push(s) });
  return { updater, svc, seen };
}

describe('자동 업데이트', () => {
  it('설치본이 아니면 unsupported, 아무것도 하지 않는다', async () => {
    const svc = createUpdateService({ updater: null, channel: 'stable', log, onStatus: vi.fn() });
    expect(svc.status()).toEqual({ state: 'unsupported' });
    await svc.check();
    svc.install();
  });

  it('채널에 따라 channel·사전 릴리스, 다운그레이드는 늘 끈다', () => {
    const { updater, svc } = setup('beta');
    expect(updater).toMatchObject({
      channel: 'beta',
      allowPrerelease: true,
      allowDowngrade: false,
      autoDownload: true,
      autoInstallOnAppQuit: true,
    });
    svc.setChannel('stable');
    expect(updater).toMatchObject({
      channel: 'latest',
      allowPrerelease: false,
      allowDowngrade: false,
    });
    expect(svc.channel()).toBe('stable');
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('확인 → 내려받기 → 준비 → 설치', async () => {
    const { updater, svc, seen } = setup();
    await svc.check();
    updater.emit('update-available', { version: '1.1.0' });
    updater.emit('download-progress', { percent: 41.6 });
    updater.emit('update-downloaded', { version: '1.1.0' });
    expect(seen).toEqual([
      { state: 'checking' },
      { state: 'downloading', version: '1.1.0', percent: 0 },
      { state: 'downloading', version: '1.1.0', percent: 42 },
      { state: 'ready', version: '1.1.0' },
    ]);
    // 준비된 뒤에는 다시 확인하지 않고, 오류로 덮지 않는다
    await svc.check();
    updater.emit('error', new Error('net'));
    expect(svc.status()).toEqual({ state: 'ready', version: '1.1.0' });
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    svc.install();
    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it('최신이면 latest, 실패하면 오류 문구', async () => {
    const { updater, svc } = setup();
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('update-not-available');
      return null;
    });
    await svc.check();
    expect(svc.status().state).toBe('latest');
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('error', new Error('net::ERR_CONNECTION_RESET\nlong body'));
      throw new Error('x');
    });
    await svc.check();
    expect(svc.status()).toEqual({ state: 'error', message: 'net::ERR_CONNECTION_RESET' });
  });

  it('배포처에 릴리스·메타가 아직 없으면 오류 대신 최신', async () => {
    const { updater, svc } = setup();
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('error', new Error('Cannot find latest.yml in the latest release artifacts'));
      throw new Error('x');
    });
    await svc.check();
    expect(svc.status().state).toBe('latest');
    expect(isNoReleaseError(new Error('HttpError: 404 Not Found'))).toBe(true);
    expect(isNoReleaseError(new Error('No published versions on GitHub'))).toBe(true);
    expect(isNoReleaseError(new Error('sha512 checksum mismatch'))).toBe(false);
  });

  it('동시에 여러 번 확인해도 한 번만', async () => {
    const { updater, svc } = setup();
    await Promise.all([svc.check(), svc.check()]);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('오류 문구는 첫 줄·길이 제한·긴 토큰 가림', () => {
    expect(updateErrorMessage(new Error(`token ${'a'.repeat(40)} bad`))).toBe('token … bad');
    expect(updateErrorMessage('x'.repeat(300)).length).toBeLessThanOrEqual(201);
    expect(updateErrorMessage(new Error(''))).toBe('알 수 없는 오류');
  });
});
