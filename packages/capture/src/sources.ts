/**
 * 플랫폼과 상관없는 FrameSource 구현: 메모리 배열(테스트·측정), 이미지 파일, 화면 녹화 영상(CAP-06).
 * 창 캡처·화면 공유는 @uma/platform의 platform.capture가, 안드로이드는 T19가 같은 계약으로 만든다.
 * 프레임은 메모리에서만 다루고 저장하지 않는다.
 */
import type { Frame, FrameSource, FrameSourceKind, RgbaPixels } from '@uma/schema/capture';

type EndedCb = (reason: 'stopped' | 'ended' | 'error') => void;

/** onEnded 구독 도우미 */
export function endedEmitter() {
  const cbs = new Set<EndedCb>();
  let fired = false;
  return {
    on(cb: EndedCb) {
      cbs.add(cb);
      return () => void cbs.delete(cb);
    },
    fire(reason: 'stopped' | 'ended' | 'error') {
      if (fired) return;
      fired = true;
      for (const cb of cbs) cb(reason);
    },
  };
}

/**
 * 메모리의 RGBA 프레임 배열(측정 도구·테스트). intervalMs 간격으로 at을 매긴다.
 * 프레임 하나하나를 함수로 줘도 된다(필요할 때 만든다 → 긴 녹화도 메모리를 적게 쓴다).
 */
export function arraySource(
  frames: readonly (RgbaPixels | (() => RgbaPixels | Promise<RgbaPixels>))[],
  opts: { intervalMs?: number; kind?: FrameSourceKind; label?: string } = {},
): FrameSource {
  const interval = opts.intervalMs ?? 1000 / 3;
  let stopped = false;
  const ended = endedEmitter();
  return {
    kind: opts.kind ?? 'images',
    label: opts.label ?? 'frames',
    async *frames() {
      for (let i = 0; i < frames.length && !stopped; i++) {
        const f = frames[i]!;
        const pixels = typeof f === 'function' ? await f() : f;
        yield {
          index: i,
          at: i * interval,
          width: pixels.width,
          height: pixels.height,
          pixels,
        } satisfies Frame;
      }
      ended.fire(stopped ? 'stopped' : 'ended');
    },
    stop() {
      stopped = true;
      ended.fire('stopped');
    },
    onEnded: ended.on,
  };
}

/** 이미지 파일들(스크린샷 여러 장)을 프레임으로. 순서대로 1초 간격 */
export function imageFileSource(files: readonly Blob[], label = '이미지'): FrameSource {
  let stopped = false;
  const ended = endedEmitter();
  return {
    kind: 'images',
    label,
    async *frames() {
      for (let i = 0; i < files.length && !stopped; i++) {
        let bmp: ImageBitmap;
        try {
          bmp = await createImageBitmap(files[i]!);
        } catch {
          continue;
        }
        yield { index: i, at: i * 1000, width: bmp.width, height: bmp.height, pixels: bmp };
      }
      ended.fire(stopped ? 'stopped' : 'ended');
    },
    stop() {
      stopped = true;
      ended.fire('stopped');
    },
    onEnded: ended.on,
  };
}

export interface VideoSourceOptions {
  /** 뽑을 초당 프레임(기본 3) */
  fps?: number;
  label?: string;
}

/**
 * 화면 녹화 영상(mp4·webm 등)을 <video>로 디코드해 일정 간격으로 프레임을 뽑는다(CAP-06).
 * 재생하지 않고 위치를 옮기며(seek) 뽑으므로 결과가 결정적이다. 영상은 object URL로만 읽고 저장하지 않는다.
 */
export function videoFileSource(file: Blob, opts: VideoSourceOptions = {}): FrameSource {
  const step = 1 / Math.max(0.1, opts.fps ?? 3);
  let stopped = false;
  const ended = endedEmitter();
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  let started = false;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  /** 사건을 기다리는 중이면 그 기다림을 끝낸다 */
  let wake: (() => void) | null = null;
  const once = (ev: string) =>
    new Promise<void>((resolve, reject) => {
      const off = () => {
        video.removeEventListener(ev, ok);
        video.removeEventListener('error', bad);
        wake = null;
      };
      const ok = () => {
        off();
        resolve();
      };
      const bad = () => {
        off();
        reject(new Error('video'));
      };
      video.addEventListener(ev, ok);
      video.addEventListener('error', bad);
      // 멈춘 뒤에는 사건이 오지 않을 수 있다: 기다리지 않고 정리로 간다
      if (stopped) bad();
      else wake = bad;
    });
  return {
    kind: 'video',
    label: opts.label ?? (file instanceof File ? file.name : '영상'),
    async *frames() {
      started = true;
      if (stopped) {
        cleanup();
        return;
      }
      try {
        const meta = once('loadedmetadata');
        video.src = url;
        await meta;
        let duration = video.duration;
        if (!Number.isFinite(duration)) {
          // MediaRecorder로 녹화한 webm은 길이가 Infinity로 온다: 끝으로 옮겨 실제 길이를 알아낸다
          const probed = once('seeked');
          video.currentTime = 1e101;
          await probed;
          duration = Number.isFinite(video.duration) ? video.duration : video.currentTime;
        }
        if (!Number.isFinite(duration)) duration = 0;
        let index = 0;
        for (let t = 0; t <= duration && !stopped; t += step) {
          const seeked = once('seeked');
          video.currentTime = Math.min(t, Math.max(0, duration - 0.001));
          await seeked;
          if (stopped) break;
          const bmp = await createImageBitmap(video);
          yield {
            index: index++,
            at: Math.round(t * 1000),
            width: bmp.width,
            height: bmp.height,
            pixels: bmp,
          };
        }
        ended.fire(stopped ? 'stopped' : 'ended');
      } catch {
        ended.fire('error');
      } finally {
        cleanup();
      }
    },
    stop() {
      stopped = true;
      // 프레임을 한 번도 돌리지 않고 멈추면 frames()의 정리가 오지 않는다: 여기서 object URL을 푼다
      if (!started) cleanup();
      ended.fire('stopped');
      wake?.();
    },
    onEnded: ended.on,
  };
}
