import { useEffect, useState } from 'preact/hooks';
import type { MediaId } from '@uma/schema';
import { getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';

/**
 * 썸네일 object URL 캐시(최근 것 우선). 화면에 보이는 칸만 읽고, 오래된 URL은 해제한다.
 * 1000장이어도 메모리에는 최근 CAP장만 남는다.
 */
const CAP = 360;
const urls = new Map<MediaId, string>();
const pending = new Map<MediaId, Promise<string | null>>();

function remember(id: MediaId, url: string) {
  urls.delete(id);
  urls.set(id, url);
  while (urls.size > CAP) {
    const [oldId, oldUrl] = urls.entries().next().value as [MediaId, string];
    urls.delete(oldId);
    URL.revokeObjectURL(oldUrl);
  }
}

function loadThumb(id: MediaId): Promise<string | null> {
  const hit = urls.get(id);
  if (hit) {
    remember(id, hit);
    return Promise.resolve(hit);
  }
  let p = pending.get(id);
  if (!p) {
    p = mediaOf(getStorage())
      .thumb(id)
      .then((blob) => {
        if (!blob) return null;
        const url = URL.createObjectURL(blob);
        remember(id, url);
        return url;
      })
      .catch(() => null)
      .finally(() => pending.delete(id));
    pending.set(id, p);
  }
  return p;
}

/** 삭제한 사진의 URL을 바로 해제한다. */
export function forgetThumb(id: MediaId) {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

export function useThumb(id: MediaId): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => urls.get(id));
  useEffect(() => {
    let alive = true;
    setUrl(urls.get(id));
    void loadThumb(id).then((u) => alive && setUrl(u ?? undefined));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

/** 원본 사진 URL(크게 보기). 닫으면 해제한다. 사진이 없거나 읽지 못하면 `failed`. */
export function useOriginal(id: MediaId | null): { url?: string; failed?: boolean } {
  const [state, setState] = useState<{ url?: string; failed?: boolean }>({});
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let made: string | undefined;
    setState({});
    mediaOf(getStorage())
      .get(id)
      .then((blob) => {
        if (!alive) return;
        if (blob) made = URL.createObjectURL(blob);
        setState(made ? { url: made } : { failed: true });
      })
      .catch(() => alive && setState({ failed: true }));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return state;
}
