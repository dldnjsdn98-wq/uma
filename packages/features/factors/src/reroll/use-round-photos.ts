/** 회차에 넣을 사진 인식. 사진은 읽기만 하고 저장하지 않는다(인식한 줄만 남긴다) */
import { useEffect, useRef, useState } from 'preact/hooks';
import { usePlatform } from '@uma/runtime';
import type { RgbaImage } from '@uma/vision';
import { FACTOR_LIMITS } from '@uma/schema/factors';
import { toast } from '@uma/ui';
import { DEFAULT_CROP } from '../actions.ts';
import { MAX_PIXELS, autoCrop, cropForRecognize } from '../image-io.ts';
import { m } from '../messages.ts';
import type { RecognizedRow } from '../recognize/recognize.ts';
import { recognizeInApp, showRecognizeFailure } from '../recognize/run.ts';

/** 사진을 읽어 자른다. 넣을 수 없으면 알리고 null. 그 사이 취소했으면 알리지 않는다 */
async function prepare(file: Blob, signal: AbortSignal): Promise<RgbaImage | null> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    if (!signal.aborted) toast.error(m.photos.notImage);
    return null;
  }
  try {
    if (signal.aborted) return null;
    if (bmp.width * bmp.height <= MAX_PIXELS)
      return cropForRecognize(bmp, autoCrop(bmp) ?? DEFAULT_CROP);
    toast.error(m.photos.tooBig);
    return null;
  } finally {
    bmp.close();
  }
}

export function useRoundPhotos(onRows: (rows: RecognizedRow[]) => unknown) {
  const platform = usePlatform();
  /** 진행(인식 중이 아니면 null) */
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const cancel = () => abort.current?.abort();
  /** 화면을 떠났으면 취소도 알리지 않는다 */
  const left = useRef(false);
  useEffect(
    () => () => {
      left.current = true;
      cancel();
    },
    [],
  );

  const recognize = async (files: readonly Blob[], columns: 1 | 2) => {
    if (abort.current || !files.length) return;
    if (files.length > FACTOR_LIMITS.imagesPerIndividual) return toast.error(m.photos.max);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ done: 0, total: 0 });
    try {
      const images: RgbaImage[] = [];
      for (const f of files) {
        const img = await prepare(f, ctrl.signal);
        ctrl.signal.throwIfAborted();
        if (img) images.push(img);
      }
      if (!images.length) return;
      const res = await recognizeInApp(images, {
        columns,
        signal: ctrl.signal,
        onProgress: (done, total) => setBusy({ done, total }),
      });
      if (!ctrl.signal.aborted) await onRows(res.rows);
    } catch (e) {
      if (!left.current) showRecognizeFailure(e, ctrl.signal.aborted);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };
  const pick = async (columns: 1 | 2) =>
    recognize(
      await platform.files.open({
        multiple: true,
        filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      }),
      columns,
    );
  return { busy, pick, cancel };
}
