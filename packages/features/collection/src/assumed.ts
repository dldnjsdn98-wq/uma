import { isShownWhenUpcomingHidden, releaseStatus } from '@uma/domain/kr-release';
import { krDates } from '@uma/feature-shell/selectors';
import { todayKst } from '@uma/runtime';
import type { ServerDates } from '@uma/schema/data';
import { SSR } from './ownership.ts';

/**
 * 체크하지 않아도 보유로 치는 카드인지(DOM-07): 한국에 나온 R·SR. 출시 판정은 목록과 같은 기준(DOM-08).
 * 오늘 날짜와 일정 보정 시그널을 읽으므로 둘이 바뀌면 다시 계산된다.
 */
export function isAssumedOwned(s: { rarity: number; dates: ServerDates }): boolean {
  return (
    s.rarity < SSR && isShownWhenUpcomingHidden(releaseStatus(krDates(s.dates), todayKst.value))
  );
}
