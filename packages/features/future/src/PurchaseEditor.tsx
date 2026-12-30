import { useSignal } from '@preact/signals';
import { createId } from '@uma/core';
import type { PersistedValue } from '@uma/runtime';
import type { FuturePackage } from '@uma/schema/data';
import { Button, Field, IconButton, Select, Table, toast } from '@uma/ui';
import { futureData } from './data.ts';
import { m } from './messages.ts';
import { notifySaved } from './override-actions.ts';
import type { FuturePlan, PurchaseEntryValue } from './store.ts';
import { DateField, FieldGrid, NumberField } from './fields.tsx';

/** 패키지 구매 일정 편집(FUT-01): 패키지, 기간(시작~끝), 횟수(기간형만). 여러 줄 */
export function PurchaseEditor({ plan }: { plan: PersistedValue<FuturePlan> }) {
  const packages = futureData.value?.income.packages ?? [];
  const entries = plan.value.value.purchases;
  /** 고른 패키지. 고르기 전(null)에는 첫 패키지다(자료가 화면보다 늦게 올 수 있다) */
  const picked = useSignal<string | null>(null);
  const currentPkg = () => picked.value ?? packages[0]?.id ?? '';
  const pkgId = currentPkg();
  const from = useSignal<string | null>(null);
  const to = useSignal<string | null>(null);
  const count = useSignal<number | null>(null);
  /** 고치는 중인 줄(없으면 새로 추가) */
  const editing = useSignal<string | null>(null);
  const saving = useSignal(false);
  const resetForm = () => {
    editing.value = null;
    from.value = null;
    to.value = null;
    count.value = null;
  };
  const startEdit = (e: PurchaseEntryValue) => {
    editing.value = e.id;
    picked.value = e.packageId;
    from.value = e.from;
    to.value = e.to;
    count.value = e.count;
  };
  const pkgOf = (id: string): FuturePackage | undefined => packages.find((p) => p.id === id);
  /** 그려 둔 목록이 아니라 저장된 최신 목록을 고친다(잇달아 고칠 때 앞의 변경을 되돌리지 않게, D460) */
  const save = (change: (cur: PurchaseEntryValue[]) => PurchaseEntryValue[]) =>
    plan.update((c) => ({ ...c, purchases: change(c.purchases) }));
  const selected = pkgOf(pkgId);
  const periodic = selected?.effect.kind === 'dailyJewels';
  const invalid = !selected || (from.value !== null && to.value !== null && from.value > to.value);
  const add = () => {
    if (invalid || saving.value) return;
    const row = {
      id: editing.value ?? createId('buy-'),
      packageId: pkgId,
      from: from.value,
      to: to.value,
      count: periodic ? count.value : null,
    };
    const msg = editing.value ? m.actions.saved : m.actions.added;
    // 저장이 끝나기 전에 다시 누르면 같은 줄이 두 번 들어간다
    saving.value = true;
    const job = save((cur) =>
      // 고치는 사이 지워진 줄이면(다른 탭) 입력을 잃지 않게 다시 넣는다
      cur.some((e) => e.id === row.id)
        ? cur.map((e) => (e.id === row.id ? row : e))
        : [...cur, row],
    ).finally(() => (saving.value = false));
    const sent = { edit: editing.value, count: count.value };
    // 저장하는 동안 다른 줄을 열거나 값을 바꿨으면 그 입력은 지우지 않는다
    const done = () => {
      const same =
        editing.value === sent.edit &&
        currentPkg() === row.packageId &&
        from.value === row.from &&
        to.value === row.to &&
        count.value === sent.count;
      if (same) resetForm();
    };
    notifySaved(job, msg, done, 'success');
  };
  return (
    <div class="future-stack" data-testid="future-purchases">
      <PurchaseTable
        entries={entries}
        pkgOf={pkgOf}
        selected={editing.value}
        onEdit={startEdit}
        onRemove={(id) => {
          if (editing.value === id) resetForm();
          save((cur) => cur.filter((x) => x.id !== id)).catch(() =>
            toast.error(m.actions.saveFailed),
          );
        }}
      />
      <FieldGrid>
        <Field label={m.purchase.package}>
          {(id) => (
            <Select
              id={id}
              label={m.purchase.package}
              value={pkgId}
              onChange={(v) => (picked.value = v)}
              options={packages.map((p) => ({ value: p.id, label: p.name }))}
            />
          )}
        </Field>
        <DateField
          label={m.purchase.from}
          help={m.purchase.fromHelp}
          value={from.value}
          testId="purchase-from"
          onChange={(v) => (from.value = v)}
        />
        <DateField
          label={m.purchase.to}
          help={m.purchase.toHelp}
          value={to.value}
          testId="purchase-to"
          onChange={(v) => (to.value = v)}
        />
        {periodic && (
          <NumberField
            label={m.purchase.count}
            help={m.purchase.countHelp(
              selected.effect.kind === 'dailyJewels' ? selected.effect.days : 0,
            )}
            allowEmpty
            min={1}
            max={99}
            testId="purchase-count"
            value={count.value}
            onChange={(v) => (count.value = v)}
          />
        )}
      </FieldGrid>
      <div class="future-inline">
        <Button
          icon={editing.value ? 'check' : 'plus'}
          onClick={add}
          disabled={invalid || saving.value}
          data-testid="purchase-add"
        >
          {editing.value ? m.actions.save : m.actions.add}
        </Button>
        {editing.value && (
          <Button variant="ghost" onClick={resetForm} data-testid="purchase-cancel">
            {m.actions.cancel}
          </Button>
        )}
      </div>
    </div>
  );
}

function PurchaseTable({
  entries,
  pkgOf,
  selected,
  onEdit,
  onRemove,
}: {
  entries: PurchaseEntryValue[];
  pkgOf: (id: string) => FuturePackage | undefined;
  selected: string | null;
  onEdit: (e: PurchaseEntryValue) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <Table<PurchaseEntryValue>
      caption={m.purchase.title}
      rows={entries}
      rowKey={(e) => e.id}
      selectedKey={selected}
      onRowClick={onEdit}
      columns={[
        {
          key: 'pkg',
          header: m.purchase.package,
          cell: (e) => (
            <span class="future-cell">
              <strong>{pkgOf(e.packageId)?.name ?? e.packageId}</strong>
              <small>{m.purchase.range(e.from, e.to)}</small>
            </span>
          ),
        },
        {
          key: 'count',
          header: m.purchase.count,
          numeric: true,
          cell: (e) =>
            pkgOf(e.packageId)?.effect.kind === 'dailyJewels'
              ? e.count === null
                ? m.purchase.repeat
                : m.purchase.times(e.count)
              : '',
        },
        {
          key: 'del',
          header: '',
          width: '3rem',
          cell: (e) => (
            <IconButton
              icon="trash"
              label={m.purchase.remove}
              size="sm"
              onClick={() => onRemove(e.id)}
            />
          ),
        },
      ]}
      empty={<span class="uma-muted">{m.purchase.none}</span>}
    />
  );
}
