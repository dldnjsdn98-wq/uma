import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { IPC, type BridgeFileFilter } from '@uma/platform/bridge';
import { dialogsFor } from './dialogs.ts';
import { fileTypeOf } from './file-types.ts';
import type { HandleIpc } from './ipc-guard.ts';

/** 파일 저장·열기(Platform.saveFile·openFile). 경로는 늘 사용자가 대화상자로 고른다. */

const toDialogFilters = (filters?: BridgeFileFilter[]) =>
  filters?.map((f) => ({ name: f.name, extensions: f.extensions }));

async function readPicked(path: string) {
  const buf = await readFile(path);
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return { name: basename(path), type: fileTypeOf(path), data, lastModified: Date.now() };
}

export function registerFileIpc(handle: HandleIpc): void {
  handle(
    IPC.saveFile,
    async (
      event,
      req: { suggestedName: string; data: ArrayBuffer; filters?: BridgeFileFilter[] },
    ) => {
      const r = await dialogsFor(event).save({
        defaultPath: basename(req.suggestedName),
        filters: toDialogFilters(req.filters),
      });
      if (r.canceled || !r.filePath) return { canceled: true };
      await writeFile(r.filePath, Buffer.from(req.data));
      return { canceled: false, path: r.filePath };
    },
  );

  handle(IPC.openFile, async (event, req: { filters?: BridgeFileFilter[]; multiple?: boolean }) => {
    const r = await dialogsFor(event).open({
      filters: toDialogFilters(req.filters),
      properties: req.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
    });
    return r.canceled ? [] : Promise.all(r.filePaths.map(readPicked));
  });
}
