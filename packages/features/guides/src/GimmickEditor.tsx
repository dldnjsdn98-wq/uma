import { useEffect, useRef, useState } from 'preact/hooks';
import {
  gimmickKey,
  MAX_EDIT_CHOICES,
  STAT_KEYS,
  turnLabel,
  type GimmickChoiceEdit,
} from '@uma/domain/guides';
import { GIMMICK_CHOICE_MAX, type GimmickAction } from '@uma/schema/data';
import { Button, Checkbox, Drawer, Field, IconButton, Input, Select, toast } from '@uma/ui';
import { deleteUserGimmick, resetEdit, saveEdit, saveUserGimmick } from './gimmick-actions.ts';
import {
  actionKey,
  draftOf,
  move,
  setAction,
  toEdit,
  toUserGimmick,
  type EditTarget,
  type GimmickDraft,
} from './gimmick-draft.ts';
import { m } from './messages.ts';

const TURNS = Array.from({ length: 75 }, (_, i) => i + 1);
const turnOptions = TURNS.map((t) => ({ value: String(t), label: turnLabel(t) }));

const ACTIONS: readonly GimmickAction[] = [
  { kind: 'rest' },
  { kind: 'outing' },
  { kind: 'race' },
  { kind: 'training' },
  ...STAT_KEYS.map((stat) => ({ kind: 'training', stat }) as const),
];
const actionLabel = (a: GimmickAction) =>
  a.kind === 'training' && a.stat
    ? m.edit.trainingOf(m.targets.stats[a.stat])
    : m.edit.action[a.kind];
const actionOptions = [
  { value: '', label: m.edit.actionNone },
  ...ACTIONS.map((a) => ({ value: actionKey(a), label: actionLabel(a) })),
];

/** 그 턴에 할 행동: 추천 하나와 대안 하나. 추천을 정해야 대안을 고를 수 있다 */
function ActionFields({
  actions,
  onChange,
}: {
  actions: GimmickAction[];
  onChange: (actions: GimmickAction[]) => void;
}) {
  return (
    <div class="guides-row">
      {([0, 1] as const).map((i) => {
        const current = actions[i];
        if (i === 1 && !actions.length) return null;
        return (
          <div key={i} class="guides-select">
            <Field label={m.edit.actions[i]!} help={i === 0 ? m.edit.actionsHelp : undefined}>
              {(id) => (
                <Select
                  id={id}
                  value={current ? actionKey(current) : ''}
                  options={actionOptions}
                  onChange={(v) =>
                    onChange(setAction(actions, i, ACTIONS.find((a) => actionKey(a) === v) ?? null))
                  }
                />
              )}
            </Field>
          </div>
        );
      })}
    </div>
  );
}

function TurnSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (turn: number) => void;
}) {
  return (
    <div class="guides-select">
      <Field label={label}>
        {(id) => (
          <Select
            id={id}
            value={String(value)}
            options={turnOptions}
            onChange={(v) => onChange(Number(v))}
          />
        )}
      </Field>
    </div>
  );
}

