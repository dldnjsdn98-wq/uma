import { useState } from 'preact/hooks';
import type { GoalProfile } from '@uma/schema/goal';
import { Button, Drawer, Field, Input } from '@uma/ui';
import { saveRunner } from '../actions.ts';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { confirmAll, setCard } from '../model.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { CardField } from './CardField.tsx';
import { AptitudesField, StatsField } from './NumbersField.tsx';
import { PhotoField } from './PhotoField.tsx';
import { SkillsField } from './SkillsField.tsx';

/** 비운 이름은 저장하지 않고, 칸을 떠나면 저장된 이름으로 돌아간다 */
function NameField({ name, onChange }: { name: string; onChange: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={m.editor.name}>
      {(id) => (
        <Input
          id={id}
          maxLength={40}
          value={draft ?? name}
          onChange={(v) => {
            setDraft(v);
            if (v.trim()) onChange(v.trim());
          }}
          onBlur={() => setDraft(null)}
        />
      )}
    </Field>
  );
}

/** 주자 고치기. 고치는 대로 저장하고, 옆의 점검 결과가 함께 바뀐다 */
export function RunnerDrawer({
  runner,
  onClose,
  data,
  profile,
  names,
}: {
  runner: Runner | null;
  onClose: () => void;
  data: RunnersData;
  profile: GoalProfile;
  names: SkillNames;
}) {
  if (!runner) return null;
  const edit = (fn: (r: Runner) => Runner) => void saveRunner(runner.id, fn);
  const withCard = (r: Runner, cardId: string) =>
    setCard(
      r,
      cardId,
      (id) => data.catalog.card(id)?.skills.unique ?? [],
      (id) => data.index.byId(id)?.parents ?? [],
    );
  return (
    <Drawer
      open
      docked
      onClose={onClose}
      title={m.editor.title}
      footer={
        <>
          {runner.review.length > 0 && (
            <Button icon="check" onClick={() => edit(confirmAll)}>
              {m.editor.confirmAll}
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            {m.editor.done}
          </Button>
        </>
      }
    >
      <div class="runners-stack" data-testid="runner-editor">
        <NameField
          key={runner.id}
          name={runner.name}
          onChange={(name) => edit((r) => ({ ...r, name }))}
        />
        <CardField
          catalog={data.catalog}
          value={runner.cardId}
          onChange={(cardId) => edit((r) => withCard(r, cardId))}
        />
        <PhotoField
          key={`photo:${runner.id}`}
          runner={runner}
          edit={edit}
          withCard={withCard}
          data={data}
          names={names}
        />
        <StatsField runner={runner} edit={edit} />
        <AptitudesField runner={runner} edit={edit} profile={profile} />
        <SkillsField runner={runner} edit={edit} data={data} names={names} />
      </div>
    </Drawer>
  );
}
