import { mkdirSync } from 'node:fs';
import { app, shell, type MessageBoxOptions } from 'electron';
import { IPC } from '@uma/platform/bridge';
import type { AppFolderKind, AppFolders } from '@uma/platform';
import type { ConfigStore } from './config.ts';
import { dialogsFor, type Dialogs } from './dialogs.ts';
import type { HandleIpc } from './ipc-guard.ts';
import { checkDataTarget, type DataTargetCheck, type MoveFailure } from './locations.ts';
import type { Logger } from './log.ts';

/**
 * 폴더 설정(Platform.folders): 데이터·백업·스크린샷·로그.
 * 사용자가 대화상자로 고른 폴더만 저장한다. 데이터 폴더는 다음 시작 때 옮긴다(locations.ts).
 */
export interface FoldersOptions {
  /** 이번 실행의 데이터 폴더 */
  dataDir: string;
  logsDir: string;
  config: ConfigStore;
  log: Logger;
}

type ChoosableKind = Exclude<AppFolderKind, 'logs'>;

const DIALOG_TITLE: Record<ChoosableKind, string> = {
  data: '데이터 폴더 고르기',
  backup: '백업 폴더 고르기',
  screenshots: '스크린샷 폴더 고르기',
};

const DATA_TARGET_ERROR: Record<Exclude<DataTargetCheck, 'ok' | 'same'>, string> = {
  nested: '지금 데이터 폴더의 안이나 바깥 폴더는 고를 수 없어요.',
  incomplete:
    '데이터를 옮기다 멈춘 폴더예요. 안의 파일을 지우고 다시 고르거나 다른 폴더를 골라 주세요.',
  'not-empty': '비어 있는 폴더를 골라 주세요.',
  unreadable: '이 폴더를 읽을 수 없어요. 다른 폴더를 골라 주세요.',
  'not-absolute': '폴더 경로가 올바르지 않아요.',
};

/** 시작할 때 데이터 폴더를 옮기지 못했다는 안내(D322) */
export const moveFailedMessage = ({ to, leftover }: MoveFailure): MessageBoxOptions => ({
  type: 'warning',
  message: '데이터 폴더를 옮기지 못해 원래 폴더를 계속 써요.',
  ...(leftover ? { detail: `고른 폴더에 복사하다 만 파일이 남아 있어요: ${to}` } : {}),
});

const isChoosable = (kind: unknown): kind is ChoosableKind =>
  kind === 'data' || kind === 'backup' || kind === 'screenshots';

export function createFolders({ dataDir, logsDir, config, log }: FoldersOptions) {
  const get = (): AppFolders => {
    const c = config.get();
    return {
      data: dataDir,
      ...(c.pendingDataDir ? { pendingData: c.pendingDataDir } : {}),
      backup: c.backupDir ?? null,
      logs: logsDir,
      screenshots: c.screenshotsDir ?? null,
    };
  };

  /**
   * 폴더 경로(main 안에서만). 자동 백업(T02)과 스크린샷 가져오기(T10b)가 여기서 읽는다.
   * 백업·스크린샷 폴더는 사용자가 대화상자로 고른 것만 들어 있다.
   */
  const getFolder = (kind: AppFolderKind): string | null => get()[kind];

  /** 고르기 대화상자가 처음 여는 곳: 지금 폴더, 없으면 문서·사진 폴더 */
  const startPath = (kind: ChoosableKind): string =>
    getFolder(kind) ?? app.getPath(kind === 'backup' ? 'documents' : 'pictures');

  function setScreenshots(dir: string): AppFolders {
    // 새 폴더는 지금부터 생기는 파일만 가져온다.
    if (dir !== config.get().screenshotsDir)
      config.update((c) => ({ ...c, screenshotsDir: dir, screenshotsSince: Date.now() }));
    log.write('info', `스크린샷 폴더: ${dir}`);
    return get();
  }

  function setBackup(dir: string): AppFolders {
    config.update((c) => ({ ...c, backupDir: dir }));
    log.write('info', `백업 폴더: ${dir}`);
    return get();
  }

  /** 데이터 폴더 이동을 예약하고, 지금 다시 시작할지 묻는다. 쓸 수 없는 폴더면 알리고 null */
  async function reserveData(dir: string, dialogs: Dialogs): Promise<AppFolders | null> {
    const check = checkDataTarget(dir, dataDir);
    if (check === 'same') {
      config.update((c) => {
        delete c.pendingDataDir;
        return c;
      });
      return get();
    }
    if (check !== 'ok') {
      await dialogs.message({ type: 'warning', message: DATA_TARGET_ERROR[check] });
      return null;
    }
    config.update((c) => ({ ...c, pendingDataDir: dir }));
    log.write('info', `데이터 폴더 이동 예약: ${dir}`);
    const answer = await dialogs.message({
      type: 'question',
      buttons: ['지금 다시 시작', '나중에'],
      defaultId: 0,
      cancelId: 1,
      message: '다시 시작하면 데이터를 새 폴더로 옮겨요.',
      detail: '원래 폴더의 데이터는 지우지 않아요.',
    });
    if (answer.response === 0) {
      app.relaunch();
      app.quit();
    }
    return get();
  }

  async function choose(kind: ChoosableKind, dialogs: Dialogs): Promise<AppFolders | null> {
    const r = await dialogs.open({
      title: DIALOG_TITLE[kind],
      defaultPath: startPath(kind),
      properties: ['openDirectory', 'createDirectory'],
    });
    const dir = r.filePaths[0];
    if (r.canceled || !dir) return null;
    if (kind === 'screenshots') return setScreenshots(dir);
    if (kind === 'backup') return setBackup(dir);
    return reserveData(dir, dialogs);
  }

  async function open(kind: AppFolderKind): Promise<void> {
    const target = getFolder(kind);
    if (!target) return;
    mkdirSync(target, { recursive: true });
    const err = await shell.openPath(target);
    if (err) log.write('warn', `폴더 열기 실패(${kind}): ${err}`);
  }

  return {
    getFolder,
    register(handle: HandleIpc): void {
      handle(IPC.foldersGet, () => get());
      handle(IPC.foldersChoose, async (event, kind: unknown) => {
        if (!isChoosable(kind)) throw new Error('bad folder kind');
        return choose(kind, dialogsFor(event));
      });
      handle(IPC.foldersOpen, async (_e, kind: unknown) => {
        if (!isChoosable(kind) && kind !== 'logs') throw new Error('bad folder kind');
        return open(kind);
      });
    },
  };
}
