/**
 * 한국 서버 기준 날짜(KST, UTC+9, 서머타임 없음) 유틸.
 * 날짜 문자열은 'YYYY-MM-DD'(KST 달력 날짜)로 주고받는다.
 */

export type IsoDate = string; // 'YYYY-MM-DD'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 주어진 시각의 KST 달력 날짜. */
export function kstDate(at: Date | number = Date.now()): IsoDate {
  const ms = typeof at === 'number' ? at : at.getTime();
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** KST 기준 다음 자정까지 남은 밀리초. 날짜가 바뀔 때 출시 판정을 갱신하는 데 쓴다. */
export function msUntilKstMidnight(at: Date | number = Date.now()): number {
  const ms = typeof at === 'number' ? at : at.getTime();
  const kstMs = ms + KST_OFFSET_MS;
  const day = 24 * 60 * 60 * 1000;
  return day - (((kstMs % day) + day) % day);
}

/** 파일 이름용 KST 타임스탬프: 20261210-1530 */
export function kstStamp(at: Date | number = Date.now()): string {
  const ms = typeof at === 'number' ? at : at.getTime();
  const iso = new Date(ms + KST_OFFSET_MS).toISOString();
  return `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

/**
 * 한국 서버 출시 여부. 출시일이 없으면(미확인) 미출시로 본다(APP-04).
 * today는 보통 `@uma/runtime`의 `todayKst.value`를 넘긴다(자정에 갱신).
 */
export function isReleased(
  krDate: IsoDate | null | undefined,
  today: IsoDate = kstDate(),
): boolean {
  return !!krDate && krDate <= today;
}
