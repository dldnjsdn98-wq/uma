import { weekday } from '@uma/domain/income';
import { Badge, IconButton, Panel } from '@uma/ui';
import type { EventRow } from './event-rows.ts';
import { eventsOn, monthDays } from './calendar-days.ts';
import { EVENT_KIND_LABEL, WEEK, m } from './messages.ts';
import { PhoneCalendar } from './PhoneCalendar.tsx';
import { usePhone } from './use-phone.ts';

/** 한 달 달력(FUT-03b). 날마다 3건까지, 나머지는 건수만. 폰에서는 고른 날의 목록을 아래에 둔다 */
export function EventCalendar(props: {
  month: string;
  onMonth: (m: string) => void;
  rows: EventRow[];
  today: string;
  /** 끝난 일정을 rows에서 뺐는가('지난 일정 포함' 꺼짐) */
  pastHidden: boolean;
  onPick: (id: string) => void;
}) {
  const [y, mo] = props.month.split('-').map(Number) as [number, number];
  const phone = usePhone();
  const shift = (d: number) => {
    const t = new Date(Date.UTC(y, mo - 1 + d, 1));
    props.onMonth(t.toISOString().slice(0, 7));
  };
  const nav = (
    <div class="future-inline">
      <IconButton icon="chevron-left" label={m.events.prev} onClick={() => shift(-1)} />
      <strong>{m.events.month(y, mo)}</strong>
      <IconButton icon="chevron-right" label={m.events.next} onClick={() => shift(1)} />
    </div>
  );
  if (phone)
    return (
      <div class="future-stack">
        {nav}
        <PhoneCalendar
          month={props.month}
          rows={props.rows}
          today={props.today}
          pastHidden={props.pastHidden}
          onPick={props.onPick}
        />
      </div>
    );
  const days = monthDays(props.month);
  const cells: (string | null)[] = [...Array<null>(weekday(days[0]!)).fill(null), ...days];
  return (
    <div class="future-cal">
      {nav}
      <div class="future-cal__grid" role="grid" aria-label={m.events.month(y, mo)}>
        {WEEK.map((w) => (
          <small key={w} class="future-cal__dow" role="columnheader">
            {w}
          </small>
        ))}
        {cells.map((d, i) => {
          const items = d ? eventsOn(props.rows, d) : [];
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
