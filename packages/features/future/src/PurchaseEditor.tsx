import { useSignal } from '@preact/signals';
import { createId } from '@uma/core';
import type { PersistedValue } from '@uma/runtime';
import type { FuturePackage } from '@uma/schema/data';
import { Badge, Button, Field, IconButton, Select, Table, toast } from '@uma/ui';
import { futureData } from './data.ts';
import { m } from './messages.ts';
import type { FuturePlan, PurchaseEntryValue } from './store.ts';
import { DateField, FieldGrid, NumberField } from './fields.tsx';

/** 패키지 구매 일정 편집(FUT-01): 패키지, 기간(시작~끝), 횟수(기간형만). 여러 줄 */
export function PurchaseEditor({ plan }: { plan: PersistedValue<FuturePlan> }) {
  const packages = futureData.value?.income.packages ?? [];
  const entries = plan.value.value.purchases;
  const pkgId = useSignal<string>(packages[0]?.id ?? '');
  const from = useSignal<string | null>(null);
  const to = useSignal<string | null>(null);
  const count = useSignal<number | null>(null);
  const pkgOf = (id: string): FuturePackage | undefined => packages.find((p) => p.id === id);
  const save = (next: PurchaseEntryValue[]) =>
    void plan
      .update((c) => ({ ...c, purchases: next }))
      .catch(() => toast.error(m.actions.saveFailed));
  const selected = pkgOf(pkgId.value);
  const periodic = selected?.effect.kind === 'dailyJewels';
  const invalid = !selected || (from.value !== null && to.value !== null && from.value > to.value);
  const add = () => {
    if (invalid) return;
    save([
      ...entries,
      {
        id: createId('buy-'),
        packageId: pkgId.value,
        from: from.value,
        to: to.value,
        count: periodic ? count.value : null,
      },
    ]);
    toast.success(m.actions.added);
  };
  return (
    <div class="future-stack" data-testid="future-purchases">
      <Table<PurchaseEntryValue>
        caption={m.purchase.title}
        rows={entries}
        rowKey={(e) => e.id}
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
                onClick={() => save(entries.filter((x) => x.id !== e.id))}
              />
            ),
          },
        ]}
        empty={<Badge>{m.purchase.none}</Badge>}
      />
      <FieldGrid>
        <Field label={m.purchase.package}>
          {(id) => (
            <Select
              id={id}
              label={m.purchase.package}
              value={pkgId.value}
              onChange={(v) => (pkgId.value = v)}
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
            value={count.value}
            onChange={(v) => (count.value = v)}
          />
        )}
      </FieldGrid>
      <div>
        <Button icon="plus" onClick={add} disabled={invalid} data-testid="purchase-add">
          {m.actions.add}
        </Button>
      </div>
    </div>
  );
}
