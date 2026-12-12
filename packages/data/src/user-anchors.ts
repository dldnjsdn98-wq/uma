/**
 * 사용자 한·일 격차 보정 기준점(DOM-08). 앱 전체에 값 하나만 둔다.
 * 셸이 설정에 저장된 값을 넣고, `DataClient.catalog()`가 카탈로그를 만들 때 읽는다.
 */
import type { KrJpAnchor } from '@uma/schema/data';

/** 사용자가 넣는 날짜 쌍(같은 일본 날짜면 모델 기준점보다 우선) */
export type KrJpUserAnchor = Pick<KrJpAnchor, 'jpDate' | 'krDate'>;

let current: readonly KrJpUserAnchor[] = Object.freeze([]);

/** 사용자 보정 기준점을 바꾼다. 내용이 같으면 그대로 둔다(카탈로그를 다시 만들지 않게). */
export function setKrJpUserAnchors(anchors: readonly KrJpUserAnchor[]): void {
  const next = anchors.map(({ jpDate, krDate }) => ({ jpDate, krDate }));
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = Object.freeze(next);
}

/** 지금 사용자 보정 기준점(바뀌면 배열 자체가 바뀐다) */
export function getKrJpUserAnchors(): readonly KrJpUserAnchor[] {
  return current;
}
