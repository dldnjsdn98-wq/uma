/**
 * 다른 기능에 공개하는 읽기 전용 값(docs/06 5장).
 *  futureEvents.upcoming    진행 중이거나 앞으로 한국 서버에 올 일정(확정·예상), 시작일순
 *  futureEvents.competitions 진행 중이거나 앞으로의 챔피언스 미팅·리그 오브 히어로스(GOAL 목표 후보)
 * 처음 읽을 때 데이터를 불러온다(store 쓰기 없음).
 */
import { computed } from '@preact/signals';
import type { FutureEvent } from '@uma/schema/data';
import { todayKst } from '@uma/runtime';
import { futureData, loadFutureData } from './data.ts';
import { dateResolver, eventEnd } from './model.ts';

export interface UpcomingEvent {
  event: FutureEvent;
  /** 한국 시작일(확정 또는 예상). 진행 중이면 오늘보다 이르다 */
  date: string;
  /** 한국 종료일 YYYY-MM-DD. 그날까지 진행이고, 모르면 null */
  endDate: string | null;
  estimated: boolean;
}

const upcoming = computed<UpcomingEvent[]>(() => {
  const data = futureData.value;
  if (!data) {
    void loadFutureData();
    return [];
  }
  const resolve = dateResolver(data);
  const today = todayKst.value;
  return data.events.items
    .flatMap((event) => {
      const { date, estimated } = resolve(event.dates);
      // 종료일을 알면 그날까지는 진행 중이다. 모르면 시작일까지만
      const endDate = eventEnd(date, event);
      return date && (endDate ?? date) >= today ? [{ event, date, endDate, estimated }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
});

export const futureEvents = {
  upcoming,
  competitions: computed(() =>
    upcoming.value.filter(
      (u) => u.event.kind === 'champions-meeting' || u.event.kind === 'league-of-heroes',
    ),
  ),
} as const;
