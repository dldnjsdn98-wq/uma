import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { toast } from '@uma/ui';
import { addScreens, isImageFile } from './actions.ts';
import { m } from './messages.ts';
import { deps } from './state.ts';
import type { ScreenSource } from './store.ts';

/** 사진을 보관하고 결과를 알린다. */
export async function addFiles(files: readonly Blob[], source: ScreenSource) {
  if (files.length === 0) return;
  try {
    const r = await addScreens(deps(), files, source);
    if (r.added.length) toast.success(m.added(r.added.length));
    if (r.rejected) toast.error(m.rejected(r.rejected));
    if (r.tooLarge) toast.error(m.tooLarge(r.tooLarge));
    if (r.failed) toast.error(m.addFailed);
  } catch {
    toast.error(m.addFailed);
  }
}

/** 붙여넣기(문서 전체)와 끌어 놓기(`handlers`를 붙인 요소) */
export function usePasteAndDrop() {
  const dragging = useSignal(false);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter(isImageFile);
      if (files.length === 0) return; // 글자 붙여넣기는 그대로 둔다
      e.preventDefault();
      void addFiles(files, 'paste');
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  return {
    dragging,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        dragging.value = true;
      },
      onDragLeave: (e: DragEvent) => {
        const to = e.relatedTarget as Node | null;
        if (!to || !(e.currentTarget as Node).contains(to)) dragging.value = false;
      },
      onDrop: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragging.value = false;
        void addFiles([...(e.dataTransfer?.files ?? [])], 'drop');
      },
    },
  };
}
