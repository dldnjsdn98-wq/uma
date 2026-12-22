/** 첫 줄의 답(B2): 다음 픽업이 시작할 때 몇 연을 뽑을 수 있는가. 순수 함수 */
import { diffDays } from '@uma/domain/income';
import type { PlanBanner } from '@uma/domain/future-plan';
import type { PlanView } from './model.ts';

export interface NextPickup {
  banner: PlanBanner;
  /** 픽업 시작까지 남은 날(0이면 오늘) */
  daysLeft: number;
  /** 뽑을 수 있는 횟수: 쥬얼 + 쓸 수 있는 티켓 + 무료 연차 */
  pulls: number;
  fromJewels: number;
  fromTickets: number;
  freePulls: number;
}

/**
 * 오늘(기준일이 더 뒤면 기준일)과 같거나 뒤에 시작하는 첫 픽업에서, 시작할 때 가진 재화를 모두 쓰면 몇 연인지.
 * 앞 픽업에 쓰기로 한 것과 그 사이 수입은 이미 반영돼 있다(projection.available). 티켓은 픽업 종류에 맞는 것만 센다.
 * 앞으로 시작하는 픽업이 없으면 null.
 */
export function nextPickup(
  view: Pick<PlanView, 'base' | 'upcoming' | 'projections' | 'options'>,
  today: string,
): NextPickup | null {
  // 기준일을 지난 날짜로 둔 채 잊어도 이미 시작한 픽업을 '다음'이라고 하지 않는다
  const from = view.base > today ? view.base : today;
  const banner = view.upcoming.find((b) => b.start >= from);
  const p = banner && view.projections.find((x) => x.bannerId === banner.id);
  if (!banner || !p) return null;
  const fromJewels = Math.floor(Math.max(0, p.available.jewels) / view.options.pullCost);
  const fromTickets =
    (banner.kind === 'support' ? 0 : Math.max(0, p.available.charTickets)) +
    (banner.kind === 'chara' ? 0 : Math.max(0, p.available.supportTickets));
  return {
    banner,
    daysLeft: diffDays(banner.start, today),
    pulls: fromJewels + fromTickets + banner.freePulls,
    fromJewels,
    fromTickets,
    freePulls: banner.freePulls,
  };
}
