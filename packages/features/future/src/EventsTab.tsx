import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { intents, todayKst } from '@uma/runtime';
import {
  FUTURE_EVENT_KINDS,
  type FutureEvent,
  type FutureEventKind,
  type Resources,
} from '@uma/schema/data';
import { addDays } from '@uma/domain/income';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  IconButton,
  Panel,
  Segmented,
  Switch,
  Table,
  ThemeProvider,
  toast,
} from '@uma/ui';
import { EVENT_KIND_LABEL, fmtDate, m } from './messages.ts';
import { ResourceBadges } from './rewards.tsx';
import type { FutureOverride, FuturePlan } from './store.ts';
import { loadCoursesIndex, loadPickupNames, pickupNames } from './data.ts';
import {
  PICKUP_EVENT_PREFIX,
  bannerEvents,
  dateResolver,
  eventEnd,
  eventReward,
  incomeWithOverrides,
  goalTargetFor,
  overlaps,
  type FutureData,
  type PlanView,
  estimatedTip,
} from './model.ts';

interface Row {
  e: FutureEvent;
  date: string;
  end: string | null;
  estimated: boolean;
  overlap: boolean;
  reward: Resources | null;
  rankBased: boolean;
  /** 계획 픽업 행이면 무료 연차 수(보상 대신 표시), 일정 항목이면 null */
  freePulls: number | null;
}

/** 보상 칸: 픽업 행은 무료 연차, 일정은 재화 */
function RewardCell({ r }: { r: Row }) {
  if (r.freePulls === null) return <ResourceBadges reward={r.reward} rankBased={r.rankBased} />;
  return r.freePulls > 0 ? <Badge tone="accent">{m.plan.free(r.freePulls)}</Badge> : null;
}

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
  const rows = useMemo<Row[]>(() => {
    // 수입 항목 고치기·숨김을 보상에도 반영한다
    const edited = { income: incomeWithOverrides(data, overrides) };
    const resolve = dateResolver(data);
    const pulled = view.upcoming.filter((b) => view.plans[b.id]?.pull);
    // 계획 픽업(시트·한국 공지·사용자 추가)도 '픽업' 일정으로 보여 준다
    const byEvent = new Map(view.banners.map((b) => [`${PICKUP_EVENT_PREFIX}${b.id}`, b]));
    const pickupRows: Row[] = bannerEvents(data, view.banners, names).map((e) => {
      const b = byEvent.get(e.id)!;
      return {
        e,
        date: b.start,
        end: b.end,
        estimated: b.estimated,
        overlap: false,
        reward: null,
        rankBased: false,
        freePulls: b.freePulls,
      };
    });
    const eventRows = data.events.items.flatMap((e) => {
      const { date, estimated } = resolve(e.dates);
      if (!date) return [];
      const end = eventEnd(date, e);
      return [
        {
          e,
          date,
          end,
          estimated,
          overlap: pulled.some((b) => overlaps(date, end, b.start, b.end)),
          ...eventReward(e, date, edited, plan, today),
          freePulls: null,
        },
      ];
    });
    return [...pickupRows, ...eventRows];
  }, [data, view, plan, today, overrides, names]);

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
  const canSetGoal = intents.has('goal.setActive');
  const setGoal = async (r: Row) => {
    // goal.setActive는 GoalTarget을 받는다(T06 계약): 경기장·거리·마장으로 코스를 찾아 보낸다
    const race = goalTargetFor(r.e, await loadCoursesIndex());
    if (!race) return;
    await intents.send('goal.setActive', { race, name: r.e.name });
    toast.success(m.actions.goalSet);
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
        <ThemeProvider density="compact">
          <Table<Row>
            caption={m.tabs.events}
            rows={shown}
            rowKey={(r) => r.e.id}
            selectedKey={selected.value}
            onRowClick={(r) => (selected.value = r.e.id)}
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
      ) : (
        <Calendar
          month={month.value}
          onMonth={(v) => (month.value = v)}
          rows={shown}
          today={today}
          onPick={(id) => (selected.value = id)}
        />
      )}
      <Drawer
        open={!!sel}
        onClose={() => (selected.value = null)}
        title={sel?.e.name ?? ''}
        titleExtra={
          sel?.estimated ? (
            <Badge tone="warn" title={estimatedTip(sel.e.dates)}>
              {m.badge.estimated}
            </Badge>
          ) : undefined
        }
        footer={
          sel &&
          canSetGoal &&
          sel.e.course?.distance != null &&
          (sel.e.kind === 'champions-meeting' || sel.e.kind === 'league-of-heroes') ? (
            <Button variant="primary" icon="target" onClick={() => void setGoal(sel)}>
              {m.actions.setGoal}
            </Button>
          ) : undefined
        }
      >
        {sel && (
          <dl class="future-dl">
            <dt>{m.events.date}</dt>
            <dd>
              {fmtDate(sel.date, today)}
              {sel.end ? ` ~ ${fmtDate(sel.end, today)}` : ''}
              {sel.estimated ? ` (${m.events.approx})` : ''}
            </dd>
            {sel.e.dates.jpDate && (
              <>
                <dt>{m.events.jpDate}</dt>
                <dd>{fmtDate(sel.e.dates.jpDate, today)}</dd>
              </>
            )}
            {sel.e.nameJa && sel.e.nameJa !== sel.e.name && (
              <>
                <dt>{m.events.name}</dt>
                <dd lang="ja">{sel.e.nameJa}</dd>
              </>
            )}
            {(sel.e.course || sel.e.summary) && (
              <>
                <dt>{m.events.summary}</dt>
                <dd>
                  {sel.e.course && (
                    <div>
                      {m.events.course(
                        sel.e.course.trackName,
                        sel.e.course.ground,
                        sel.e.course.distance,
                      )}
                    </div>
                  )}
                  {sel.e.summary && (
                    <div lang={sel.e.nameJa ? 'ja' : undefined}>{sel.e.summary}</div>
                  )}
                </dd>
              </>
            )}
            <dt>{m.events.reward}</dt>
            <dd>
              <RewardCell r={sel} />
            </dd>
            <dt>{m.events.source}</dt>
            <dd>
              {sel.e.sources.map((s, i) =>
                s.url ? (
                  <a key={i} href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.name}
                  </a>
                ) : (
                  <span key={i}>{s.name}</span>
                ),
              )}
              {sel.e.sources[0]?.checkedAt && <small> ({sel.e.sources[0].checkedAt})</small>}
            </dd>
          </dl>
        )}
      </Drawer>
    </div>
  );
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

