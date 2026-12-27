import { Icon } from '@uma/ui';
import { m } from './messages.ts';
import { needsLook, type OverlaySnapshot } from './overlay-model.ts';

/** 접은 오버레이(T15b): 아이콘, 목표까지 남은 턴, 볼 것 표시. 누르면 펴진다. 저절로 펴지지 않는다 */
export function OverlayMini({
  snap,
  onOpen,
}: {
  snap: OverlaySnapshot | null;
  onOpen: () => void;
}) {
  const turns = snap?.turn?.turnsLeft ?? null;
  const look = needsLook(snap);
  return (
    <div class="training-mini">
      <button
        type="button"
        class="uma-btn uma-btn--secondary training-mini__button"
        aria-label={m.unfold(turns, look)}
        onClick={onOpen}
      >
        <Icon name="activity" />
        {turns != null && <span class="uma-num">{turns}</span>}
      </button>
      {look && (
        <span class="uma-badge uma-badge--warn training-mini__look" aria-hidden="true">
          !
        </span>
      )}
    </div>
  );
}
