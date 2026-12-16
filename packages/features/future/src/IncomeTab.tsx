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
import {
  RESOURCE_KEYS,
  addDays,
  expandIncome,
  incomeByCategory,
  type IncomeEntry,
} from '@uma/domain/income';
import { changedFields, editIncomeId } from './overrides.ts';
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
import { CATEGORY_LABEL, GROUP_LABEL, fmtDate, m } from './messages.ts';
import {
  dateResolver,
  estimatedTip,
  incomeState,
  incomeWithOverrides,
  type FutureData,
  originalIncome,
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
              phone: { under: 'label' },
              sortValue: (r) => groupOrder(r.group),
              cell: (r) => (r.group ? <Badge tone="neutral">{GROUP_LABEL[r.group]}</Badge> : null),
            },
            ...RESOURCE_KEYS.map((k) => ({
              key: k,
              header: m.resShort[k],
              numeric: true,
              // 폰: 쥬얼만 열로(UI 점검 #05)
              ...(k === 'jewels' ? {} : { phone: { under: 'label', label: true } as const }),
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
      <Drawer
        open={selected.value !== null}
        onClose={() => (selected.value = null)}
        title={selected.value ? CATEGORY_LABEL[selected.value] : ''}
      >
        <Table
          caption={m.income.detail}
          rows={detail.map((e, i) => ({ ...e, key: `${e.sourceId}-${e.date}-${i}` }))}
          rowKey={(e) => e.key}
          onRowClick={(e) => (editing.value = e)}
          columns={[
            {
              key: 'date',
              header: m.income.date,
              sortValue: (e) => e.date,
              cell: (e) => fmtDate(e.date, base),
            },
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

/**
 * 수입 항목 고치기·숨기기(FUT-02). 날짜가 정해진 항목만 고친다(매일·매주·매월 규칙은 안내만).
 * 데이터 항목은 'editIncome' 오버라이드로, 내가 추가한 항목은 그 항목을 바로 고친다.
 */
function EditIncomeDrawer({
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
  const run = (fn: () => Promise<unknown>, msg: string) =>
    void fn()
      .then(() => {
        toast.show(msg);
        onClose();
      })
      .catch(() => toast.error(m.actions.saveFailed));
  const save = () => {
    if (!date.value) return;
    if (own?.kind === 'income')
      run(
        () => store.put(own.id, { ...own, date: date.value!, reward: reward.value }),
        m.actions.saved,
      );
    else {
      // 바꾼 필드만 저장한다(보상만 고치면 날짜는 예상일 그대로 데이터·보정을 따른다)
      const form = { date: date.value, reward: reward.value };
      const patch = original ? changedFields(original, form) : form;
      if (!Object.keys(patch).length)
        run(() => (existing ? store.delete(existing.id) : Promise.resolve()), m.actions.saved);
      else
        run(
          () =>
            // 옛 id로 저장된 고치기(픽업 id 변경 전)가 있으면 그 기록을 고친다
            store.put(existing?.id ?? editIncomeId(entry.sourceId), {
              id: existing?.id ?? editIncomeId(entry.sourceId),
              kind: 'editIncome',
              target: entry.sourceId,
              ...patch,
            }),
          m.actions.saved,
        );
    }
  };
  const hide = () =>
    own
      ? run(() => store.delete(own.id), m.overrides.undone)
      : run(() => {
          const id = createId('hide-');
          return store.put(id, { id, kind: 'hide', target: entry.sourceId });
        }, m.actions.hidden);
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
                onClick={() => run(() => store.delete(existing.id), m.overrides.undone)}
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
          <Badge icon="info">{m.overrides.editHelp}</Badge>
        </div>
      ) : (
        <EmptyState icon="info" title={m.overrides.editDaily} />
      )}
    </Drawer>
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
