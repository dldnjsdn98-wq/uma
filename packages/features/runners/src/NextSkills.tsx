import type { MissingSkill } from '@uma/domain/runner-analysis';
import { Badge, Collapsible } from '@uma/ui';
import type { SkillIndex } from '@uma/domain/skills';
import { DeckButton } from './DeckButton.tsx';
import { m } from './messages.ts';
import type { Runner } from './store.ts';
import type { SkillNames } from './view.ts';

/** 접기 전에 보이는 개수 */
const TOP = 5;

function MissingRow({ skill, names }: { skill: MissingSkill; names: SkillNames }) {
  const { state, lowerId } = skill;
  return (
    <li class="uma-row">
      <span class="uma-row__main">
        {names(skill.skillId)}
        {lowerId && <span class="uma-row__desc">{m.next.has(names(lowerId))}</span>}
      </span>
      <span class="uma-row__meta">{m.next.state[state]}</span>
      <Badge tone={skill.trigger || skill.grade === 'required' ? 'accent' : 'neutral'}>
        {skill.trigger ? m.next.trigger : m.next.grades[skill.grade]}
      </Badge>
    </li>
  );
}

/** 빠진 필수·핵심 스킬(RUN-03). 상위 몇 개만 보이고 나머지는 접는다 */
export function NextSkills({
  missing,
  runner,
  names,
  index,
}: {
  missing: readonly MissingSkill[];
  runner: Runner;
  index: SkillIndex;
  names: SkillNames;
}) {
  const rest = missing.slice(TOP);
  const rows = (list: readonly MissingSkill[]) => (
    <ul class="uma-rows">
      {list.map((s) => (
        <MissingRow key={s.skillId} skill={s} names={names} />
      ))}
    </ul>
  );
  const empty = runner.skillIds.length === 0;
  return (
    <section class="runners-section" aria-labelledby="runners-next" data-testid="runner-next">
      <div class="runners-row runners-row--spread">
        <h2 id="runners-next" class="uma-section-title">
          {m.next.title}
        </h2>
        {!empty && <DeckButton missing={missing} index={index} />}
      </div>
      {empty ? (
        <p class="uma-muted runners-text">{m.next.noSkills}</p>
      ) : missing.length === 0 ? (
        <p class="uma-muted runners-text">{m.next.none}</p>
      ) : (
        <>
          {rows(missing.slice(0, TOP))}
          {rest.length > 0 && (
            <Collapsible title={m.next.more(rest.length)}>{rows(rest)}</Collapsible>
          )}
        </>
      )}
    </section>
  );
}
