import { m } from './messages.ts';
import type { RailModel } from './view.ts';

/** 코스 레일의 오르막·내리막 색 범례. 이 코스에 있는 것만 보인다(색은 레일과 같은 클래스) */
export function RailLegend({ slopes }: { slopes: RailModel['slopes'] }) {
  const kinds = (['uphill', 'downhill'] as const).filter((k) => slopes.some((s) => s.kind === k));
  if (kinds.length === 0) return null;
  return (
    <div class="goal-row goal-row--loose uma-muted" data-testid="goal-rail-legend">
      {kinds.map((k) => (
        <span key={k} class="goal-row">
          <svg class="goal-swatch" viewBox="0 0 16 5" aria-hidden="true">
            <rect class={`uma-rail__slope--${k}`} width={16} height={5} rx={2} />
          </svg>
          {m.summary[k]}
        </span>
      ))}
    </div>
  );
}
