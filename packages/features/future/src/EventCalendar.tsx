import { addDays } from '@uma/domain/income';
import { Badge, IconButton, Panel } from '@uma/ui';
import type { EventRow } from './event-rows.ts';
import { EVENT_KIND_LABEL, m } from './messages.ts';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

/** 한 달 달력(FUT-03b). 날마다 3건까지, 나머지는 건수만 */
export function EventCalendar(props: {
  month: string;
  onMonth: (m: string) => void;
  rows: EventRow[];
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
