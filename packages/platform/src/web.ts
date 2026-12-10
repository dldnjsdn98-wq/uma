import type { Capability } from '@uma/schema';
import { capabilitySet, type FileFilter, type Platform, type PlatformCapture } from './types.ts';
import { DISPLAY_MEDIA_CONSTRAINTS, isCaptureCancel, streamFrameSource } from './stream-source.ts';

const hasDisplayMedia = () =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** 웹판 화면 공유(CAP-01 웹): 세션마다 브라우저의 공유 창 선택이 필요하고 기억하지 않는다. */
const webCapture: PlatformCapture = {
  picker: 'browser',
  listSources: async () => [],
  async start(_id, opts = {}) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(DISPLAY_MEDIA_CONSTRAINTS);
      const label = opts.label ?? stream.getVideoTracks()[0]?.label ?? '공유 화면';
      return streamFrameSource(stream, { kind: 'display', label });
    } catch (e) {
      if (isCaptureCancel(e)) return null;
      throw e;
    }
  },
  remembered: async () => null,
  forget: async () => {},
};

interface PickerWindow {
  showSaveFilePicker?: (opts: {
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{
    createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
}

/** 파일 필터 → input accept 속성 */
export const acceptAttr = (filters?: FileFilter[]) =>
  filters?.flatMap((f) => f.extensions.map((e) => (e.includes('/') ? e : `.${e}`))).join(',') ?? '';

/** 파일 고르기. 매번 새 input을 만들어 같은 파일을 연속으로 골라도 change가 일어난다(현행 버그 수정). */
export function pickFiles(opts: { accept?: string; multiple?: boolean } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = opts.accept ?? '';
    input.multiple = !!opts.multiple;
    input.style.display = 'none';
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    input.addEventListener('cancel', () => finish([]));
    document.body.append(input);
    input.click();
  });
}

/** 브라우저 다운로드로 저장(파일 저장 창 API가 없을 때). */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function createWebPlatform(opts: { appVersion?: string } = {}): Platform {
  const caps: Capability[] = [];
  if (typeof Notification !== 'undefined') caps.push('notifications');
  // PC 브라우저(Chrome·Edge·Firefox)의 화면 공유. 모바일 브라우저는 없어서 꺼진다(영상 업로드로 대신).
  const capture = hasDisplayMedia();
  if (capture) caps.push('screenCapture');

  return {
    kind: 'web',
    ...capabilitySet(caps),
    info: { appVersion: opts.appVersion ?? '0.0.0', os: navigator.platform || 'web' },
    files: {
      async save({ suggestedName, data, filters }) {
        const w = window as unknown as PickerWindow;
        if (w.showSaveFilePicker) {
          try {
            const handle = await w.showSaveFilePicker({
              suggestedName,
              types: filters?.map((f) => ({
                description: f.name,
                accept: {
                  [data.type || 'application/octet-stream']: f.extensions.map((e) => `.${e}`),
                },
              })),
            });
            const out = await handle.createWritable();
            await out.write(data);
            await out.close();
            return { saved: true };
          } catch (e) {
            if ((e as DOMException)?.name === 'AbortError') return { saved: false };
            // 권한 문제 등은 다운로드로 대신한다.
          }
        }
        downloadBlob(data, suggestedName);
        return { saved: true };
      },
      open: (req = {}) => pickFiles({ accept: acceptAttr(req.filters), multiple: req.multiple }),
    },
    async notify({ title, body }) {
      if (typeof Notification === 'undefined') return false;
      let perm = Notification.permission;
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm !== 'granted') return false;
      new Notification(title, body ? { body } : undefined);
      return true;
    },
    ...(capture ? { capture: webCapture } : {}),
    window: {
      setTitle: (t) => {
        document.title = t;
      },
      setAlwaysOnTop: async () => {},
      minimize: async () => {},
    },
  };
}
