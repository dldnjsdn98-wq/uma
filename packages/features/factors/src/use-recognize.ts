/** 편집기의 사진 인식: 사진 읽기·자르기 → 인식 → 결과를 지금 개체에 더하기 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ASSET_BASE, getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import type { FactorIndividual } from '@uma/schema/factors';
import { ocrEngine } from '@uma/workers/ocr';
import { absoluteAssetBase } from '@uma/workers/vision';
import type { RgbaImage } from '@uma/vision';
import { toast } from '@uma/ui';
import { DEFAULT_CROP } from './actions.ts';
import type { EditorState } from './editor-state.ts';
import { applyRecognized } from './editor.ts';
import { cropForRecognize } from './image-io.ts';
import { m } from './messages.ts';
import { RecognizeError, recognizeFactorImages } from './recognize/recognize.ts';
import { pixelsWorker } from './recognize/worker-client.ts';
import { catalog, ensureCatalog } from './state.ts';

/** 인식할 사진(합성본이 있으면 합성본 한 장)의 media id */
const sourcesOf = (ind: FactorIndividual) => (ind.composite ? [ind.composite.mediaId] : ind.images);

/** 사진을 읽어 자른다. 사라진 사진은 건너뛴다 */
async function croppedImages(ind: FactorIndividual): Promise<RgbaImage[]> {
  // 합성본은 영수증에서 이미 잘랐다
  const crop = ind.composite ? DEFAULT_CROP : ind.imageSettings.crop;
  const out: RgbaImage[] = [];
  for (const id of sourcesOf(ind)) {
    const blob = await mediaOf(getStorage()).get(id);
    if (!blob) continue;
    const bmp = await createImageBitmap(blob);
    out.push(cropForRecognize(bmp, crop));
    bmp.close();
  }
  return out;
}

function showFailure(e: unknown, aborted: boolean) {
  const code = e instanceof RecognizeError ? e.code : null;
  if (aborted || code === 'aborted') toast.show(m.photos.canceled);
  else if (code === 'no-stars') toast.error(m.photos.noStars);
  else toast.error(m.photos.failed);
}

export function useRecognize({ ind, latest, change }: EditorState) {
  /** 진행(인식 중이 아니면 null) */
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const cancel = () => abort.current?.abort();
  useEffect(() => cancel, []);

  const recognize = async () => {
    const c = catalog.value ?? (await ensureCatalog());
    if (!c) return toast.error(m.loadFailed);
    if (!sourcesOf(ind).length) return toast.error(m.photos.noPhotos);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ done: 0, total: 0 });
    try {
      const res = await recognizeFactorImages(await croppedImages(ind), {
        columns: ind.imageSettings.columns,
        ocr: ocrEngine(absoluteAssetBase(ASSET_BASE)),
        signal: ctrl.signal,
        // 별 줄·이진화·금색 성분은 Worker에서(메인 스레드를 막지 않게)
        pixels: pixelsWorker(ctrl.signal),
        onProgress: (done, total) => setBusy({ done, total }),
      });
      // 인식하는 동안 고친 내용(행 편집·자르기 등) 위에 더한다
      const r = applyRecognized(latest.current, res.rows, c);
      change(r.individual);
      toast.success(m.photos.recognized(r.added, r.duplicates));
    } catch (e) {
      showFailure(e, ctrl.signal.aborted);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  /** 인식 중에는 편집을 잠근다 */
  const locked = busy != null;
  return { busy, locked, recognize, cancel, isRecognizing: () => abort.current != null };
}
export type Recognition = ReturnType<typeof useRecognize>;
