/** 편집기의 사진 넣기(파일·붙여넣기)·빼기·나누기·자르기 */
import { useEffect, useRef } from 'preact/hooks';
import { getStorage, usePlatform } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { FACTOR_LIMITS, type FactorCrop } from '@uma/schema/factors';
import { imagesFromClipboard } from '@uma/workers/image-io';
import { toast } from '@uma/ui';
import { newIndividual, saveIndividual } from './actions.ts';
import type { EditorState } from './editor-state.ts';
import { patchCrop, splitPhoto, wantsAutoCrop, withPhoto, withoutPhoto } from './editor.ts';
import { MAX_PIXELS, autoCrop } from './image-io.ts';
import { m } from './messages.ts';
import { deps, takePastedImages } from './state.ts';
import { EDIT_OWNER } from './store.ts';

const media = () => mediaOf(getStorage());

/** 사진을 해석해 편집기 소유로 저장한다. 넣을 수 없으면 알리고 null(비트맵은 받은 쪽이 닫는다) */
async function storePhoto(file: Blob): Promise<{ id: string; bmp: ImageBitmap } | null> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    toast.error(m.photos.notImage);
    return null;
  }
  if (bmp.width * bmp.height > MAX_PIXELS) {
    bmp.close();
    toast.error(m.photos.tooBig);
    return null;
  }
  try {
    return { id: (await media().put(file, { owner: EDIT_OWNER })).id, bmp };
  } catch {
    bmp.close();
    toast.error(m.photos.notImage);
    return null;
  }
}

/**
 * @param takePasted 목록에서 붙여넣은 사진을 가져와 넣는다(새 개체)
 * @param isRecognizing 인식 중이면 붙여넣기를 막는다
 */
export function usePhotos(
  { ind, latest, change }: EditorState,
  { takePasted, isRecognizing }: { takePasted: boolean; isRecognizing: () => boolean },
) {
  const platform = usePlatform();
  /** 이 화면에서 새로 넣은 사진(EDIT_OWNER로 잡음) */
  const added = useRef(new Set<string>());
  // 떠날 때 임시 소유를 놓는다(저장했으면 개체가, 임시 저장했으면 draft가 잡고 있다)
  useEffect(
    () => () => {
      for (const id of added.current) void media().release(id, EDIT_OWNER);
    },
    [],
  );

  // 사진 넣기는 차례로 한다(연달아 붙여도 앞의 사진이 빠지지 않게)
  const adding = useRef<Promise<void>>(Promise.resolve());
  const addFiles = (files: readonly Blob[]) =>
    (adding.current = adding.current.then(() => addFilesNow(files)).catch(() => undefined));
  const addFilesNow = async (files: readonly Blob[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length < files.length) toast.error(m.photos.notImage);
    if (latest.current.images.length + images.length > FACTOR_LIMITS.imagesPerIndividual) {
      toast.error(m.photos.max);
      return;
    }
    for (const file of images) {
      const photo = await storePhoto(file);
      if (!photo) continue;
      added.current.add(photo.id);
      const now = latest.current;
      const crop = wantsAutoCrop(now) ? autoCrop(photo.bmp) : null;
      photo.bmp.close();
      change(withPhoto(now, photo.id, crop));
      if (crop) toast.success(m.photos.cropAuto);
    }
  };

  // 목록에서 붙여넣어 열었으면 그 사진을 넣는다(APP-07)
  useEffect(() => {
    if (!takePasted) return;
    const files = takePastedImages();
    if (files.length) void addFiles(files);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imagesFromClipboard(e);
      if (!files.length) return;
      e.preventDefault();
      // 인식 중에는 사진을 바꾸지 않는다(버튼과 같은 규칙)
      if (isRecognizing()) return toast.show(m.photos.busy);
      void addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const pick = async () => {
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    await addFiles(files);
  };

  const removePhoto = (id: string) => change(withoutPhoto(ind, id));

  const split = async (id: string) => {
    const { current, split: other } = splitPhoto(ind, id, (init) => newIndividual(deps(), init));
    try {
      await saveIndividual(deps(), other);
      change(current);
      toast.success(m.photos.splitDone);
    } catch {
      toast.error(m.editor.saveFailed);
    }
  };

  const setCrop = (patch: Partial<FactorCrop>) => {
    const next = patchCrop(ind, patch);
    if (next) change(next);
  };

  return { pick, removePhoto, split, setCrop };
}
export type Photos = ReturnType<typeof usePhotos>;
