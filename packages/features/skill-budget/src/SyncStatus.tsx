/** 보유 Pt와 후보가 육성의 어느 값인지(B19). 색이 아니라 글과 아이콘으로 가른다 */
import { Badge, Button } from '@uma/ui';
import { m } from './messages.ts';
import { savePlan } from './save.ts';
import { budgetPoints, budgetState } from './state.ts';
import { setPoints } from './sync-model.ts';
import { canSync } from './sync.ts';
import { CANDIDATES_LOOK, POINTS_LOOK } from './view.ts';

export function SyncStatus({ run }: { run: string | null }) {
  const { link } = budgetState.value.value;
  const { state } = budgetPoints.value;
  // 육성 도우미가 없는 웹판에서는 이을 것이 없다
  if (!link && !canSync()) return null;
  return (
    <div class="spb-row" role="group" aria-label={m.sync.label} data-testid="spb-sync">
      <Badge {...POINTS_LOOK[state]}>{m.sync.points[state]}</Badge>
      {link && (
        <Badge {...CANDIDATES_LOOK[link.candidatesState]}>
          {m.sync.candidates[link.candidatesState]}
        </Badge>
      )}
      {link?.observedAt != null && state !== 'pending' && (
        <span class="uma-muted">{m.sync.at(link.turn, new Date(link.observedAt))}</span>
      )}
      {state === 'manual' && link?.points != null && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void savePlan(run, (s) => setPoints(s, null))}
        >
          {m.sync.useLinked(link.points)}
        </Button>
      )}
    </div>
  );
}
