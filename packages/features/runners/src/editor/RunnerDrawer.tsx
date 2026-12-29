import { useState } from 'preact/hooks';
import type { GoalProfile } from '@uma/schema/goal';
import { createId } from '@uma/core';
import { Button, Drawer, Field, Input, toast } from '@uma/ui';
import { save, saveRunner } from '../actions.ts';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { addRunner, confirmAll, followName, newRunner, setCard } from '../model.ts';
import { applyReads } from '../recognize/merge.ts';
import { runnersState } from '../state.ts';
import { MAX_RUNNERS, type Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { CardField } from './CardField.tsx';
import { AptitudesField, StatsField } from './NumbersField.tsx';
import { PhotoField, type Found } from './PhotoField.tsx';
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
  /** 사진에서 만든 새 주자와 그 사진 */
  const [made, setMade] = useState<{ id: string; found: Found } | null>(null);
  if (!runner) return null;
  const edit = (fn: (r: Runner) => Runner) => void saveRunner(runner.id, fn);
  const withCard = (r: Runner, cardId: string) =>
    setCard(
      followName(r, cardId, (id) => data.catalog.card(id)?.display.name),
      cardId,
      (id) => data.catalog.card(id)?.skills.unique ?? [],
      (id) => data.index.byId(id)?.parents ?? [],
    );
  /** 다른 주자의 사진을 새 주자로 넣는다. 우마무스메는 정하지 않고 제안만 한다(RUN-01) */
  const addFrom = async (found: Found) => {
    const count = runnersState.value.peek().runners.length;
    if (count >= MAX_RUNNERS) {
      toast.error(m.runners.full(MAX_RUNNERS));
      return;
    }
    const next = applyReads(
      newRunner(createId(), m.runners.defaultName(count + 1), null),
      found.values,
    );
    setMade({ id: next.id, found: { ...found, held: false, diffs: [] } });
    if (await save((s) => addRunner(s, next))) toast.success(m.photo.added(next.review.length));
  };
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
          onNew={(found) => void addFrom(found)}
          initial={made?.id === runner.id ? made.found : undefined}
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
