import { m } from './messages.ts';

/** 확인한 날. 글자를 키워 자리가 모자라면 날짜가 갈라지지 않고 통째로 다음 줄에 간다(D478) */
export function CheckedAt({ date }: { date: string }) {
  return <span class="guides-date">{m.checkedAt(date)}</span>;
}
