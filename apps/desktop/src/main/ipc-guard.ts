import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { IPC } from '@uma/platform/bridge';
import type { AppWindows } from './windows.ts';

/**
 * IPC 문지기. 모든 채널은 여기로 등록한다: 앱 화면(메인 프레임)에서 온 요청만 받고,
 * 오버레이 창은 정해 둔 채널만 부를 수 있다.
 */

/** 오버레이 창(표시 전용)이 부를 수 있는 채널. 파일·폴더·캡처 등은 막는다 */
const OVERLAY_CHANNELS: ReadonlySet<string> = new Set([
  IPC.overlayClose,
  IPC.overlayClickThrough,
  IPC.overlayState,
]);

export function createIpcGuard({
  isAppUrl,
  isOverlay,
}: Pick<AppWindows, 'isAppUrl' | 'isOverlay'>) {
  /** 앱 화면(메인 프레임)에서 온 요청인지 */
  const trusted = (event: IpcMainInvokeEvent | IpcMainEvent): boolean => {
    const frame = event.senderFrame;
    return !!frame && !frame.parent && isAppUrl(frame.url);
  };
  const overlayBlocked = (event: IpcMainInvokeEvent | IpcMainEvent, channel: string) =>
    isOverlay(event.sender.id) && !OVERLAY_CHANNELS.has(channel);

  /** 답을 주는 채널(invoke). 막힌 요청은 오류로 답한다 */
  function handle<A extends unknown[], R>(
    channel: string,
    fn: (event: IpcMainInvokeEvent, ...args: A) => R,
  ): void {
    ipcMain.handle(channel, (event, ...args) => {
      if (!trusted(event)) throw new Error('untrusted sender');
      if (overlayBlocked(event, channel)) throw new Error('not allowed from overlay');
      return fn(event, ...(args as A));
    });
  }

  /** 답이 없는 채널(send). 막힌 요청은 조용히 버린다 */
  const listen = (channel: string, fn: (event: IpcMainEvent, arg: unknown) => void): void => {
    ipcMain.on(channel, (event, arg: unknown) => {
      if (trusted(event) && !overlayBlocked(event, channel)) fn(event, arg);
    });
  };

  return { handle, listen };
}

export type HandleIpc = ReturnType<typeof createIpcGuard>['handle'];
