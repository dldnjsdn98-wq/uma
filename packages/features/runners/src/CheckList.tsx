import type { CheckStatus, RunnerAnalysis } from '@uma/domain/runner-analysis';
import { Collapsible, HelpIcon } from '@uma/ui';
import { m } from './messages.ts';
import { checkText, type SkillNames } from './view.ts';

/** 점검 항목: 부족한 것은 바로 보이고, 모르는 것과 갖춘 것은 개수만 보이고 접는다 */
export function CheckList({ analysis, names }: { analysis: RunnerAnalysis; names: SkillNames }) {
  const of = (status: CheckStatus) => analysis.checks.filter((c) => c.status === status);
  const fail = of('fail');
  const rows = (list: RunnerAnalysis['checks']) => (
    <ul class="uma-rows uma-rows--plain">
      {list.map((c, i) => {
        const { title, value } = checkText(c, analysis, names);
        return (
          <li key={`${c.kind}:${i}`} class="uma-row" data-status={c.status}>
            <span class="uma-row__main">
              {title} <span class="uma-row__desc">{value}</span>
            </span>
            {c.kind === 'stamina' && (
              <HelpIcon label={m.detail.assumed}>{m.detail.assumedHelp}</HelpIcon>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section class="runners-section" aria-label={m.summary.title} data-testid="runner-checks">
      {fail.length > 0 && (
        <div>
          <h2 class="uma-heading">{m.summary.groups.fail}</h2>
          {rows(fail)}
        </div>
      )}
      <div>
        {(['unknown', 'pass'] as const).map((status) => {
          const list = of(status);
          return (
            list.length > 0 && (
              <Collapsible
                key={status}
                look="row"
                plain
                title={m.summary.groups[status]}
                value={m.many(list.length)}
              >
                {rows(list)}
              </Collapsible>
            )
          );
        })}
      </div>
    </section>
  );
}
