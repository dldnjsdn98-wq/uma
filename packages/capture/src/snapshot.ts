/**
 * 사용자가 [지금 화면 저장]을 눌렀을 때만 쓰는 마지막 프레임 한 장(CAP, 명세 '개인정보'의 예외).
 * 연결된 동안 메모리에 한 장만 들고 있다가 다음 프레임으로 바꾸고, 연결이 끝나면 버린다. 스스로 저장하지 않는다.
 */
import { isRgbaPixels, type Frame, type FrameSource, type ScreenKind } from '@uma/schema/capture';

/** 이보다 오래된 프레임은 지금 화면이 아니다 */
export const SNAPSHOT_MAX_AGE_MS = 30_000;

export type SnapshotResult =
  | { status: 'saved'; ageMs: number }
  /** 아직 받은 프레임이 없다(연결이 끝난 것도) */
  | { status: 'none' }
  /** 마지막 프레임이 SNAPSHOT_MAX_AGE_MS보다 오래됐다 */
  | { status: 'stale' }
  | { status: 'failed' };

export interface FrameKeeper {
  /** 프레임의 사본을 든다. 프레임 소유권은 가져가지 않는다. `beforeIngest`에서 부른다 */
  hold(frame: Frame): Promise<void>;
  /** 방금 든 프레임의 화면 종류를 알린다. `onFrame`에서 부른다 */
  settle(kind: ScreenKind): void;
  /** 마지막 프레임을 PNG로 만들어 put에 넘긴다. put이 실패하면 'failed' */
  save(put: (png: Blob) => Promise<unknown>): Promise<SnapshotResult>;
  /** 들고 있던 프레임을 버린다. 그 뒤로는 들지 않는다 */
  close(): void;
}

interface KeeperDeps {
  /** 우리 앱이 화면 앞에 있는지. 프레임에 앱이 찍힐 일이 없으면 null */
  appInFront: (() => boolean) | null;
  now: () => number;
  copy: (frame: Frame) => Promise<ImageBitmap>;
  encode: (image: ImageBitmap) => Promise<Blob>;
}

/**
 * 안드로이드의 전체 화면 공유는 단추를 누르러 앱을 열면 우리 앱을 찍는다. 공유의 종류는 알 수 없어 앱에 초점이 있는지로 본다
 * (캡처 중에는 `visibilityState`가 늘 visible이다). 다른 플랫폼은 고른 창이나 화면을 그대로 준다
 */
const appInFrontOf = (source: FrameSource) =>
  source.kind === 'android' ? () => document.hasFocus() : null;

const copyFrame = async ({ pixels }: Frame): Promise<ImageBitmap> =>
  createImageBitmap(
    isRgbaPixels(pixels)
      ? new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)
      : (pixels as ImageBitmap),
  );

function encodePng(image: ImageBitmap): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'),
  );
}

export function createFrameKeeper(
  source: FrameSource,
  deps: Partial<KeeperDeps> = {},
): FrameKeeper {
  const { appInFront, now, copy, encode }: KeeperDeps = {
    appInFront: appInFrontOf(source),
    now: () => Date.now(),
    copy: copyFrame,
    encode: encodePng,
    ...deps,
  };
  type Held = { image: ImageBitmap; at: number };
  let last: Held | null = null;
  /**
   * 우리 앱일 수도 있어 미룬 프레임. 게임 화면으로 알아보면 바로 남긴다. 못 알아본 화면(other)은 다음 프레임까지 앱이 앞에
   * 나오지 않았을 때만 남긴다: 앱이 열리는 순간의 화면은 초점보다 먼저 올 수 있다
   */
  let unsure: (Held & { other: boolean }) | null = null;
  let closed = false;
  const drop = () => {
    unsure?.image.close();
    unsure = null;
  };
  const keep = (held: Held) => {
    last?.image.close();
    last = held;
  };
  const keepUnsure = () => {
    if (unsure) keep(unsure);
    unsure = null;
  };
  return {
    async hold(frame) {
      if (closed) return;
      const at = now();
      if (unsure?.other && !appInFront?.()) keepUnsure();
      drop();
      const image = await copy(frame).catch(() => null);
      if (!image) return;
      if (closed) image.close();
      else if (appInFront) unsure = { image, at, other: false };
      else keep({ image, at });
    },
    settle(kind) {
      if (!unsure) return;
      if (kind !== 'other') keepUnsure();
      else if (appInFront?.()) drop();
      else unsure.other = true;
    },
    async save(put) {
      if (!last) return { status: 'none' };
      const ageMs = now() - last.at;
      if (ageMs > SNAPSHOT_MAX_AGE_MS) return { status: 'stale' };
      try {
        // 그림은 여기서 바로 캔버스에 옮긴다: 만드는 동안 다음 프레임이 이 프레임을 버려도 된다
        await put(await encode(last.image));
        return { status: 'saved', ageMs };
      } catch {
        return { status: 'failed' };
      }
    },
    close() {
      closed = true;
      drop();
      last?.image.close();
      last = null;
    },
  };
}
