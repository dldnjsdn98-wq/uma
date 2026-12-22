import { useCallback, useLayoutEffect } from 'preact/hooks';
import { Badge, Dialog, EmptyState, IconButton, Skeleton } from '@uma/ui';
import { titleOf } from './labels.ts';
import { m } from './messages.ts';
import type { ScreenEntry } from './store.ts';
import { useOriginal } from './thumbs.ts';

/** 원본을 크게 보기. ←/→로 끝에서 처음으로 돌아가며 넘긴다. */
export function Lightbox({
  list,
  index,
  onIndex,
  onClose,
}: {
  list: readonly ScreenEntry[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const entry = index === null ? null : (list[index] ?? null);
  const { url, failed } = useOriginal(entry?.value.mediaId ?? null);
  const go = useCallback(
    (d: number) => {
      if (index === null || list.length === 0) return;
      onIndex((index + d + list.length) % list.length);
    },
    [index, list.length, onIndex],
  );
  useLayoutEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, go]);
  if (!entry || index === null) return null;
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={titleOf(entry)}
      titleExtra={<Badge>{m.lightbox.position(index + 1, list.length)}</Badge>}
      footer={
        <div class="screens-actions">
          <IconButton icon="chevron-left" label={m.lightbox.prev} onClick={() => go(-1)} />
          <IconButton icon="chevron-right" label={m.lightbox.next} onClick={() => go(1)} />
        </div>
      }
    >
      <div class="screens-lightbox">
        {url ? (
          <img src={url} alt={titleOf(entry)} />
        ) : failed ? (
          <EmptyState icon="warning" title={m.lightbox.failed} />
        ) : (
          <Skeleton height={320} />
        )}
      </div>
    </Dialog>
  );
}
