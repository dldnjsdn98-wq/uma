import type { CaptureSourceInfo } from '@uma/capture';
import { usePlatform } from '@uma/runtime';
import { Badge, Dialog, EmptyState, ProgressBar } from '@uma/ui';
import { useEffect, useState } from 'preact/hooks';
import { m } from './messages.ts';

/** 게임 창 고르기(플랫폼이 창 목록을 앱에 맡길 때) */
export function SourcePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (s: CaptureSourceInfo) => void;
}) {
  const platform = usePlatform();
  const [list, setList] = useState<CaptureSourceInfo[] | null>(null);
  useEffect(() => {
    if (!open || !platform.capture) return;
    setList(null);
    void platform.capture.listSources().then(setList, () => setList([]));
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={m.live.pickTitle} size="lg">
      {list && !list.length && <EmptyState icon="activity" title={m.live.pickEmpty} />}
      {!list && <ProgressBar label={m.live.pickTitle} />}
      <div class="training-sources" role="list">
        {(list ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            role="listitem"
            class="training-source uma-panel"
            onClick={() => onPick(s)}
          >
            {s.thumbnail ? (
              <img src={s.thumbnail} alt="" />
            ) : (
              <span class="training-source__blank" />
            )}
            <span>{s.name}</span>
            {s.remembered && <Badge tone="accent">{m.live.remembered}</Badge>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
