import type { ComponentChildren } from 'preact';
import type { MissingSkill, RunnerAnalysis } from '@uma/domain/runner-analysis';
import { Badge, Collapsible, HelpIcon } from '@uma/ui';
import type { SkillIndex } from '@uma/domain/skills';
import type { Goal } from '@uma/schema/goal';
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
  const { state, lowerId, trigger, grade } = skill;
  // 계승 고유는 카드로 얻을 수 없어 덱으로도 넘기지 않는다
  const inherit = index.byId(skill.skillId)?.kind === 'inherited';
  const note = inherit ? m.next.inherit : state === 'lower-only' && m.next.lowerOnly;
  return (
    <li class="uma-row">
      <span class="uma-row__main">
        {names(skill.skillId)}
        {lowerId && <span class="uma-row__desc">{m.next.has(names(lowerId))}</span>}
      </span>
      {note && <span class="uma-row__meta">{note}</span>}
      {/* 배지는 먼저 챙길 것에만 둔다. 나머지는 모두 핵심이다 */}
      {trigger || grade === 'required' ? (
        <Badge tone="accent">{trigger ? m.next.trigger : m.next.grades[grade]}</Badge>
      ) : (
        <span class="uma-row__meta">{m.next.grades[grade]}</span>
      )}
    </li>
  );
}

/** 빠진 필수·핵심 스킬(RUN-03). 상위 몇 개만 보이고 나머지는 접는다 */
export function NextSkills({
  analysis: { missing, hasSkills, coverage, guideKind },
  pace,
  names,
  index,
  action,
}: {
  analysis: Pick<RunnerAnalysis, 'missing' | 'hasSkills' | 'coverage' | 'guideKind'>;
  pace: Goal['pace'];
  index: SkillIndex;
  names: SkillNames;
  /** 제목 옆 버튼 */
  action?: ComponentChildren;
}) {
  const rest = missing.slice(TOP);
  const rows = (list: readonly MissingSkill[]) => (
    <ul class="uma-rows uma-rows--plain">
      {list.map((s) => (
        <MissingRow key={s.skillId} skill={s} names={names} index={index} />
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="runners-next" data-testid="runner-next">
      <div class="runners-row runners-row--spread">
        <h2 id="runners-next" class="uma-heading">
          {m.next.title}
        </h2>
        {action}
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
          {coverage.core.total > 0 && (
            <p class="uma-muted runners-text">
              {m.next.coverage(coverage.core.have, coverage.core.total)}
            </p>
          )}
          {rows(missing.slice(0, TOP))}
          {rest.length > 0 && (
            <Collapsible look="row" plain title={m.next.more} value={m.many(rest.length)}>
              {rows(rest)}
            </Collapsible>
          )}
        </>
      )}
    </section>
  );
}
