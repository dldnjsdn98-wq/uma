import { navigate } from '@uma/runtime';
import { describeReason } from '@uma/domain/factors';
import { Button, HelpIcon } from '@uma/ui';
import { m } from './messages.ts';
import type { ScoredIndividual } from './model.ts';
import { ScoreBreakdown } from './view.tsx';

/** 편집기의 점수·판정 근거(점수는 화면 제목이 말한다). 인자 사전을 읽기 전이면 scored = null */
export function ScorePanel({
  scored,
  empty,
}: {
  scored: ScoredIndividual | null;
  /** 인자가 하나도 없으면 0점의 근거를 보이지 않는다 */
  empty: boolean;
}) {
  const ev = scored?.evaluation;
  if (empty && scored?.score) return null;
  return (
    <section class="factors-stack" aria-label={m.scoreBasis}>
      {scored?.score ? (
        <>
          <h2 class="uma-heading factors-h">
            {m.scoreBasis} <HelpIcon>{m.scoreHelp}</HelpIcon>
          </h2>
          <ScoreBreakdown score={scored.score} />
        </>
      ) : (
        <div class="factors-row">
          <span class="uma-muted">{m.noGoal}</span>
          <Button size="sm" onClick={() => navigate('/goal')}>
            {m.setGoal}
          </Button>
        </div>
      )}
      {ev && !empty && (
        <ul class="factors-reasons">
          {ev.reasons.map((r, i) => (
            <li key={i}>{describeReason(r)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
