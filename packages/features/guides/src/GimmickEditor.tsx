import { useEffect, useState } from 'preact/hooks';
import {
  editFromDefault,
  gimmickKey,
  MAX_EDIT_CHOICES,
  turnLabel,
  type GimmickChoiceEdit,
  type GimmickEdit,
  type UserGimmick,
} from '@uma/domain/guides';
import type { ScenarioGimmick } from '@uma/schema/data';
import { Button, Checkbox, Drawer, Field, IconButton, Input, Select, toast } from '@uma/ui';
import { deleteUserGimmick, resetEdit, saveEdit, saveUserGimmick } from './gimmick-actions.ts';
import { m } from './messages.ts';

/** 무엇을 고치는지: 기본 기믹(편집이 있으면 그 값에서 시작) 또는 사용자 기믹(null = 새로 추가) */
export type EditTarget =
  | { kind: 'default'; gimmick: ScenarioGimmick; edit: GimmickEdit | null }
  | { kind: 'user'; gimmick: UserGimmick | null; scenarioId: string };

interface Draft {
  name: string;
  from: number;
  to: number;
  choices: GimmickChoiceEdit[];
  reason: string;
  memo: string;
}

const TURNS = Array.from({ length: 75 }, (_, i) => i + 1);
const turnOptions = TURNS.map((t) => ({ value: String(t), label: turnLabel(t) }));

function draftOf(t: EditTarget): Draft {
  if (t.kind === 'default') {
    const e = t.edit ?? editFromDefault(t.gimmick);
    const tm = t.gimmick.timing;
    return {
      name: t.gimmick.name,
      from: tm.kind === 'turns' ? tm.from : 1,
      to: tm.kind === 'turns' ? tm.to : 1,
      choices: e.choices.map((c) => ({ ...c })),
      reason: e.reason ?? t.gimmick.reason,
      memo: e.memo,
    };
  }
  const g = t.gimmick;
  return g
    ? {
        name: g.name,
        from: g.timing.from,
        to: g.timing.to,
        choices: g.choices.map((c) => ({ ...c })),
        reason: g.reason,
        memo: g.memo,
      }
    : { name: '', from: 1, to: 1, choices: [{ text: '', hidden: false }], reason: '', memo: '' };
}

