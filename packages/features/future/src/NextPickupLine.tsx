import { todayKst } from '@uma/runtime';
import { HelpIcon, PageHeader } from '@uma/ui';
import { pickupNames } from './data.ts';
import { keepDates } from './keep-dates.tsx';
import { fmtDate, m } from './messages.ts';
import { pickupTitle, type PlanView } from './model.ts';
import { nextPickup } from './next-pickup.ts';

/** 계획 탭의 제목(B2, T30): 다음 픽업에서 몇 연을 뽑을 수 있는지. 앞으로 시작하는 픽업이 없으면 메뉴 이름 */
export function NextPickupTitle({ view }: { view: PlanView }) {
  const today = todayKst.value;
  const next = nextPickup(view, today);
  if (!next) return <PageHeader title={m.title} />;
  const { banner } = next;
  const start = `${fmtDate(banner.start, today)}${banner.estimated ? ` ${m.badge.estimated}` : ''}`;
  return (
    <div data-testid="future-next">
      <PageHeader
        kind="sentence"
        title={m.next.title(next.pulls)}
        extra={<HelpIcon label={m.next.helpLabel}>{m.next.help}</HelpIcon>}
        note={
          <>
            {keepDates(
              [pickupTitle(banner, pickupNames.value), start, m.plan.dDay(next.daysLeft)].join(
                ', ',
              ),
            )}
            <br />
            {m.next.parts(next.fromJewels, next.fromTickets, next.freePulls)}
          </>
        }
      />
    </div>
  );
}
