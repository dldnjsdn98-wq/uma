import { useEffect, useState } from 'preact/hooks';
import type { MediaId } from '@uma/schema';
import { getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';

/**
 * media 사진의 object URL(썸네일 또는 원본). 컴포넌트가 사라지거나 id가 바뀌면 해제한다.
 * 작업 사진은 20장 이하라 캐시 없이 화면에 보이는 동안만 둔다.
 */
export function useMediaUrl(id: MediaId | null, kind: 'thumb' | 'original'): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!id) {
      setUrl(undefined);
      return;
    }
    let alive = true;
    let made: string | undefined;
    const media = mediaOf(getStorage());
    void (kind === 'thumb' ? media.thumb(id) : media.get(id))
      .then((blob) => {
        if (!alive || !blob) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [id, kind]);
  return url;
}
