import { useState } from 'preact/hooks';
import { Button, Collapsible, Field, toast } from '@uma/ui';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { addSkills } from '../model.ts';
import { readSkillLines, splitSkillText, type SkillReads } from '../recognize/skill-text.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { SkillHints } from './SkillHints.tsx';

/** 글자를 붙여 넣어 스킬을 넣는다. 이름이 정확히 맞은 것만 바로 넣고, 비슷한 것은 골라 넣는다 */
export function PasteSkills({
  runner,
  edit,
  data,
  names,
}: {
  runner: Runner;
  edit: (fn: (r: Runner) => Runner) => void;
  data: RunnersData;
  names: SkillNames;
}) {
  const [text, setText] = useState('');
  const [reads, setReads] = useState<SkillReads | null>(null);
  const card = runner.cardId ? data.catalog.card(runner.cardId) : undefined;

  const read = () => {
    const found = readSkillLines(splitSkillText(text, data.names), {
      names: data.names,
      index: data.index,
      uniqueIds: card?.skills.unique ?? [],
    });
    setReads(found);
    if (found.exact.length === 0) return;
    edit((r) => addSkills(r, found.exact));
    setText('');
    toast.success(m.editor.pasteAdded(found.exact.length));
  };

  return (
    <Collapsible title={m.editor.paste}>
      <div class="runners-section">
        <Field label={m.editor.pasteLabel}>
          {(id) => (
            <textarea
              id={id}
              class="uma-input runners-paste"
              rows={5}
              value={text}
              spellcheck={false}
              onInput={(e) => setText(e.currentTarget.value)}
            />
          )}
        </Field>
        <div class="runners-row">
          <Button icon="plus" disabled={!text.trim()} onClick={read}>
            {m.editor.pasteAdd}
          </Button>
        </div>
        <SkillHints reads={reads} runner={runner} edit={edit} names={names} />
      </div>
    </Collapsible>
  );
}
