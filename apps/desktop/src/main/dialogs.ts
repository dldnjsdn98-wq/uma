import {
  BrowserWindow,
  dialog,
  type IpcMainInvokeEvent,
  type MessageBoxOptions,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from 'electron';

/** 요청을 보낸 창에 붙는 대화상자. 창을 찾지 못하면 창 없이 띄운다. */
export function dialogsFor(event: IpcMainInvokeEvent) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return {
    save: (o: SaveDialogOptions) =>
      win ? dialog.showSaveDialog(win, o) : dialog.showSaveDialog(o),
    open: (o: OpenDialogOptions) =>
      win ? dialog.showOpenDialog(win, o) : dialog.showOpenDialog(o),
    message: (o: MessageBoxOptions) =>
      win ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o),
  };
}

export type Dialogs = ReturnType<typeof dialogsFor>;
