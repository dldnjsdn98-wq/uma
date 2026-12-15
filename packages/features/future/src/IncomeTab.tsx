import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { createId } from '@uma/core';
import { keyedStore } from '@uma/runtime';
import {
  INCOME_CATEGORY_GROUP,
  INCOME_GROUPS,
  type IncomeCategory,
  type IncomeGroup,
  type Resources,
} from '@uma/schema/data';
import { RESOURCE_KEYS, addDays, expandIncome, incomeByCategory } from '@uma/domain/income';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  Field,
  Input,
  Table,
  ThemeProvider,
  toast,
} from '@uma/ui';
import { CATEGORY_LABEL, GROUP_LABEL, m } from './messages.ts';
import {
  dateResolver,
  estimatedTip,
  incomeState,
  incomeWithOverrides,
  type FutureData,
} from './model.ts';
import { futureOverridesStore, type FutureOverride, type FuturePlan } from './store.ts';
import { DateField, FieldGrid, NumberField } from './fields.tsx';

type Row = {
  id: IncomeCategory | 'total';
  label: string;
  group: IncomeGroup | null;
  total: Resources;
  count: number;
};

const groupOrder = (g: IncomeGroup | null) => (g ? INCOME_GROUPS.indexOf(g) : INCOME_GROUPS.length);

/** 기간 수입 계산기(FUT-05). 시트 '기간 사료 계산기'처럼 시작일·끝일을 모두 포함한다. */
export function IncomeTab({
  data,
  plan,
  overrides,
  base,
}: {
  data: FutureData;
  plan: FuturePlan;
  overrides: readonly FutureOverride[];
  base: string;
}) {
  // 기본: 오늘(기준일)부터 30일, 오늘 받는 보상도 포함
  const from = useSignal<string | null>(base);
  const to = useSignal<string | null>(addDays(base, 29));
  const selected = useSignal<IncomeCategory | null>(null);
  const adding = useSignal(false);
  const range =
    from.value && to.value && from.value <= to.value
      ? { from: addDays(from.value, -1), to: to.value }
      : null;
  // '예상' 배지 툴팁(근거)용: 수입 항목 id → 원본 날짜
  const itemDates = useMemo(() => new Map(data.income.items.map((i) => [i.id, i.dates])), [data]);
  const entries = useMemo(
    () =>
      range
        ? expandIncome(
            incomeWithOverrides(data, overrides),
            incomeState(plan, base),
            range,
            dateResolver(data),
          )
        : [],
    [data, plan, overrides, range?.from, range?.to, base],
  );
  const by = range ? incomeByCategory(entries, range.from, range.to) : null;
  const rows: Row[] = by
    ? [
        ...by.rows
          .map((r) => ({
            id: r.category,
            label: CATEGORY_LABEL[r.category],
            group: INCOME_CATEGORY_GROUP[r.category],
            total: r.total,
            count: r.count,
          }))
          .sort(
            (a, b) => groupOrder(a.group) - groupOrder(b.group) || b.total.jewels - a.total.jewels,
          ),
        {
          id: 'total' as const,
          label: m.income.total,
          group: null,
          total: by.total,
          count: by.rows.reduce((s, r) => s + r.count, 0),
        },
      ]
    : [];
  const detail = selected.value ? entries.filter((e) => e.category === selected.value) : [];
  return (
    <div class="future-stack">
      <FieldGrid>
        <DateField
          label={m.income.from}
          help={m.income.rangeHelp}
          value={from.value}
          testId="income-from"
          onChange={(v) => (from.value = v)}
        />
        <DateField
          label={m.income.to}
          value={to.value}
          testId="income-to"
          onChange={(v) => (to.value = v)}
        />
      </FieldGrid>
      <ThemeProvider density="compact">
        <Table<Row>
          caption={m.tabs.income}
          rows={rows}
          rowKey={(r) => r.id}
          selectedKey={selected.value}
          onRowClick={(r) => (selected.value = r.id === 'total' ? null : r.id)}
          columns={[
            {
              key: 'label',
              header: m.income.category,
              cell: (r) => (r.id === 'total' ? <strong>{r.label}</strong> : r.label),
            },
            {
              key: 'group',
              header: m.income.group,
              sortValue: (r) => groupOrder(r.group),
              cell: (r) => (r.group ? <Badge tone="neutral">{GROUP_LABEL[r.group]}</Badge> : null),
            },
            ...RESOURCE_KEYS.map((k) => ({
              key: k,
              header: m.resShort[k],
              numeric: true,
              sortValue: (r: Row) => r.total[k],
              cell: (r: Row) => m.n(r.total[k]),
            })),
            { key: 'count', header: m.income.count, numeric: true, cell: (r) => m.n(r.count) },
          ]}
          empty={<EmptyState icon="receipt" title={m.income.empty} />}
        />
      </ThemeProvider>
      <div>
        <Button variant="ghost" icon="plus" onClick={() => (adding.value = true)}>
          {m.income.addItem}
        </Button>
      </div>
      <Drawer
        open={selected.value !== null}
        onClose={() => (selected.value = null)}
        title={selected.value ? CATEGORY_LABEL[selected.value] : ''}
      >
        <Table
          caption={m.income.detail}
          rows={detail.map((e, i) => ({ ...e, key: `${e.sourceId}-${e.date}-${i}` }))}
          rowKey={(e) => e.key}
          columns={[
            { key: 'date', header: m.income.date, cell: (e) => e.date },
            {
              key: 'name',
              header: m.income.itemName,
              cell: (e) => (
                <span class="future-cell">
                  {e.name}
                  {e.estimated && (
                    <Badge tone="warn" title={estimatedTip(itemDates.get(e.sourceId))}>
                      {m.badge.estimated}
                    </Badge>
                  )}
                </span>
              ),
            },
            {
              key: 'reward',
              header: m.income.total,
              numeric: true,
              cell: (e) =>
                RESOURCE_KEYS.filter((k) => e.reward[k])
                  .map((k) => `${m.resShort[k]} ${m.n(e.reward[k])}`)
                  .join(', '),
            },
          ]}
        />
      </Drawer>
      <AddIncomeDrawer open={adding.value} onClose={() => (adding.value = false)} />
    </div>
  );
}

function AddIncomeDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const name = useSignal('');
  const date = useSignal<string | null>(null);
  const reward = useSignal<Resources>({ jewels: 0, charTickets: 0, supportTickets: 0, shards: 0 });
  const save = async () => {
    if (!name.value.trim() || !date.value) return;
    const id = createId('user-income-');
    await keyedStore(futureOverridesStore).put(id, {
      id,
      kind: 'income',
      name: name.value.trim().slice(0, 80),
      date: date.value,
      reward: reward.value,
    });
    toast.success(m.actions.added);
    name.value = '';
    onClose();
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
        <FieldGrid>
          {RESOURCE_KEYS.map((k) => (
            <NumberField
              key={k}
              label={m.res[k]}
              value={reward.value[k]}
              onChange={(v) => (reward.value = { ...reward.value, [k]: v ?? 0 })}
            />
          ))}
        </FieldGrid>
      </div>
    </Drawer>
  );
}
