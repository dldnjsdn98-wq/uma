import { Button, Notice } from '@uma/ui';
import { m } from '../messages.ts';
import type { StatDiff } from '../recognize/merge.ts';

/** 직접 넣었거나 확인한 스탯과 분명히 다른 사진(D351). 고르기 전에는 넣지 않는다 */
export function OtherRunner({
  diffs,
  card,
  onNew,
  onReplace,
}: {
  diffs: readonly StatDiff[];
  /** 사진의 우마무스메. 하나로 좁혀지지 않았으면 null */
  card: string | null;
  onNew: () => void;
  onReplace: () => void;
}) {
  return (
    <div class="runners-section" data-testid="runner-other">
      <div role="status">
        <Notice tone="warn">{m.photo.other}</Notice>
      </div>
      {card && <span>{m.photo.card(card)}</span>}
      <span class="uma-muted">
        {diffs.map((d) => m.photo.otherStat(m.stats[d.key], d.mine, d.photo)).join(', ')}
      </span>
      <div class="runners-row">
        <Button size="sm" icon="plus" onClick={onNew}>
          {m.photo.addNew}
        </Button>
        <Button size="sm" onClick={onReplace}>
          {m.photo.replace}
        </Button>
      </div>
    </div>
  );
}
