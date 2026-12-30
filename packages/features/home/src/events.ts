import { diffDays } from '@uma/domain/income';
import { m } from './messages.ts';

/** 홈 일정 한 줄에 필요한 날짜. 모두 한국 날짜(YYYY-MM-DD) */
export interface EventDates {
  date: string;
  /** 종료일(그날까지 진행). 모르면 없거나 null */
  endDate?: string | null;
}

/** 이미 시작했고 아직 끝나지 않은 일정의 종료일. 아니거나 종료일을 모르면 null. 순수 함수 */
export function ongoingUntil(e: EventDates, today: string): string | null {
  return e.endDate && e.date < today && today <= e.endDate ? e.endDate : null;
}

/** 2027-01-08 → `1월 8일`. 오늘·내일은 말로 */
function dayText(date: string, today: string): string {
  const d = diffDays(date, today);
  if (d === 0) return m.events.today;
  if (d === 1) return m.events.tomorrow;
  return m.events.day(Number(date.slice(5, 7)), Number(date.slice(8, 10)));
}

export interface EventLine {
  /** 이름 아래 상태: `진행 중`, `예상 날짜`. 날짜가 확정된 앞으로의 일정은 없다 */
  description?: string;
  /** 오른쪽 날짜: `오늘까지`, `1월 8일까지`, `1월 11일` */
  meta: string;
  /** 오늘 끝나는 일정 */
  urgent: boolean;
}

/** 일정 한 줄의 글자. 순수 함수 */
export function eventLine(e: EventDates & { estimated: boolean }, today: string): EventLine {
  const until = ongoingUntil(e, today);
  const status = [until && m.events.ongoing, e.estimated && m.events.estimated].filter(Boolean);
  return {
    ...(status.length ? { description: status.join(', ') } : {}),
    meta: until
      ? m.events.until(dayText(until, today))
      : e.date === today
        ? m.events.from(m.events.today)
        : dayText(e.date, today),
    urgent: until === today,
  };
}
