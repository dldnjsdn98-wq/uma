/**
 * 다른 기능에 공개하는 읽기 전용 값(docs/06 5장).
 *  futureEvents.upcoming    앞으로 한국 서버에 올 일정(확정·예상), 한국 날짜순
 *  futureEvents.competitions 앞으로의 챔피언스 미팅·리그 오브 히어로스(GOAL 목표 후보)
 * 처음 읽을 때 데이터를 불러온다(store 쓰기 없음).
 */
import { computed } from '@preact/signals';
import type { FutureEvent } from '@uma/schema/data';
import { todayKst } from '@uma/runtime';
import { futureData, loadFutureData } from './data.ts';
import { dateResolver } from './model.ts';

export interface UpcomingEvent {
  event: FutureEvent;
  /** 한국 날짜(확정 또는 예상) */
  date: string;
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
      return date && date >= today ? [{ event, date, estimated }] : [];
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
