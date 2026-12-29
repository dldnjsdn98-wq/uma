import type { MissingSkill, RunnerAnalysis } from '@uma/domain/runner-analysis';
import { Badge, Collapsible, HelpIcon } from '@uma/ui';
import type { SkillIndex } from '@uma/domain/skills';
import type { Goal } from '@uma/schema/goal';
import { DeckButton } from './DeckButton.tsx';
import { m } from './messages.ts';
import { basisText, type SkillNames } from './view.ts';

/** 접기 전에 보이는 개수 */
const TOP = 5;

function MissingRow({
  skill,
  names,
  index,
}: {
  skill: MissingSkill;
  names: SkillNames;
  index: SkillIndex;
}) {
  const { state, lowerId } = skill;
  // 계승 고유는 카드로 얻을 수 없어 덱으로도 넘기지 않는다
  const inherit = index.byId(skill.skillId)?.kind === 'inherited';
  return (
    <li class="uma-row">
      <span class="uma-row__main">
        {names(skill.skillId)}
        {lowerId && <span class="uma-row__desc">{m.next.has(names(lowerId))}</span>}
      </span>
      <span class="uma-row__meta">{inherit ? m.next.inherit : m.next.state[state]}</span>
      <Badge tone={skill.trigger || skill.grade === 'required' ? 'accent' : 'neutral'}>
        {skill.trigger ? m.next.trigger : m.next.grades[skill.grade]}
      </Badge>
    </li>
  );
}

/** 빠진 필수·핵심 스킬(RUN-03). 상위 몇 개만 보이고 나머지는 접는다 */
export function NextSkills({
  analysis: { missing, hasSkills, coverage, guideKind },
  pace,
  names,
  index,
}: {
  analysis: Pick<RunnerAnalysis, 'missing' | 'hasSkills' | 'coverage' | 'guideKind'>;
  pace: Goal['pace'];
  index: SkillIndex;
  names: SkillNames;
}) {
  const rest = missing.slice(TOP);
  const rows = (list: readonly MissingSkill[]) => (
    <ul class="uma-rows">
      {list.map((s) => (
        <MissingRow key={s.skillId} skill={s} names={names} index={index} />
      ))}
    </ul>
  );
  return (
    <section class="runners-section" aria-labelledby="runners-next" data-testid="runner-next">
      <div class="runners-row runners-row--spread">
        <h2 id="runners-next" class="uma-section-title">
          {m.next.title}
        </h2>
        {hasSkills && <DeckButton missing={missing} index={index} />}
      </div>
      {guideKind && (
        <span class="runners-row uma-muted" data-testid="runner-basis">
          {m.next.basis(basisText(guideKind, pace))}
          <HelpIcon label={m.next.basisLabel}>{m.next.basisHelp[guideKind]}</HelpIcon>
        </span>
      )}
      {!hasSkills ? (
        <p class="uma-muted runners-text">{m.next.noSkills}</p>
      ) : missing.length === 0 ? (
        <p class="uma-muted runners-text">{m.next.none}</p>
      ) : (
        <>
          {rows(missing.slice(0, TOP))}
          {rest.length > 0 && (
            <Collapsible title={m.next.more(coverage.core.have, coverage.core.total)}>
              {rows(rest)}
            </Collapsible>
          )}
        </>
      )}
    </section>
  );
}
