/**
 * 출시 표시 규칙(DOM-08, 총괄 승인 2026-12-11). 순수 함수, 날짜는 KST 'YYYY-MM-DD'.
 * - krDate가 오늘 이전 → released(출시)
 * - krDate가 미래 → scheduled(출시 예정)
 * - krDate 없음, krEstimated가 오늘보다 RELEASE_GRACE_DAYS일 이상 지남 → released-estimated(출시 추정)
 * - krDate 없음, krEstimated가 그보다 늦음 → estimated(예상)
 * - 둘 다 없음 → unknown. 한국 미출시로 확인한 항목(krUnreleased)도 여기에 든다: 예상일을 두지 않는다
 * '미출시 포함'이 꺼져 있어도 released·released-estimated는 보이고, 보유한 항목은 상태와 관계없이 보인다.
 */
import type { ServerDates } from '@uma/schema/data';

export * from './offset.ts';

/** 예상일이 지나고 이만큼 더 지나면 출시로 본다(격차 모델 오차·일정 변동 여유) */
export const RELEASE_GRACE_DAYS = 7;

export type ReleaseStatus =
  'released' | 'released-estimated' | 'scheduled' | 'estimated' | 'unknown';

type Dates = Pick<ServerDates, 'krDate' | 'krEstimated'>;

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

export function releaseStatus(
  dates: Dates,
  today: string,
  graceDays: number = RELEASE_GRACE_DAYS,
): ReleaseStatus {
  if (dates.krDate) return dates.krDate <= today ? 'released' : 'scheduled';
  if (!dates.krEstimated) return 'unknown';
  return dayNumber(today) - dayNumber(dates.krEstimated) >= graceDays
    ? 'released-estimated'
    : 'estimated';
}

/** '미출시 포함'이 꺼져 있어도 보이는 상태인지 */
export function isShownWhenUpcomingHidden(status: ReleaseStatus): boolean {
  return status === 'released' || status === 'released-estimated';
}

export interface ListOptions {
  /** '미출시 포함' 설정 */
  includeUpcoming: boolean;
  /** 오늘(KST) */
  today: string;
  /** 사용자가 보유로 등록했는지(보유는 곧 출시 증거라 항상 보인다) */
  owned?: boolean;
  graceDays?: number;
}

/** 목록·Picker에 보일지 */
export function isListed(dates: Dates, opts: ListOptions): boolean {
  return (
    !!opts.owned ||
    opts.includeUpcoming ||
    isShownWhenUpcomingHidden(releaseStatus(dates, opts.today, opts.graceDays))
  );
}
