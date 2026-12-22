import { navigate } from '@uma/runtime';
import { describeReason } from '@uma/domain/factors';
import { Button, Panel, Stat } from '@uma/ui';
import { m } from './messages.ts';
import type { ScoredIndividual } from './model.ts';
import { ScoreBreakdown } from './view.tsx';

/** 편집기의 점수·판정 근거. 인자 사전을 읽기 전이면 scored = null */
export function ScorePanel({ scored }: { scored: ScoredIndividual | null }) {
  const ev = scored?.evaluation;
  return (
    <Panel>
      <div class="factors-stack">
        {scored?.score ? (
          <>
            <Stat
              label={m.col.score}
              value={scored.score.score}
              unit={m.scoreUnit}
              accent
              help={m.scoreHelp}
            />
            <ScoreBreakdown score={scored.score} />
          </>
        ) : (
          <div class="factors-stack">
            <span class="uma-muted">{m.noGoal}</span>
            <Button size="sm" variant="ghost" onClick={() => navigate('/goal')}>
              {m.setGoal}
            </Button>
          </div>
        )}
        {ev && (
          <ul class="factors-reasons">
            {ev.reasons.map((r, i) => (
              <li key={i}>{describeReason(r)}</li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
