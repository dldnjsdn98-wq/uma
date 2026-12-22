import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { todayKst } from '@uma/runtime';
import { FUTURE_EVENT_KINDS, type FutureEventKind } from '@uma/schema/data';
import {
  Badge,
  Chip,
  ChipGroup,
  EmptyState,
  Segmented,
  Switch,
  Table,
  ThemeProvider,
} from '@uma/ui';
import { EVENT_KIND_LABEL, fmtDate, m } from './messages.ts';
import { RewardCell } from './rewards.tsx';
import type { FutureOverride, FuturePlan } from './store.ts';
import { loadPickupNames, pickupNames } from './data.ts';
import { estimatedTip, type FutureData, type PlanView } from './model.ts';
import { eventRows, type EventRow } from './event-rows.ts';
import { EventCalendar } from './EventCalendar.tsx';
import { EventDrawer } from './EventDrawer.tsx';

/** 이벤트 미래시(FUT-03b): 한국 서버에 올 일정 전체, 목록·달력 */
export function EventsTab({
  data,
  view,
  plan,
  overrides,
}: {
  data: FutureData;
  view: PlanView;
  plan: FuturePlan;
  overrides: readonly FutureOverride[];
}) {
  const mode = useSignal<'list' | 'calendar'>('list');
  const kinds = useSignal<Set<FutureEventKind>>(new Set());
  const includePast = useSignal(false);
  const selected = useSignal<string | null>(null);
  const today = todayKst.value;
  const month = useSignal(today.slice(0, 7));

  const names = pickupNames.value;
  useEffect(() => {
    void loadPickupNames();
  }, []);
  const rows = useMemo(
    () => eventRows(data, view, plan, overrides, names, today),
    [data, view, plan, today, overrides, names],
  );

  const counts = new Map<FutureEventKind, number>();
  for (const r of rows) counts.set(r.e.kind, (counts.get(r.e.kind) ?? 0) + 1);
  const shown = rows
    .filter((r) => (includePast.value ? true : (r.end ?? r.date) >= today))
    .filter((r) => kinds.value.size === 0 || kinds.value.has(r.e.kind))
    .sort((a, b) => a.date.localeCompare(b.date));
  const sel = rows.find((r) => r.e.id === selected.value) ?? null;
  const toggle = (k: FutureEventKind) => {
    const next = new Set(kinds.value);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    kinds.value = next;
  };

  return (
    <div class="future-stack">
      <div class="future-inline">
        <Segmented
          label={m.events.view}
          value={mode.value}
          onChange={(v) => (mode.value = v)}
          items={[
            { value: 'list', label: m.events.list, icon: 'menu' },
            { value: 'calendar', label: m.events.calendar, icon: 'calendar' },
          ]}
        />
        <Switch
          label={m.events.includePast}
          checked={includePast.value}
          onChange={(v) => (includePast.value = v)}
        />
      </div>
      <ChipGroup label={m.events.kinds}>
        {FUTURE_EVENT_KINDS.filter((k) => counts.get(k)).map((k) => (
          <Chip
            key={k}
            selected={kinds.value.has(k)}
            count={counts.get(k)}
            onClick={() => toggle(k)}
          >
            {EVENT_KIND_LABEL[k]}
          </Chip>
        ))}
      </ChipGroup>
      {mode.value === 'list' ? (
        <EventTable
          rows={shown}
          today={today}
          selected={selected.value}
          onPick={(id) => (selected.value = id)}
        />
      ) : (
        <EventCalendar
          month={month.value}
          onMonth={(v) => (month.value = v)}
          rows={shown}
          today={today}
          onPick={(id) => (selected.value = id)}
        />
      )}
      <EventDrawer row={sel} today={today} onClose={() => (selected.value = null)} />
    </div>
  );
}

function EventTable({
  rows,
  today,
  selected,
  onPick,
}: {
  rows: EventRow[];
  today: string;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <ThemeProvider density="compact">
      <Table<EventRow>
        caption={m.tabs.events}
        rows={rows}
        rowKey={(r) => r.e.id}
        selectedKey={selected}
        onRowClick={(r) => onPick(r.e.id)}
        columns={[
          {
            key: 'date',
            header: m.events.date,
            width: '10rem',
            sortValue: (r) => r.date,
            cell: (r) => (
              <span class="future-cell">
                {fmtDate(r.date, today)}
                {r.estimated && (
                  <Badge tone="warn" title={estimatedTip(r.e.dates)}>
                    {m.badge.estimated}
                  </Badge>
                )}
              </span>
            ),
          },
          {
            key: 'name',
            header: m.events.name,
            cell: (r) => {
              const detail = r.e.course
                ? m.events.course(r.e.course.trackName, r.e.course.ground, r.e.course.distance)
                : r.e.summary;
              return (
                <span class="future-cell">
                  <small>{EVENT_KIND_LABEL[r.e.kind]}</small>
                  {r.e.name}
                  {r.overlap && (
                    <Badge tone="accent" icon="star">
                      {m.events.overlap}
                    </Badge>
                  )}
                  {detail && <small>{detail}</small>}
                </span>
              );
            },
          },
          {
            key: 'reward',
            header: m.events.reward,
            width: '19rem',
            // 폰: 이름 아래로(UI 점검 #05)
            phone: { under: 'name' },
            cell: (r) => <RewardCell r={r} />,
          },
        ]}
        empty={<EmptyState icon="calendar" title={m.events.empty} />}
      />
    </ThemeProvider>
  );
}