/** 추천 선택 목록: 글 고치기·순서·숨김·빼기·추가. defaults = 기본 기믹의 추천(사용자 기믹은 null) */
function ChoiceList({
  choices,
  defaults,
  onChange,
}: {
  choices: GimmickChoiceEdit[];
  defaults: readonly string[] | null;
  onChange: (choices: GimmickChoiceEdit[]) => void;
}) {
  const patch = (i: number, p: Partial<GimmickChoiceEdit>) =>
    onChange(choices.map((c, k) => (k === i ? { ...c, ...p } : c)));
  return (
    <section>
      <h3>{m.scenario.choices}</h3>
      {defaults && <p class="guides-text uma-muted">{m.edit.defaultChoices(defaults)}</p>}
      <ol class="guides-edit-choices">
        {choices.map((c, i) => (
          <li key={i} class="guides-row">
            <div class="guides-edit-text">
              <Input
                value={c.text}
                maxLength={GIMMICK_CHOICE_MAX}
                aria-label={m.edit.choice(i + 1)}
                onChange={(v) => patch(i, { text: v })}
              />
            </div>
            <IconButton
              icon="chevron-up"
              label={m.edit.up}
              size="sm"
              disabled={i === 0}
              onClick={() => onChange(move(choices, i, -1))}
            />
            <IconButton
              icon="chevron-down"
              label={m.edit.down}
              size="sm"
              disabled={i === choices.length - 1}
              onClick={() => onChange(move(choices, i, 1))}
            />
            <Checkbox
              checked={c.hidden}
              label={m.edit.hide}
              onChange={(v) => patch(i, { hidden: v })}
            />
            <IconButton
              icon="trash"
              label={m.edit.removeChoice}
              size="sm"
              onClick={() => onChange(choices.filter((_, k) => k !== i))}
            />
          </li>
        ))}
      </ol>
      <div>
        <Button
          size="sm"
          icon="plus"
          disabled={choices.length >= MAX_EDIT_CHOICES}
          onClick={() => onChange([...choices, { text: '', hidden: false }])}
        >
          {m.edit.addChoice}
        </Button>
      </div>
    </section>
  );
}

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
  const [draft, setDraft] = useState<GimmickDraft | null>(null);
  /** 저장소 작업 중. ref는 버튼이 다시 그려지기 전의 두 번째 누름까지 막는다 */
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  useEffect(() => setDraft(target ? draftOf(target) : null), [target]);
  if (!target || !draft) return <Drawer open={false} onClose={onClose} title="" />;

  const isUser = target.kind === 'user';
  /** 이미 저장된 사용자 기믹(지울 수 있다) */
  const stored = isUser ? target.gimmick : null;
  const set = (patch: Partial<GimmickDraft>) => setDraft({ ...draft, ...patch });
  const named = draft.name.trim().length > 0;
  /** 저장소 작업 하나: 되면 알리고 닫고, 안 되면 알리고 열어 둔다 */
  const run = async (action: () => Promise<unknown>, done: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
      toast.success(done);
      onClose();
    } catch {
      toast.error(m.edit.saveFailed);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const save = () =>
    void run(
      () =>
        target.kind === 'default'
          ? saveEdit(gimmickKey(target.gimmick), toEdit(draft, target))
          : saveUserGimmick(toUserGimmick(draft, target)),
      m.edit.saved,
    );

  return (
    <Drawer
      docked
      open
      onClose={onClose}
      title={
        isUser && !target.gimmick ? m.edit.newTitle : m.edit.title(draft.name || m.edit.untitled)
      }
      footer={
        <div class="guides-actions">
          <Button
            variant="primary"
            size="lg"
            block
            disabled={busy || (isUser && !named)}
            onClick={save}
          >
            {m.edit.save}
          </Button>
          {target.kind === 'default' && target.edit && (
            <Button
              block
              disabled={busy}
              onClick={() =>
                void run(() => resetEdit(gimmickKey(target.gimmick)), m.edit.resetDone)
              }
            >
              {m.edit.reset}
            </Button>
          )}
          {stored && (
            <Button
              variant="danger"
              block
              disabled={busy}
              onClick={() => void run(() => deleteUserGimmick(stored.id), m.edit.deleted)}
            >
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
              <TurnSelect
                label={m.edit.from}
                value={draft.from}
                onChange={(from) => set({ from })}
              />
              <TurnSelect label={m.edit.to} value={draft.to} onChange={(to) => set({ to })} />
            </div>
          </>
        )}
        <ChoiceList
          choices={draft.choices}
          defaults={target.kind === 'default' ? target.gimmick.choices : null}
          onChange={(choices) => set({ choices })}
        />
        {(target.kind === 'user' || target.gimmick.timing.kind === 'turns') && (
          <ActionFields actions={draft.actions} onChange={(actions) => set({ actions })} />
        )}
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
