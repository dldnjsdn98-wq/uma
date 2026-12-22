import { todayKst } from '@uma/runtime';
import { Stat } from '@uma/ui';
import { pickupNames } from './data.ts';
import { fmtDate, m } from './messages.ts';
import { pickupTitle, type PlanView } from './model.ts';
import { nextPickup } from './next-pickup.ts';

/** 미래시 첫 줄(B2): 다음 픽업에서 몇 연을 뽑을 수 있는지 */
export function NextPickupLine({ view }: { view: PlanView }) {
  const today = todayKst.value;
  const next = nextPickup(view, today);
  if (!next) return null;
  const { banner } = next;
  const start = `${fmtDate(banner.start, today)}${banner.estimated ? ` ${m.badge.estimated}` : ''}`;
  return (
    <div data-testid="future-next">
      <Stat
        label={m.next.label(m.plan.dDay(next.daysLeft))}
        help={m.next.help}
        value={m.n(next.pulls)}
        unit={m.next.unit}
        hint={
          <>
            <div>{`${pickupTitle(banner, pickupNames.value)}, ${start}`}</div>
            <div>{m.next.parts(next.fromJewels, next.fromTickets, next.freePulls)}</div>
          </>
        }
        accent
      />
    </div>
  );
}
