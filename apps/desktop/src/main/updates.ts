import type { UpdateStatus } from '@uma/platform';
import type { UpdateChannel } from './config.ts';
import type { Logger } from './log.ts';

/**
 * 자동 업데이트. electron-updater의 autoUpdater를 받아 상태를 하나로 모은다(테스트에서는 가짜를 넣는다).
 * 채널: 안정 = latest.yml, 베타 = beta.yml(+사전 릴리스). 베타 → 안정으로 바꿔도 내려가지(다운그레이드) 않는다.
 * 확인은 시작 10초 뒤와 6시간마다. 내려받은 업데이트는 앱을 끌 때 설치되고, 바로 설치·재시작도 할 수 있다.
 */
export interface UpdaterLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 이벤트마다 인자 모양이 다르다
  on(event: string, fn: (...args: any[]) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  channel: string | null;
  allowPrerelease: boolean;
  allowDowngrade: boolean;
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
}

export interface UpdateService {
  status(): UpdateStatus;
  check(): Promise<void>;
  channel(): UpdateChannel;
  setChannel(c: UpdateChannel): void;
  install(): void;
  /** 주기 확인 시작. 돌려준 함수로 멈춘다. */
  start(firstDelayMs?: number, everyMs?: number): () => void;
}

const MAX_ERROR = 200;

/** 사용자에게 보일 오류 문구(첫 줄만, 길이 제한, 토큰 같은 긴 값은 가린다) */
export function updateErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const first = raw.split('\n')[0]!.trim() || '알 수 없는 오류';
  const masked = first.replace(/[A-Za-z0-9_-]{32,}/g, '…');
  return masked.length > MAX_ERROR ? `${masked.slice(0, MAX_ERROR)}…` : masked;
}

/**
 * 배포처에 아직 릴리스·메타(latest.yml 등)가 없을 때의 오류인지. 공개 배포 저장소가 준비되기 전에는
 * 오류 대신 "최신"으로 조용히 넘긴다.
 */
export function isNoReleaseError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /\b404\b|Cannot find (latest|beta)[\w.-]*\.yml|No published versions|Unable to find latest version|cannot find channel/i.test(
    m,
  );
}

export function createUpdateService(opts: {
  updater: UpdaterLike | null;
  channel: UpdateChannel;
  log: Logger;
  onStatus: (s: UpdateStatus) => void;
}): UpdateService {
  const { updater, log } = opts;
  let channel = opts.channel;
  let current: UpdateStatus = updater ? { state: 'idle' } : { state: 'unsupported' };
  let checking: Promise<void> | null = null;

  const set = (s: UpdateStatus) => {
    // 다 받은 업데이트는 다음 확인 결과로 덮지 않는다(설치 버튼이 사라지지 않게).
    if (current.state === 'ready' && s.state !== 'ready' && s.state !== 'error') return;
    current = s;
    opts.onStatus(s);
  };

  const applyChannel = () => {
    if (!updater) return;
    updater.channel = channel === 'beta' ? 'beta' : 'latest';
    updater.allowPrerelease = channel === 'beta';
    // channel을 정하면 electron-updater가 allowDowngrade를 켜므로 다시 끈다.
    updater.allowDowngrade = false;
  };

  if (updater) {
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    applyChannel();
    updater.on('checking-for-update', () => set({ state: 'checking' }));
    updater.on('update-not-available', () => set({ state: 'latest', checkedAt: Date.now() }));
    updater.on('update-available', (info: { version: string }) => {
      log.write('info', `업데이트 발견: ${info.version}`);
      set({ state: 'downloading', version: info.version, percent: 0 });
    });
    updater.on('download-progress', (p: { percent: number }) => {
      const version = current.state === 'downloading' ? current.version : '';
      set({ state: 'downloading', version, percent: Math.round(p.percent) });
    });
    updater.on('update-downloaded', (info: { version: string }) => {
      log.write('info', `업데이트 내려받음: ${info.version}`);
      set({ state: 'ready', version: info.version });
    });
    updater.on('error', (e: Error) => {
      if (isNoReleaseError(e)) {
        log.write('info', `업데이트 메타 없음: ${updateErrorMessage(e)}`);
        if (current.state !== 'ready') set({ state: 'latest', checkedAt: Date.now() });
        return;
      }
      log.write('warn', `업데이트 오류: ${updateErrorMessage(e)}`);
      if (current.state === 'ready') return;
      set({ state: 'error', message: updateErrorMessage(e) });
    });
  }

  const check = async () => {
    if (!updater || current.state === 'ready') return;
    if (checking) return checking;
    checking = updater
      .checkForUpdates()
      .then(() => undefined)
      .catch(() => undefined) // 'error' 이벤트로 이미 알린다
      .finally(() => {
        checking = null;
      });
    return checking;
  };

  return {
    status: () => current,
    check,
    channel: () => channel,
    setChannel(c) {
      if (c === channel) return;
      channel = c;
      applyChannel();
      log.write('info', `업데이트 채널: ${c}`);
      void check();
    },
    install() {
      if (!updater || current.state !== 'ready') return;
      log.write('info', `업데이트 설치·재시작: ${current.version}`);
      updater.quitAndInstall(false, true);
    },
    start(firstDelayMs = 10_000, everyMs = 6 * 60 * 60 * 1000) {
      if (!updater) return () => {};
      const first = setTimeout(() => void check(), firstDelayMs);
      const every = setInterval(() => void check(), everyMs);
      return () => {
        clearTimeout(first);
        clearInterval(every);
      };
    },
  };
}
