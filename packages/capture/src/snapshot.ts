/**
 * 사용자가 [지금 화면 저장]을 눌렀을 때만 쓰는 마지막 프레임 한 장(CAP, 명세 '개인정보'의 예외).
 * 연결된 동안 메모리에 들고 있다가 다음 프레임으로 바꾸고, 연결이 끝나면 버린다. 스스로 저장하지 않는다.
 * 저장할 것은 한 장이고, 안드로이드에서는 우리 앱이 찍힌 것인지 확인하는 동안 새 프레임을 잠깐 함께 든다.
 */
import { isRgbaPixels, type Frame, type ScreenKind } from '@uma/schema/capture';

/** 이보다 오래된 프레임은 지금 화면이 아니다 */
export const SNAPSHOT_MAX_AGE_MS = 30_000;

/**
 * 앱이 앞에 나오기 전 이만큼(ms) 안에 찍힌 모르는 화면은 남기지 않는다: 앱이 열리는 움직임이나, 앱으로 돌아오며 지나는
 * 최근 앱 화면·홈 화면일 수 있다
 */
export const APP_OPENING_MS = 2000;

export type SnapshotResult =
  /** exact: 마지막에 본 화면임이 확실한지. 아니면 그 뒤에 남기지 못한 화면이 있을 수 있어 언제 것인지 알려야 한다 */
  | { status: 'saved'; ageMs: number; exact: boolean }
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
  now: () => number;
  copy: (frame: Frame) => Promise<ImageBitmap>;
  encode: (image: ImageBitmap) => Promise<Blob>;
}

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

/**
 * `Frame.appInFront`가 없는 소스는 온 프레임을 바로 남긴다. 있으면(안드로이드) 게임으로 알아본 프레임은 바로 남기고, 모르는
 * 화면(other)은 앱이 뒤에 있을 때 찍혔고, APP_OPENING_MS 뒤의 프레임에서도 앱이 뒤에 있던 것만 남긴다
 */
export function createFrameKeeper(deps: Partial<KeeperDeps> = {}): FrameKeeper {
  const { now, copy, encode }: KeeperDeps = {
    now: () => Date.now(),
    copy: copyFrame,
    encode: encodePng,
    ...deps,
  };
  /** at = 받은 때(`now`), frameAt = 찍은 때(`Frame.at`) */
  type Held = { image: ImageBitmap; at: number; frameAt: number; front: boolean };
  /** 저장할 프레임 */
  let last: Held | null = null;
  /** 방금 받아 아직 화면 종류를 모르는 프레임 */
  let fresh: Held | null = null;
  /** 앱이 곧 앞에 나오는지 기다려 보는 모르는 화면 */
  let waiting: Held | null = null;
  /** last 뒤에 앱이 아닌 모르는 화면을 보았는지 */
  let missed = false;
  let closed = false;
  const discard = (h: Held | null) => {
    h?.image.close();
    return null;
  };
  const keep = (h: Held) => {
    discard(last);
    last = h;
  };
  /**
   * 기다리던 화면을 정한다: 앱이 뒤에 있는 채로 충분히 지났으면 남기고, 앱이 앞에 나왔으면 버린다. 프레임은 드문드문 와서,
   * 앞에 나온 프레임과 시각이 멀어도 그 화면이 찍힌 직후에 앱이 열렸을 수 있다
   */
  const decideWaiting = ({ at, appInFront }: Frame) => {
    if (!waiting) return;
    if (appInFront) discard(waiting);
    else if (at - waiting.frameAt >= APP_OPENING_MS) keep(waiting);
    else return;
    waiting = null;
  };
  return {
    async hold(frame) {
      if (closed) return;
      fresh = discard(fresh);
      decideWaiting(frame);
      const at = now();
      const image = await copy(frame).catch(() => null);
      if (!image) return;
      const held: Held = { image, at, frameAt: frame.at, front: !!frame.appInFront };
      if (closed) discard(held);
      else if (frame.appInFront === undefined) keep(held);
      else fresh = held;
    },
    settle(kind) {
      const held = fresh;
      if (!held) return;
      fresh = null;
      if (kind !== 'other') {
        waiting = discard(waiting);
        missed = false;
        keep(held);
        return;
      }
      if (held.front) return void discard(held);
      missed = true;
      if (waiting) discard(held);
      else waiting = held;
    },
    async save(put) {
      if (!last) return { status: 'none' };
      const ageMs = now() - last.at;
      if (ageMs > SNAPSHOT_MAX_AGE_MS) return { status: 'stale' };
      try {
        // 그림은 여기서 바로 캔버스에 옮긴다: 만드는 동안 다음 프레임이 이 프레임을 버려도 된다
        const exact = !missed;
        await put(await encode(last.image));
        return { status: 'saved', ageMs, exact };
      } catch {
        return { status: 'failed' };
      }
    },
    close() {
      closed = true;
      fresh = discard(fresh);
      waiting = discard(waiting);
      last = discard(last);
    },
  };
}
