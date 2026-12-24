/** 편집기의 사진 인식: 사진 읽기·자르기 → 인식 → 결과를 지금 개체에 더하기 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { suggestFactorName } from '@uma/domain/factors';
import type { FactorIndividual } from '@uma/schema/factors';
import { toast } from '@uma/ui';
import { DEFAULT_CROP } from './actions.ts';
import type { EditorState } from './editor-state.ts';
import { addRecognized, applyRecognized } from './editor.ts';
import { cropForRecognize } from './image-io.ts';
import { photoBatch, photoForRecognize } from './photo-input.ts';
import { m } from './messages.ts';
import type { UnsurePart } from './recognize/detail.ts';
import { recognizeInApp, showRecognizeFailure } from './recognize/run.ts';
import { catalog, ensureCatalog } from './state.ts';

const NONE: { photos: string; parts: UnsurePart[] } = { photos: '', parts: [] };

/** 인식할 사진(합성본이 있으면 합성본 한 장)의 media id */
const sourcesOf = (ind: FactorIndividual) => (ind.composite ? [ind.composite.mediaId] : ind.images);

/** 사진을 읽어 자른다. 사라진 사진은 건너뛴다 */
async function croppedImages(ind: FactorIndividual, signal: AbortSignal) {
  const out = photoBatch();
  for (const id of sourcesOf(ind)) {
    const blob = await mediaOf(getStorage()).get(id);
    if (!blob) continue;
    const bmp = await createImageBitmap(blob);
    try {
      signal.throwIfAborted();
      out.add(
        // 합성본은 영수증에서 이미 잘랐다
        ind.composite
          ? { image: cropForRecognize(bmp, DEFAULT_CROP), detail: false }
          : await photoForRecognize(bmp, ind.imageSettings.crop, signal),
      );
    } finally {
      bmp.close();
    }
  }
  return out;
}

export function useRecognize({ ind, latest, change }: EditorState) {
  /** 진행(인식 중이 아니면 null) */
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [unsure, setUnsure] = useState(NONE);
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

  const recognize = async () => {
    const c = catalog.value ?? (await ensureCatalog());
    if (!c) return toast.error(m.loadFailed);
    if (!sourcesOf(ind).length) return toast.error(m.photos.noPhotos);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ done: 0, total: 0 });
    setUnsure(NONE);
    try {
      const { images, detail } = await croppedImages(ind, ctrl.signal);
      const res = await recognizeInApp(images, {
        detail,
        columns: ind.imageSettings.columns,
        signal: ctrl.signal,
        onProgress: (done, total) => setBusy({ done, total }),
      });
      // 인식하는 동안 고친 내용(행 편집·자르기 등) 위에 더한다
      const r = applyRecognized(latest.current, res.rows, c);
      change(r.individual);
      setUnsure({
        photos: ind.images.join(),
        parts: res.unsure.map((p) => ({ ...p, rows: p.rows.map((x) => suggestFactorName(x, c)) })),
      });
      if (r.added || !res.unsure.length) toast.success(m.photos.recognized(r.added, r.duplicates));
    } catch (e) {
      if (!left.current) showRecognizeFailure(e, ctrl.signal.aborted);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  /** 누구 것인지 모르는 사진의 인자를 넣거나(add) 뺀다 */
  const settle = (part: UnsurePart, add: boolean) => {
    if (add && catalog.value) change(addRecognized(latest.current, part.rows, catalog.value));
    setUnsure((u) => ({ ...u, parts: u.parts.filter((p) => p !== part) }));
  };

  /** 인식 중에는 편집을 잠근다 */
  const locked = busy != null;
  // 사진이 바뀌면 앞의 결과는 묻지 않는다
  const asks = unsure.photos === ind.images.join() ? unsure.parts : NONE.parts;
  return {
    busy,
    locked,
    recognize,
    cancel,
    asks,
    settle,
    isRecognizing: () => abort.current != null,
  };
}
export type Recognition = ReturnType<typeof useRecognize>;
