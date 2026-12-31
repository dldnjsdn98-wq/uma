/**
 * 쥬얼 잔액 레일의 가로 자(순수). 한 칸을 30일이 아니라 한 달로 잡아 눈금이 달의 첫날에 놓인다.
 * 30일씩 세면 12월 31일에서 두 칸 뒤가 3월 1일이라 2월이 빠진다(D473). 같은 달 안에서는 날수대로 놓는다.
 */
export interface MonthRail {
  /** 레일의 길이(달). 0은 기준일이 든 달의 첫날이다 */
  length: number;
  /** 날짜 → 레일의 자리 */
  at: (date: string) => number;
  /** 눈금(정수) → `2월` */
  format: (tick: number) => string;
}

export function monthRail(base: string, horizon: string): MonthRail {
  const [year, month] = base.split('-').map(Number) as [number, number];
  const at = (date: string) => {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number];
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return (y - year) * 12 + (m - month) + (d - 1) / daysInMonth;
  };
  // CourseRail은 폭을 1보다 짧게 나누지 않는다. 한 달이 안 되는 계획은 한 달로 그린다
  return {
    length: Math.max(1, at(horizon)),
    at,
    format: (tick) => `${((month - 1 + tick) % 12) + 1}월`,
  };
}
