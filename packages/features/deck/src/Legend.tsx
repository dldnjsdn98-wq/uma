import type { IconName } from '@uma/schema';
import { Badge, type BadgeTone } from '@uma/ui';

export interface LegendItem {
  label: string;
  help: string;
  tone?: BadgeTone;
  icon?: IconName;
}

/** 목록에 되풀이되는 표시의 뜻을 한 번만 글자로 적는다. 폰에서는 title을 읽을 수 없다(D63) */
export function Legend({ items }: { items: readonly LegendItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul class="deck-legend">
      {items.map(({ label, help, tone, icon }) => (
        <li key={label}>
          <Badge tone={tone} icon={icon}>
            {label}
          </Badge>{' '}
          <span class="uma-muted">{help}</span>
        </li>
      ))}
    </ul>
  );
}
