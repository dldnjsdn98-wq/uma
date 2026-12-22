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
