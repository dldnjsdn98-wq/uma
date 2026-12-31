/** 일정 탭의 행(FUT-03b): 계획 픽업 + 일정 항목. 보상·픽업 겹침을 붙인다(순수) */
import type { FutureEvent, Resources } from '@uma/schema/data';
import {
  PICKUP_EVENT_PREFIX,
  bannerEvents,
  dateResolver,
  eventEnd,
  eventReward,
  incomeWithOverrides,
  overlaps,
  type FutureData,
  type NameLookup,
  type PlanView,
} from './model.ts';
import type { FutureOverride, FuturePlan } from './store.ts';

export interface EventRow {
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

export function eventRows(
  data: FutureData,
  view: PlanView,
  plan: FuturePlan,
  overrides: readonly FutureOverride[],
  names: NameLookup | null,
  today: string,
): EventRow[] {
  // 수입 항목 고치기·숨김을 보상에도 반영한다
  const edited = { income: incomeWithOverrides(data, overrides) };
  const resolve = dateResolver(data);
  const pulled = view.upcoming.filter((b) => view.plans[b.id]?.pull);
  // 계획 픽업(시트·한국 공지·사용자 추가)도 '픽업' 일정으로 보여 준다
  const byEvent = new Map(view.banners.map((b) => [`${PICKUP_EVENT_PREFIX}${b.id}`, b]));
  const pickupRows: EventRow[] = bannerEvents(data, view.banners, names).map((e) => {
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
  const scheduleRows = data.events.items.flatMap((e) => {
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
  return [...pickupRows, ...scheduleRows];
}
