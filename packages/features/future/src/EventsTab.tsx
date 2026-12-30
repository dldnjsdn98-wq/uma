import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { todayKst } from '@uma/runtime';
import { FUTURE_EVENT_KINDS, type FutureEventKind } from '@uma/schema/data';
import {
  Badge,
  Chip,
  ChipGroup,
  Collapsible,
  EmptyState,
  PageHeader,
  Segmented,
  Switch,
  Table,
  ThemeProvider,
} from '@uma/ui';
import { keepDates } from './keep-dates.tsx';
import { EVENT_KIND_LABEL, fmtDate, m } from './messages.ts';
import { EstimatedBadge, RewardCell } from './rewards.tsx';
import type { FutureOverride, FuturePlan } from './store.ts';
import { loadPickupNames, pickupNames } from './data.ts';
import { type FutureData, type PlanView } from './model.ts';
import { eventRows, type EventRow } from './event-rows.ts';
import { EventCalendar } from './EventCalendar.tsx';
import { usePhone } from './use-phone.ts';
import { EventDrawer } from './EventDrawer.tsx';

/** 아직 한국어 이름이 없는 일정은 일본어 제목이다. 일본어는 낱말 사이에 빈칸이 없어 줄바꿈 규칙이 다르다 */
const langOf = (text: string) =>
  /[\u3041-\u30ff]/.test(text) && !/[가-힣]/.test(text) ? 'ja' : undefined;

/** 우리말 이름에 섞인 `「일본어 제목」`에도 일본어의 줄바꿈 규칙을 쓴다(닫는 괄호만 다음 줄로 가지 않게) */
const markJa = (text: string) =>
  text
    .split(/(「[^」]*[\u3041-\u30ff][^」]*」)/)
    .map((part, i) => (i % 2 ? <span lang="ja">{part}</span> : part));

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
  // 폰은 고르는 칩이 다섯 줄이라 첫 일정이 화면 밖으로 밀린다. 접어 두고 지금 고른 것을 제목에 적는다
  const phone = usePhone();
  const filterOpen = useSignal(!phone);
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
  // 건수는 칩을 누르면 보일 수다: 지난 일정을 뺀 뒤에 센다(D463)
  const visible = rows.filter((r) => includePast.value || (r.end ?? r.date) >= today);
  for (const r of visible) counts.set(r.e.kind, (counts.get(r.e.kind) ?? 0) + 1);
  const shown = visible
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
    <>
      <PageHeader title={m.events.title(includePast.value)} />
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
        </div>
        <Collapsible
          title={m.events.filter(kinds.value.size, includePast.value)}
          open={filterOpen.value}
          onOpenChange={(v) => (filterOpen.value = v)}
        >
          <div class="future-stack">
            <Switch
              label={m.events.includePast}
              checked={includePast.value}
              onChange={(v) => (includePast.value = v)}
            />
            <ChipGroup label={m.events.kinds}>
              {FUTURE_EVENT_KINDS.filter((k) => counts.has(k) || kinds.value.has(k)).map((k) => (
                <Chip
                  key={k}
                  selected={kinds.value.has(k)}
                  count={counts.get(k) ?? 0}
                  onClick={() => toggle(k)}
                >
                  {EVENT_KIND_LABEL[k]}
                </Chip>
              ))}
            </ChipGroup>
          </div>
        </Collapsible>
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
            pastHidden={!includePast.value}
            rows={shown}
            today={today}
            onPick={(id) => (selected.value = id)}
          />
        )}
        <EventDrawer row={sel} today={today} onClose={() => (selected.value = null)} />
      </div>
    </>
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
                <span class="future-date">{keepDates(fmtDate(r.date, today))}</span>
                {r.estimated && <EstimatedBadge dates={r.e.dates} />}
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
                  <span lang={langOf(r.e.name)}>{markJa(r.e.name)}</span>
                  {r.overlap && (
                    <Badge tone="accent" icon="star">
                      {m.events.overlap}
                    </Badge>
                  )}
                  {detail && <small lang={langOf(detail)}>{keepDates(detail)}</small>}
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
