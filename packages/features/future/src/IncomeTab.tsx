import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import {
  INCOME_CATEGORY_GROUP,
  INCOME_GROUPS,
  type IncomeCategory,
  type IncomeGroup,
  type Resources,
} from '@uma/schema/data';
import {
  RESOURCE_KEYS,
  addDays,
  expandIncome,
  incomeByCategory,
  type IncomeEntry,
} from '@uma/domain/income';
import { krCalibration } from '@uma/feature-shell/selectors';
import { Badge, Button, Drawer, EmptyState, Table, ThemeProvider } from '@uma/ui';
import { keepDates } from './keep-dates.tsx';
import { CATEGORY_LABEL, GROUP_LABEL, fmtDate, m } from './messages.ts';
import {
  dateResolver,
  incomeState,
  incomeWithOverrides,
  type FutureData,
  originalIncome,
} from './model.ts';
import { EstimatedBadge, PhoneResources } from './rewards.tsx';
import type { FutureOverride, FuturePlan } from './store.ts';
import { DateField, FieldGrid } from './fields.tsx';
import { AddIncomeDrawer, EditIncomeDrawer } from './IncomeForms.tsx';

type Row = {
  id: IncomeCategory | 'total';
  label: string;
  group: IncomeGroup | null;
  total: Resources;
  count: number;
};

const groupOrder = (g: IncomeGroup | null) => (g ? INCOME_GROUPS.indexOf(g) : INCOME_GROUPS.length);

/** 카테고리별 행(분류 → 쥬얼 많은 순)과 맨 아래 총합 행 */
function categoryRows(by: ReturnType<typeof incomeByCategory>): Row[] {
  return [
    ...by.rows
      .map((r) => ({
        id: r.category,
        label: CATEGORY_LABEL[r.category],
        group: INCOME_CATEGORY_GROUP[r.category],
        total: r.total,
        count: r.count,
      }))
      .sort((a, b) => groupOrder(a.group) - groupOrder(b.group) || b.total.jewels - a.total.jewels),
    {
      id: 'total',
      label: m.income.total,
      group: null,
      total: by.total,
      count: by.rows.reduce((s, r) => s + r.count, 0),
    },
  ];
}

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
  const calibration = krCalibration.value;
  const entries = useMemo(
    () =>
      range
        ? expandIncome(
            incomeWithOverrides(data, overrides),
            incomeState(plan, base),
            range,
            dateResolver(data, calibration),
          )
        : [],
    [data, plan, overrides, range?.from, range?.to, base, calibration],
  );
  const by = range ? incomeByCategory(entries, range.from, range.to) : null;
  const rows = by ? categoryRows(by) : [];
  const editing = useSignal<IncomeEntry | null>(null);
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
          caption={m.calc.income}
          rows={rows}
          rowKey={(r) => r.id}
          selectedKey={selected.value}
          onRowClick={(r) => (selected.value = r.id === 'total' ? null : r.id)}
          columns={[
            {
              key: 'label',
              header: m.income.category,
              cell: (r) => (
                <>
                  {r.id === 'total' ? <strong>{r.label}</strong> : r.label}
                  <PhoneResources value={r.total} />
                </>
              ),
            },
            {
              key: 'group',
              header: m.income.group,
              phone: { under: 'label' },
              sortValue: (r) => groupOrder(r.group),
              cell: (r) => (r.group ? <Badge tone="neutral">{GROUP_LABEL[r.group]}</Badge> : null),
            },
            ...RESOURCE_KEYS.map((k) => ({
              key: k,
              header: m.resShort[k],
              numeric: true,
              // 폰: 쥬얼만 열로(UI 점검 #05), 나머지는 수입원 아래 한 줄로
              ...(k === 'jewels' ? {} : { phone: 'hide' as const }),
              sortValue: (r: Row) => r.total[k],
              cell: (r: Row) => m.n(r.total[k]),
            })),
            {
              key: 'count',
              header: m.income.count,
              numeric: true,
              phone: 'hide',
              cell: (r) => m.n(r.count),
            },
          ]}
          empty={<EmptyState icon="receipt" title={m.income.empty} />}
        />
      </ThemeProvider>
      <div>
        <Button variant="ghost" icon="plus" onClick={() => (adding.value = true)}>
          {m.income.addItem}
        </Button>
      </div>
      <IncomeDetailDrawer
        data={data}
        category={selected.value}
        entries={entries}
        base={base}
        onEdit={(e) => (editing.value = e)}
        onClose={() => (selected.value = null)}
      />
      <AddIncomeDrawer open={adding.value} onClose={() => (adding.value = false)} />
      {editing.value && (
        <EditIncomeDrawer
          key={editing.value.sourceId + editing.value.date}
          entry={editing.value}
          original={originalIncome(data, overrides, plan, base, editing.value.sourceId)}
          data={data}
          overrides={overrides}
          onClose={() => (editing.value = null)}
        />
      )}
    </div>
  );
}

/** 고른 수입원의 항목 목록. 줄을 누르면 고치기를 연다 */
function IncomeDetailDrawer({
  data,
  category,
  entries,
  base,
  onEdit,
  onClose,
}: {
  data: FutureData;
  category: IncomeCategory | null;
  entries: IncomeEntry[];
  base: string;
  onEdit: (e: IncomeEntry) => void;
  onClose: () => void;
}) {
  // '예상' 배지 툴팁(근거)용: 수입 항목 id → 원본 날짜
  const itemDates = useMemo(() => new Map(data.income.items.map((i) => [i.id, i.dates])), [data]);
  const detail = category ? entries.filter((e) => e.category === category) : [];
  return (
    <Drawer
      open={category !== null}
      onClose={onClose}
      title={category ? CATEGORY_LABEL[category] : ''}
    >
      <Table
        caption={m.income.detail}
        rows={detail.map((e, i) => ({ ...e, key: `${e.sourceId}-${e.date}-${i}` }))}
        rowKey={(e) => e.key}
        onRowClick={onEdit}
        columns={[
          {
            key: 'date',
            header: m.income.date,
            sortValue: (e) => e.date,
            cell: (e) => keepDates(fmtDate(e.date, base)),
          },
          {
            key: 'name',
            header: m.income.itemName,
            cell: (e) => (
              <span class="future-cell">
                {e.name}
                {e.estimated && <EstimatedBadge dates={itemDates.get(e.sourceId)} />}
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
  );
}
