import type { Goal, GoalPace, GoalTarget } from '@uma/schema/goal';
import { Button, Collapsible, Dialog, Segmented } from '@uma/ui';
import type { BaseData } from './data.ts';
import { NameField, useGoalDraft, ValuatorField, type GoalDraft } from './draft.tsx';
import { m } from './messages.ts';
import { NewGoalDialog } from './NewGoalDialog.tsx';
import { RunnerPicker } from './RunnerPicker.tsx';
import { CompetitionFields, CustomFields, RaceFields } from './TargetFields.tsx';

const PACES = ['escape', '1', '2', '3', '4'] as const;

export interface GoalEditorProps {
  open: boolean;
  /** 고칠 목표. null이면 새 목표 */
  goal: Goal | null;
  base: BaseData;
  today: string;
  onClose: () => void;
}

/** 목표 만들기(한 번에 하나씩 묻는 단계 창)와 고치기(모두 보이는 폼) */
export function GoalEditor(props: GoalEditorProps) {
  const { open, goal, base, today, onClose } = props;
  const draft = useGoalDraft(props);
  if (!open) return null;
  return goal ? (
    <EditDialog draft={draft} base={base} onClose={onClose} />
  ) : (
    <NewGoalDialog draft={draft} base={base} today={today} onClose={onClose} />
  );
}

function EditDialog({
  draft,
  base,
  onClose,
}: {
  draft: GoalDraft;
  base: BaseData;
  onClose: () => void;
}) {
  const { target, patch } = draft;
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.editor.titleEdit}
      size="md"
      footer={
        <Button
          variant="primary"
          size="lg"
          block
          loading={draft.saving}
          onClick={() => void draft.save()}
        >
          {m.editor.save}
        </Button>
      }
    >
      <div class="goal-stack">
        <Segmented<GoalTarget['kind']>
          label={m.editor.kind}
          value={target.kind}
          onChange={draft.setKind}
          items={(['competition', 'race', 'custom'] as const).map((k) => ({
            value: k,
            label: m.editor.kinds[k],
          }))}
          block
        />
        {target.kind === 'competition' && (
          <CompetitionFields target={target} patch={patch} base={base} />
        )}
        {target.kind === 'race' && <RaceFields target={target} patch={patch} base={base} />}
        {target.kind === 'custom' && (
          <CustomFields
            target={target}
            patch={patch}
            base={base}
            bannedText={draft.bannedText}
            onBannedText={draft.setBannedText}
          />
        )}
        <Segmented<GoalPace>
          label={m.editor.pace}
          value={draft.pace}
          onChange={draft.setPace}
          items={PACES.map((v) => ({ value: v, label: m.paces[v] }))}
          block
        />
        <RunnerPicker value={draft.runner} onChange={draft.setRunner} fit={draft.fit} />
        <NameField draft={draft} />
        <Collapsible title={m.editor.valuator}>
          <ValuatorField draft={draft} />
        </Collapsible>
      </div>
    </Dialog>
  );
}
