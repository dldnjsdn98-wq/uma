import { useMemo } from 'preact/hooks';
import { Chip, Picker, type PickerOption } from '@uma/ui';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { addSkills, removeSkill, skillKey } from '../model.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { ConfirmButton } from './ConfirmButton.tsx';
import { PasteSkills } from './PasteSkills.tsx';

/** 습득 스킬: 검색으로 고르거나 글자를 붙여 넣는다. 칩을 누르면 뺀다 */
export function SkillsField({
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
  const options = useMemo<PickerOption[]>(
    () =>
      data.index.all
        .filter((s) => s.localized && !s.eventOnly)
        .map((s) => ({
          value: s.id,
          label: s.name,
          keywords: [s.id],
          // 본체 고유와 계승은 이름이 같아 분류로 가른다
          ...(s.kind === 'normal' ? {} : { description: m.editor.kinds[s.kind] }),
        })),
    [data],
  );
  const pending = runner.skillIds.filter((id) => runner.review.includes(skillKey(id)));
  const confirmed = runner.skillIds.filter((id) => !pending.includes(id));
  const chip = (id: string) => (
    <Chip
      key={id}
      icon="close"
      aria-label={m.editor.removeSkill(names(id))}
      onClick={() => edit((r) => removeSkill(r, id))}
    >
      {names(id)}
    </Chip>
  );
  return (
    <fieldset class="runners-fieldset">
      <legend class="uma-section-title">{m.editor.skills(runner.skillIds.length)}</legend>
      <div class="runners-section">
        <Picker
          label={m.editor.skillSearch}
          placeholder={m.editor.skillPlaceholder}
          mode="popover"
          limit={50}
          options={options}
          value={null}
          onChange={(id) => edit((r) => addSkills(r, [id]))}
        />
        {pending.map((id) => (
          <div key={id} class="runners-row">
            {chip(id)}
            <ConfirmButton runner={runner} edit={edit} field={skillKey(id)} name={names(id)} />
          </div>
        ))}
        {confirmed.length > 0 && <div class="runners-chips">{confirmed.map(chip)}</div>}
        <PasteSkills runner={runner} edit={edit} data={data} names={names} />
      </div>
    </fieldset>
  );
}
