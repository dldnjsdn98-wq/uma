/** 폰 일정 달력(FUT-03b): 칸에는 묶음 아이콘과 건수만, 고른 날의 일정은 달력 아래 목록에 이름과 함께 */
import { useSignal } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { weekday } from '@uma/domain/income';
import { Badge, Button, Icon } from '@uma/ui';
import { dayIcons, defaultDay, eventIcon, eventsOn, monthDays, moveDay } from './calendar-days.ts';
import type { EventRow } from './event-rows.ts';
import { EVENT_KIND_LABEL, WEEK, fmtDay, m } from './messages.ts';
import { EstimatedBadge } from './rewards.tsx';

export function PhoneCalendar(props: {
  month: string;
  rows: EventRow[];
  today: string;
  /** 끝난 일정을 rows에서 뺐는가('지난 일정 포함' 꺼짐) */
  pastHidden: boolean;
  onPick: (id: string) => void;
}) {
  const { rows, today } = props;
  const picked = useSignal<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const days = monthDays(props.month);
  // 다른 달로 넘기면 고른 날이 그 달에 없으므로 처음 고를 날로 돌아간다
  const day =
    picked.value && days.includes(picked.value) ? picked.value : defaultDay(days, rows, today);
  const cells: (string | null)[] = [...Array<null>(weekday(days[0]!)).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const items = eventsOn(rows, day);
  const dayName = (d: string) => `${fmtDay(d)} ${WEEK[weekday(d)]}요일`;
  const onKeyDown = (e: KeyboardEvent) => {
    // Alt+←(뒤로) 같은 브라우저 단축키는 막지 않는다
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const next = moveDay(days, day, e.key);
    if (!next) return;
    e.preventDefault();
    picked.value = next;
    grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  };
  return (
    <>
      <div
        ref={grid}
        class="future-days"
        role="grid"
        aria-label={m.events.calendar}
        onKeyDown={onKeyDown}
      >
        <div class="future-days__week" role="row">
          {WEEK.map((w) => (
            <small key={w} class="future-cal__dow" role="columnheader">
              {w}
            </small>
          ))}
        </div>
        {weeks.map((week, i) => (
          <div key={i} class="future-days__week" role="row">
            {week.map((d, k) => {
              if (!d) return <div key={k} role="gridcell" />;
              const on = eventsOn(rows, d);
              return (
                <div key={k} role="gridcell" aria-selected={d === day}>
                  <Button
                    class="future-days__day"
                    variant={d === day ? 'primary' : 'ghost'}
                    tabIndex={d === day ? 0 : -1}
                    data-day={d}
                    aria-current={d === today ? 'date' : undefined}
                    aria-label={m.events.day(dayName(d), on.length)}
                    onClick={() => (picked.value = d)}
                  >
                    {d === today ? (
                      <Badge tone="accent">{Number(d.slice(8))}</Badge>
                    ) : (
                      <span>{Number(d.slice(8))}</span>
                    )}
                    {on.length > 0 && (
                      <>
                        <span class="future-days__icons">
                          {dayIcons(on).map((icon) => (
                            <Icon key={icon} name={icon} size={12} />
                          ))}
                        </span>
                        <small>{m.events.count(on.length)}</small>
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <section class="future-stack" aria-label={dayName(day)} data-testid="future-day-events">
        <h3 class="future-subhead">{dayName(day)}</h3>
        {items.length > 0 && (
          <ul class="uma-rows">
            {items.map((r) => (
              <li key={r.e.id}>
                <button
                  type="button"
                  class="uma-row uma-row--action"
                  onClick={() => props.onPick(r.e.id)}
                >
                  <Icon name={eventIcon(r.e.kind)} />
                  <span class="future-days__name">
                    <small>
                      {EVENT_KIND_LABEL[r.e.kind]}
                      {r.end === null && `, ${m.events.endUnknown}`}
                    </small>
                    <span>{r.e.name}</span>
                  </span>
                  {r.estimated && <EstimatedBadge dates={r.e.dates} />}
                  <Icon name="chevron-right" class="uma-row__go" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {props.pastHidden && day < today ? (
          <small>{m.events.pastHidden}</small>
        ) : (
          items.length === 0 && <small>{m.events.emptyDay}</small>
        )}
      </section>
    </>
  );
}
