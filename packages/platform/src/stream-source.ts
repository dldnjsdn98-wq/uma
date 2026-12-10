/**
 * MediaStream(데스크톱 창 캡처·웹 화면 공유) → FrameSource. 당겨 오는 방식이다:
 * 소비자가 다음 프레임을 요청하면 새 영상 프레임이 올 때까지(최대 timeout) 기다렸다가 ImageBitmap 하나를 만든다.
 * 처리가 밀리면 그 사이 프레임은 만들지 않는다(버퍼가 쌓이지 않음). 프레임은 저장·전송하지 않는다.
 */
import type { Frame, FrameSource, FrameSourceKind } from '@uma/schema/capture';

type EndedReason = 'stopped' | 'ended' | 'error';

export function streamFrameSource(
  stream: MediaStream,
  opts: { kind: FrameSourceKind; label: string; timeoutMs?: number },
): FrameSource {
  const timeout = opts.timeoutMs ?? 500;
  const video = document.createElement('video');
  const rvfc = typeof video.requestVideoFrameCallback === 'function';
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const cbs = new Set<(r: EndedReason) => void>();
  let ended: EndedReason | null = null;
  const end = (r: EndedReason) => {
    if (ended) return;
    ended = r;
    for (const t of stream.getTracks()) t.stop();
    video.srcObject = null;
    for (const cb of cbs) cb(r);
  };
  for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => end('ended'));

  /** 새 프레임(또는 timeout)까지 기다린다 */
  const nextPaint = () =>
    new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (handle !== undefined) video.cancelVideoFrameCallback(handle);
        resolve();
      };
      const timer = setTimeout(finish, timeout);
      const handle = rvfc ? video.requestVideoFrameCallback(finish) : undefined;
    });

  return {
    kind: opts.kind,
    label: opts.label,
    async *frames() {
      try {
        await video.play();
      } catch {
        end('error');
        return;
      }
      const started = performance.now();
      let index = 0;
      while (!ended) {
        await nextPaint();
        if (ended || video.videoWidth === 0) continue;
        let bmp: ImageBitmap;
        try {
          bmp = await createImageBitmap(video);
        } catch {
          continue;
        }
        const f: Frame = {
          index: index++,
          at: Math.round(performance.now() - started),
          width: bmp.width,
          height: bmp.height,
          pixels: bmp,
        };
        yield f;
      }
    },
    stop: () => end('stopped'),
    onEnded(cb) {
      cbs.add(cb);
      return () => void cbs.delete(cb);
    },
  };
}

/** getDisplayMedia 공통 제약: 영상만, 낮은 프레임(인식은 초당 2~4장이면 충분) */
export const DISPLAY_MEDIA_CONSTRAINTS: DisplayMediaStreamOptions = {
  video: { frameRate: { ideal: 5, max: 10 } },
  audio: false,
};

/** 사용자가 공유 창을 취소했는지 */
export const isCaptureCancel = (e: unknown): boolean =>
  (e as DOMException)?.name === 'NotAllowedError' || (e as DOMException)?.name === 'AbortError';
