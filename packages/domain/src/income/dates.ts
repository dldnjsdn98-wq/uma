/** 'YYYY-MM-DD' 달력 날짜 계산(시간대 없음). 미래시 도메인 내부용. */
const DAY_MS = 86_400_000;

export function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`날짜 형식 오류: ${date}`);
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

export function fromDayNumber(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export const addDays = (date: string, days: number): string =>
  fromDayNumber(dayNumber(date) + days);

/** a - b (일) */
export const diffDays = (a: string, b: string): number => dayNumber(a) - dayNumber(b);

/** 일요일 0 … 토요일 6 */
export const weekday = (date: string): number => (dayNumber(date) + 4) % 7;

export const maxDate = (a: string, b: string): string => (a >= b ? a : b);
export const minDate = (a: string, b: string): string => (a <= b ? a : b);