function Calendar(props: {
  month: string;
  onMonth: (m: string) => void;
  rows: Row[];
  today: string;
  onPick: (id: string) => void;
}) {
  const [y, mo] = props.month.split('-').map(Number) as [number, number];
  const first = `${props.month}-01`;
  const startDow = new Date(`${first}T00:00:00Z`).getUTCDay();
  const daysIn = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const shift = (d: number) => {
    const t = new Date(Date.UTC(y, mo - 1 + d, 1));
    props.onMonth(t.toISOString().slice(0, 7));
  };
  const cells: (string | null)[] = [...Array(startDow).fill(null)];
  for (let d = 1; d <= daysIn; d++) cells.push(addDays(first, d - 1));
  return (
    <div class="future-cal">
      <div class="future-inline">
        <IconButton icon="chevron-left" label={m.events.prev} onClick={() => shift(-1)} />
        <strong>{m.events.month(y, mo)}</strong>
        <IconButton icon="chevron-right" label={m.events.next} onClick={() => shift(1)} />
      </div>
      <div class="future-cal__grid" role="grid" aria-label={m.events.month(y, mo)}>
        {WEEK.map((w) => (
          <small key={w} class="future-cal__dow" role="columnheader">
            {w}
          </small>
        ))}
        {cells.map((d, i) => {
          const items = d ? props.rows.filter((r) => r.date <= d && (r.end ?? r.date) >= d) : [];
          return (
            <div key={i} role="gridcell" aria-current={d === props.today ? 'date' : undefined}>
              {d && (
                <Panel class="future-cal__day">
                  {d === props.today ? (
                    <Badge tone="accent">{Number(d.slice(8))}</Badge>
                  ) : (
                    <small>{Number(d.slice(8))}</small>
                  )}
                  {items.slice(0, 3).map((r) => (
                    <button
                      key={r.e.id}
                      type="button"
                      class="uma-menu-item future-cal__item"
                      onClick={() => props.onPick(r.e.id)}
                      title={r.e.name}
                    >
                      {r.date === d ? r.e.name : EVENT_KIND_LABEL[r.e.kind]}
                    </button>
                  ))}
                  {items.length > 3 && <small>+{items.length - 3}</small>}
                </Panel>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
