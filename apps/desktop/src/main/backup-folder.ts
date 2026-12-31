import { randomUUID } from 'node:crypto';
import { readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { BACKUP_FOLDER_UNSET, IPC } from '@uma/platform/bridge';

/**
 * 자동 백업 폴더 쓰기(T02, Platform.backupFolder). 경로는 렌더러에서 받지 않는다:
 * 폴더는 T17의 폴더 설정(backup)이 정하고 resolveBackupDir()로 주입받는다.
 * 그 폴더 바로 아래 `.zip` 이름만 쓰고·지운다(경로 구분자·'..'·숨김 이름 금지).
 */

const ZIP_NAME = /^[^\\/:*?"<>|]{1,200}\.zip$/i;
// eslint-disable-next-line no-control-regex -- 제어 문자가 든 이름을 거부한다
const CONTROL = /[\u0000-\u001f]/;

export function isAllowedBackupName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    ZIP_NAME.test(name) &&
    !CONTROL.test(name) &&
    basename(name) === name &&
    !name.startsWith('.') &&
    !name.includes('..')
  );
}

export type ResolveBackupDir = () => string | null | Promise<string | null>;

async function dirOrThrow(resolve: ResolveBackupDir): Promise<string> {
  const dir = await resolve();
  if (!dir) throw new Error(BACKUP_FOLDER_UNSET);
  return dir;
}

function fileIn(dir: string, name: unknown): string {
  if (!isAllowedBackupName(name)) throw new Error('허용되지 않은 파일 이름입니다');
  return join(dir, name);
}

export function createBackupFolder(resolve: ResolveBackupDir) {
  return {
    async write(req: { name: string; data: ArrayBuffer }) {
      const dir = await dirOrThrow(resolve);
      const file = fileIn(dir, req?.name);
      // 숨김 임시 파일에 다 쓴 뒤 바꿔 끼운다: 쓰다 멈춰도 같은 날의 앞 백업이 남는다. '.' 이름은 목록에 나오지 않는다.
      // 꼬리는 호출마다 다르다: 같은 이름을 겹쳐 써도 서로의 임시 파일을 건드리지 않는다(D427).
      const tmp = join(dir, `.${req.name}.${randomUUID()}.tmp`);
      try {
        await writeFile(tmp, Buffer.from(req.data), { flush: true });
        await rename(tmp, file);
      } catch (e) {
        await rm(tmp, { force: true }).catch(() => undefined);
        throw e;
      }
    },
    async list(): Promise<{ name: string; modifiedAt: number }[]> {
      const dir = await dirOrThrow(resolve);
      const out: { name: string; modifiedAt: number }[] = [];
      for (const name of (await readdir(dir)).filter(isAllowedBackupName)) {
        const s = await stat(join(dir, name)).catch(() => null);
        if (s?.isFile()) out.push({ name, modifiedAt: s.mtimeMs });
      }
      return out;
    },
    async remove(req: { name: string }) {
      const dir = await dirOrThrow(resolve);
      await rm(fileIn(dir, req?.name), { force: true });
    },
  };
}

/** IPC 처리기 등록 함수(main의 보낸 쪽 검사 래퍼 `handle`을 넘긴다) */
export type RegisterHandler = (
  channel: string,
  fn: (event: unknown, ...args: never[]) => unknown,
) => void;

/** main에서 한 줄로 등록한다: registerBackupFolderIpc(handle, () => getFolder('backup')) */
export function registerBackupFolderIpc(
  register: RegisterHandler,
  resolve: ResolveBackupDir,
): void {
  const f = createBackupFolder(resolve);
  register(IPC.backupFolderWrite, (_e, req: { name: string; data: ArrayBuffer }) => f.write(req));
  register(IPC.backupFolderList, () => f.list());
  register(IPC.backupFolderRemove, (_e, req: { name: string }) => f.remove(req));
}
