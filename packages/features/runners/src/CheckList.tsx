import type { RunnerAnalysis } from '@uma/domain/runner-analysis';
import { Badge, HelpIcon, Stat, StatRow } from '@uma/ui';
import { m } from './messages.ts';
import { checkText, countByStatus, STATUS_ICON, STATUS_TONE, type SkillNames } from './view.ts';

/** 결론: 부족·확인 필요·충족 개수와 점검 목록(부족한 것이 앞) */
export function CheckList({ analysis, names }: { analysis: RunnerAnalysis; names: SkillNames }) {
  const count = countByStatus(analysis.checks);
  return (
    <section class="runners-section" aria-label={m.summary.title} data-testid="runner-checks">
      <StatRow>
        <Stat label={m.status.fail} value={count.fail} accent={count.fail > 0} />
        {count.unknown > 0 && <Stat label={m.status.unknown} value={count.unknown} />}
        <Stat label={m.status.pass} value={count.pass} />
      </StatRow>
      <ul class="uma-rows">
        {analysis.checks.map((c, i) => {
          const { title, value } = checkText(c, analysis, names);
          return (
            <li key={`${c.kind}:${i}`} class="uma-row" data-status={c.status}>
              <span class="uma-row__main">
                <span class="uma-strong">{title}</span>
                <span class="uma-row__desc">{value}</span>
              </span>
              {c.kind === 'stamina' && (
                <HelpIcon label={m.detail.assumed}>{m.detail.assumedHelp}</HelpIcon>
              )}
              <Badge tone={STATUS_TONE[c.status]} icon={STATUS_ICON[c.status]}>
                {m.status[c.status]}
              </Badge>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
