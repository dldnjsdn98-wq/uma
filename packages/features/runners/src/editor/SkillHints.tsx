import type { ComponentChildren } from 'preact';
import { Chip, ChipGroup, HelpIcon } from '@uma/ui';
import { m } from '../messages.ts';
import { addSkills } from '../model.ts';
import type { SkillReads } from '../recognize/skill-text.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';

/** 확실히 맞추지 못한 이름: 비슷한 스킬은 눌러 넣고, 못 찾은 글자는 그대로 보여 준다 */
export function SkillHints({
  reads,
  runner,
  edit,
  names,
}: {
  reads: SkillReads | null;
  runner: Runner;
  edit: (fn: (r: Runner) => Runner) => void;
  names: SkillNames;
}): ComponentChildren {
  if (!reads) return null;
  const guesses = reads.guess.filter((g) => !runner.skillIds.includes(g.skillId));
  return (
    <>
      {guesses.length > 0 && (
        <>
          <span class="runners-row">
            {m.editor.guess}
            <HelpIcon label={m.editor.guess}>{m.editor.guessHelp}</HelpIcon>
          </span>
          <ChipGroup label={m.editor.guess}>
            {guesses.map((g) => (
              <Chip
                key={g.skillId}
                icon="plus"
                onClick={() => edit((r) => addSkills(r, [g.skillId]))}
              >
                {m.editor.guessItem(g.raw, names(g.skillId))}
              </Chip>
            ))}
          </ChipGroup>
        </>
      )}
      {reads.unknown.length > 0 && (
        <p class="uma-muted runners-text" role="status">
          {m.editor.unknown(reads.unknown.join(', '))}
        </p>
      )}
    </>
  );
}
