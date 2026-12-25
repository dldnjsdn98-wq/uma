/** 수입 항목 고치기·추가 입력(FUT-02) */
import { useSignal } from '@preact/signals';
import { createId } from '@uma/core';
import { keyedStore } from '@uma/runtime';
import type { Resources } from '@uma/schema/data';
import { ZERO, type IncomeEntry } from '@uma/domain/income';
import { Badge, Button, Drawer, EmptyState, Field, Input } from '@uma/ui';
import { m } from './messages.ts';
import { estimatedTip, type FutureData } from './model.ts';
import { futureOverridesStore, type FutureOverride } from './store.ts';
import { DateField, ResourceFields } from './fields.tsx';
import { changedFields, editIncomeId } from './overrides.ts';
import { notifySaved, saveEdit } from './override-actions.ts';

/**
 * 수입 항목 고치기·숨기기(FUT-02). 날짜가 정해진 항목만 고친다(매일·매주·매월 규칙은 안내만).
 * 데이터 항목은 'editIncome' 오버라이드로, 내가 추가한 항목은 그 항목을 바로 고친다.
 */
export function EditIncomeDrawer({
  entry,
  original,
  data,
  overrides,
  onClose,
}: {
  entry: IncomeEntry;
  /** 고치기 전 날짜·보상. 바뀐 필드만 저장하려고 비교한다 */
  original: { date: string; reward: Resources } | null;
  data: FutureData;
  overrides: readonly FutureOverride[];
  onClose: () => void;
}) {
  const store = keyedStore(futureOverridesStore);
  const own = overrides.find((o) => o.kind === 'income' && o.id === entry.sourceId);
  const item = data.income.items.find((i) => i.id === entry.sourceId);
  const existing = overrides.find((o) => o.kind === 'editIncome' && o.target === entry.sourceId);
  const editable = Boolean(own || item);
  const date = useSignal<string | null>(entry.date);
  const reward = useSignal<Resources>(entry.reward);
  const run = (job: Promise<unknown>, msg: string) => notifySaved(job, msg, onClose);
  const save = () => {
    if (!date.value) return;
    const form = { date: date.value, reward: reward.value };
    if (own?.kind === 'income') {
      run(store.put(own.id, { ...own, ...form }), m.actions.saved);
      return;
    }
    // 바꾼 필드만 저장한다(보상만 고치면 날짜는 예상일 그대로 데이터·보정을 따른다)
    const patch = original ? changedFields(original, form) : form;
    run(
      saveEdit(existing, patch, {
        id: editIncomeId(entry.sourceId),
        kind: 'editIncome',
        target: entry.sourceId,
        ...patch,
      }),
      m.actions.saved,
    );
  };
  const hide = () => {
    if (own) {
      run(store.delete(own.id), m.overrides.undone);
      return;
    }
    const id = createId('hide-');
    run(store.put(id, { id, kind: 'hide', target: entry.sourceId }), m.actions.hidden);
  };
  return (
    <Drawer
      open
      onClose={onClose}
      title={entry.name}
      footer={
        editable ? (
          <div class="future-inline">
            <Button variant="primary" icon="check" disabled={!date.value} onClick={save}>
              {m.actions.save}
            </Button>
            {existing && (
              <Button
                variant="ghost"
                onClick={() => run(store.delete(existing.id), m.overrides.undone)}
              >
                {m.actions.restore}
              </Button>
            )}
            <Button variant="ghost" icon="trash" onClick={hide}>
              {own ? m.overrides.remove : m.actions.hide}
            </Button>
          </div>
        ) : undefined
      }
    >
      {editable ? (
        <div class="future-stack">
          {entry.rankBased && <Badge tone="warn">{m.overrides.editRank}</Badge>}
          <DateField label={m.income.date} value={date.value} onChange={(v) => (date.value = v)} />
          {entry.estimated && item && (
            <dl class="future-dl">
              <dt>{m.badge.basis}</dt>
              <dd>{estimatedTip(item.dates)}</dd>
            </dl>
          )}
          <ResourceFields value={reward.value} onChange={(v) => (reward.value = v)} />
          <Badge icon="info">{m.overrides.editHelp}</Badge>
        </div>
      ) : (
        <EmptyState icon="info" title={m.overrides.editDaily} />
      )}
    </Drawer>
  );
}

export function AddIncomeDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const name = useSignal('');
  const date = useSignal<string | null>(null);
  const reward = useSignal<Resources>(ZERO);
  const save = () => {
    if (!name.value.trim() || !date.value) return;
    const id = createId('user-income-');
    const job = keyedStore(futureOverridesStore).put(id, {
      id,
      kind: 'income',
      name: name.value.trim().slice(0, 80),
      date: date.value,
      reward: reward.value,
    });
    const done = () => {
      name.value = '';
      onClose();
    };
    notifySaved(job, m.actions.added, done, 'success');
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={m.income.addItem}
      footer={
        <Button
          variant="primary"
          icon="plus"
          disabled={!name.value.trim() || !date.value}
          onClick={save}
        >
          {m.actions.add}
        </Button>
      }
    >
      <div class="future-stack">
        <Field label={m.income.itemName}>
          {(id) => (
            <Input id={id} value={name.value} maxLength={80} onChange={(v) => (name.value = v)} />
          )}
        </Field>
        <DateField label={m.income.date} value={date.value} onChange={(v) => (date.value = v)} />
        <ResourceFields value={reward.value} onChange={(v) => (reward.value = v)} />
      </div>
    </Drawer>
  );
}
