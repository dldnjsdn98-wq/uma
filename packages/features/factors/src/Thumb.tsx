import { useEffect, useState } from 'preact/hooks';
import { getStorage } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { Skeleton } from '@uma/ui';

/** media 썸네일(화면에 있는 동안만 object URL을 잡는다) */
export function Thumb({ id, label }: { id: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    void mediaOf(getStorage())
      .thumb(id)
      .then((blob) => {
        if (!blob || !live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url ? (
    <img class="factors-thumb__img" src={url} alt={label} loading="lazy" />
  ) : (
    <Skeleton height={120} />
  );
}
