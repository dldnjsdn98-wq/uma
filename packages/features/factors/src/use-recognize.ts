/** 편집기의 사진 인식: 사진 읽기·자르기 → 인식 → 결과를 지금 개체에 더하기 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { suggestFactorName } from '@uma/domain/factors';
import type { FactorIndividual } from '@uma/schema/factors';
import { toast } from '@uma/ui';
import { DEFAULT_CROP } from './actions.ts';
import type { EditorState } from './editor-state.ts';
import { addRecognized, applyRecognized, isOcr } from './editor.ts';
import { cropForRecognize } from './image-io.ts';
import { photoBatch, photoForRecognize } from './photo-input.ts';
import { m } from './messages.ts';
import type { UnsurePart } from './recognize/detail.ts';
import { recognizeInApp, showRecognizeFailure } from './recognize/run.ts';
import { catalog, ensureCatalog } from './state.ts';

/** 사진을 더 넣어 처음부터 다시 읽으려고 멈춤(취소했다고 알리지 않는다) */
const RESTART = 'restart';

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
  /** 이 화면에서 끝까지 읽은 적이 있는지 */
  const [read, setRead] = useState(false);
  /** 마지막으로 시작한 인식. 실패해도 끝난다 */
  const running = useRef<Promise<void>>(Promise.resolve());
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

  const recognize = () => (running.current = recognizeNow());
  const recognizeNow = async () => {
    if (left.current) return;
    // 사진을 넣자마자 부르므로 렌더한 값이 아니라 마지막 값을 읽는다
    const target = latest.current;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const c = catalog.value ?? (await ensureCatalog());
    if (!c || !sourcesOf(target).length) {
      abort.current = null;
      if (!left.current) toast.error(c ? m.photos.noPhotos : m.loadFailed);
      return;
    }
    setBusy({ done: 0, total: 0 });
    setUnsure(NONE);
    try {
      const { images, detail } = await croppedImages(target, ctrl.signal);
      const res = await recognizeInApp(images, {
        detail,
        columns: target.imageSettings.columns,
        signal: ctrl.signal,
        onProgress: (done, total) => setBusy({ done, total }),
      });
      // 인식하는 동안 고친 내용(행 편집·자르기 등) 위에 더한다
      const r = applyRecognized(latest.current, res.rows, c);
      change(r.individual);
      setRead(true);
      setUnsure({
        photos: target.images.join(),
        parts: res.unsure.map((p) => ({ ...p, rows: p.rows.map((x) => suggestFactorName(x, c)) })),
      });
      if (r.added || !res.unsure.length) toast.success(m.photos.recognized(r.added, r.duplicates));
    } catch (e) {
      if (!left.current && ctrl.signal.reason !== RESTART)
        showRecognizeFailure(e, ctrl.signal.aborted);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  /** 사진을 더 넣기 전에 진행 중인 인식을 멈춘다. 멈췄으면 true: 부른 쪽이 다시 시작한다 */
  const interrupt = async () => {
    if (!abort.current) return false;
    abort.current.abort(RESTART);
    await finished();
    return true;
  };
  /** 진행 중인 인식이 끝나기를 기다릴 것. 읽고 있지 않으면 null */
  const finished = () => (abort.current ? running.current : null);

  /** 누구 것인지 모르는 사진의 인자를 넣거나(add) 뺀다 */
  const settle = (part: UnsurePart, add: boolean) => {
    if (add && catalog.value) change(addRecognized(latest.current, part.rows, catalog.value));
    setUnsure((u) => ({ ...u, parts: u.parts.filter((p) => p !== part) }));
  };

  /** 인식 중에는 사진·인자 편집과 저장을 잠근다(이름과 육성마는 고칠 수 있다) */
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
    interrupt,
    finished,
    /** 사진에서 읽은 적이 있으면 [다시 인식]이다 */
    again: read || ind.factors.some(isOcr),
  };
}
export type Recognition = ReturnType<typeof useRecognize>;