const move = <T,>(list: readonly T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

/**
 * 기믹 공략 편집(GDE-04 사용자 편집): 추천 선택 순서 바꾸기·교체·추가·숨김, 이유 한 줄, 내 메모.
 * 기본 기믹은 [기본값으로]로 되돌리고, 사용자 기믹은 이름·시점도 고치고 지울 수 있다.
 */
export function GimmickEditor({
  target,
  onClose,
}: {
  target: EditTarget | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => setDraft(target ? draftOf(target) : null), [target]);
  if (!target || !draft) return <Drawer open={false} onClose={onClose} title="" />;

  const isUser = target.kind === 'user';
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const setChoice = (i: number, patch: Partial<GimmickChoiceEdit>) =>
    set({ choices: draft.choices.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const choices = draft.choices;
  const named = draft.name.trim().length > 0;
  const fail = () => toast.error(m.edit.saveFailed);

  const save = async () => {
    try {
      const cleaned = choices
        .filter((c) => c.text.trim())
        .map((c) => ({ ...c, text: c.text.trim() }));
      if (target.kind === 'default') {
        const base = target.edit?.base ?? editFromDefault(target.gimmick).base;
        await saveEdit(gimmickKey(target.gimmick), {
          choices: cleaned,
          reason:
            draft.reason.trim() && draft.reason.trim() !== target.gimmick.reason
              ? draft.reason.trim()
              : null,
          memo: draft.memo.trim(),
          base,
        });
      } else {
        await saveUserGimmick({
          id: target.gimmick?.id,
          scenarioId: target.gimmick?.scenarioId ?? target.scenarioId,
          name: draft.name.trim(),
          timing: {
            kind: 'turns',
            from: Math.min(draft.from, draft.to),
            to: Math.max(draft.from, draft.to),
          },
          choices: cleaned,
          reason: draft.reason.trim(),
          memo: draft.memo.trim(),
        });
      }
      toast.success(m.edit.saved);
      onClose();
    } catch {
      fail();
    }
  };
  const reset = async () => {
    if (target.kind !== 'default') return;
    try {
      await resetEdit(gimmickKey(target.gimmick));
      toast.success(m.edit.resetDone);
      onClose();
    } catch {
      fail();
    }
  };
  const remove = async () => {
    if (target.kind !== 'user' || !target.gimmick) return;
    try {
      await deleteUserGimmick(target.gimmick.id);
      toast.success(m.edit.deleted);
      onClose();
    } catch {
      fail();
    }
  };

  return (
    <Drawer
      docked
      open
      onClose={onClose}
      title={
        isUser && !target.gimmick ? m.edit.newTitle : m.edit.title(draft.name || m.edit.untitled)
      }
      footer={
        <div class="guides-row">
          <Button
            variant="primary"
            icon="check"
            disabled={isUser && !named}
            onClick={() => void save()}
          >
            {m.edit.save}
          </Button>
          {target.kind === 'default' && target.edit && (
            <Button onClick={() => void reset()}>{m.edit.reset}</Button>
          )}
          {isUser && target.gimmick && (
            <Button variant="danger" icon="trash" onClick={() => void remove()}>
              {m.edit.remove}
            </Button>
          )}
        </div>
      }
    >
      <div class="guides-detail" data-testid="gimmick-editor">
        {isUser && (
          <>
            <Field label={m.edit.name}>
              {(id) => (
                <Input
                  id={id}
                  value={draft.name}
                  maxLength={40}
                  onChange={(v) => set({ name: v })}
                />
              )}
            </Field>
            <div class="guides-row">
              <div class="guides-select">
                <Field label={m.edit.from}>
                  {(id) => (
                    <Select
                      id={id}
                      value={String(draft.from)}
                      options={turnOptions}
                      onChange={(v) => set({ from: Number(v) })}
                    />
                  )}
                </Field>
              </div>
              <div class="guides-select">
                <Field label={m.edit.to}>
                  {(id) => (
                    <Select
                      id={id}
                      value={String(draft.to)}
                      options={turnOptions}
                      onChange={(v) => set({ to: Number(v) })}
                    />
                  )}
                </Field>
              </div>
            </div>
          </>
        )}
        <section>
          <h3>{m.scenario.choices}</h3>
          {target.kind === 'default' && (
            <p class="guides-text uma-muted">{m.edit.defaultChoices(target.gimmick.choices)}</p>
          )}
          <ol class="guides-edit-choices">
            {choices.map((c, i) => (
              <li key={i} class="guides-row">
                <div class="guides-edit-text">
                  <Input
                    value={c.text}
                    maxLength={40}
                    aria-label={m.edit.choice(i + 1)}
                    onChange={(v) => setChoice(i, { text: v })}
                  />
                </div>
                <IconButton
                  icon="chevron-up"
                  label={m.edit.up}
                  size="sm"
                  disabled={i === 0}
                  onClick={() => set({ choices: move(choices, i, -1) })}
                />
                <IconButton
                  icon="chevron-down"
                  label={m.edit.down}
                  size="sm"
                  disabled={i === choices.length - 1}
                  onClick={() => set({ choices: move(choices, i, 1) })}
                />
                <Checkbox
                  checked={c.hidden}
                  label={m.edit.hide}
                  onChange={(v) => setChoice(i, { hidden: v })}
                />
                <IconButton
                  icon="trash"
                  label={m.edit.removeChoice}
                  size="sm"
                  onClick={() => set({ choices: choices.filter((_, k) => k !== i) })}
                />
              </li>
            ))}
          </ol>
          <div>
            <Button
              size="sm"
              icon="plus"
              disabled={choices.length >= MAX_EDIT_CHOICES}
              onClick={() => set({ choices: [...choices, { text: '', hidden: false }] })}
            >
              {m.edit.addChoice}
            </Button>
          </div>
        </section>
        <Field label={m.edit.reason} help={m.edit.reasonHelp}>
          {(id) => (
            <Input
              id={id}
              value={draft.reason}
              maxLength={80}
              onChange={(v) => set({ reason: v })}
            />
          )}
        </Field>
        <Field label={m.edit.memo}>
          {(id) => (
            <Input id={id} value={draft.memo} maxLength={200} onChange={(v) => set({ memo: v })} />
          )}
        </Field>
      </div>
    </Drawer>
  );
}
