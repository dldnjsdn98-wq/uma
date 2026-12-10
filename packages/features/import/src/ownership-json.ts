/**
 * 보유목록 JSON(IMP-02) 읽기·쓰기. 순수 함수.
 *   {"kind":"owned-from-screenshots","cards":["100101",…],"supports":["30001",…]}
 * - 가져오기: 모든 id가 도감에 있어야 하고 서포트는 SSR이어야 한다. 하나라도 틀리면 전체 거부.
 * - 내보내기: 같은 형식(왕복 가능). 서포트는 SSR만 넣는다(R·SR은 항상 보유로 취급).
 */
import { err, ok, type Result } from '@uma/core';

export const OWNERSHIP_JSON_KIND = 'owned-from-screenshots';

export interface OwnershipJson {
  cards: string[];
  supports: string[];
}

/** 대조할 도감: 카드 id 전체, 서포트 id → 등급(3 = SSR) */
export interface OwnershipCatalog {
  cards: ReadonlySet<string>;
  supportRarity: ReadonlyMap<string, number>;
}

export type OwnershipJsonError =
  | { code: 'not-json' }
  | { code: 'wrong-kind' }
  | { code: 'bad-shape' }
  | { code: 'unknown-card'; ids: string[] }
  | { code: 'unknown-support'; ids: string[] }
  | { code: 'not-ssr'; ids: string[] };

const idList = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')
    ? v.map(String)
    : null;

export function parseOwnershipJson(
  text: string,
  catalog: OwnershipCatalog,
): Result<OwnershipJson, OwnershipJsonError> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return err({ code: 'not-json' });
  }
  if (!raw || typeof raw !== 'object') return err({ code: 'bad-shape' });
  const o = raw as Record<string, unknown>;
  if (o.kind !== OWNERSHIP_JSON_KIND) return err({ code: 'wrong-kind' });
  const cards = idList(o.cards ?? []);
  const supports = idList(o.supports ?? []);
  if (!cards || !supports) return err({ code: 'bad-shape' });
  const unknownCards = cards.filter((id) => !catalog.cards.has(id));
  if (unknownCards.length) return err({ code: 'unknown-card', ids: unknownCards });
  const unknownSupports = supports.filter((id) => !catalog.supportRarity.has(id));
  if (unknownSupports.length) return err({ code: 'unknown-support', ids: unknownSupports });
  const notSsr = supports.filter((id) => catalog.supportRarity.get(id) !== 3);
  if (notSsr.length) return err({ code: 'not-ssr', ids: notSsr });
  return ok({ cards: [...new Set(cards)], supports: [...new Set(supports)] });
}

/** 내보내기 문자열(정렬, 중복 제거, SSR 서포트만) */
export function serializeOwnershipJson(
  owned: { cards: Iterable<string>; supports: Iterable<string> },
  catalog?: Pick<OwnershipCatalog, 'supportRarity'>,
): string {
  const sort = (xs: Iterable<string>) => [...new Set(xs)].sort();
  const supports = sort(owned.supports).filter(
    (id) => !catalog || catalog.supportRarity.get(id) === 3,
  );
  return `${JSON.stringify({ kind: OWNERSHIP_JSON_KIND, cards: sort(owned.cards), supports }, null, 2)}\n`;
}

/** T02 `ownership.all()`(`{ cards: Set, ssr: Map<id, LimitBreak> }`)에서 바로 내보내기 문자열을 만든다 */
export function ownershipToJson(all: {
  cards: Iterable<string>;
  ssr: ReadonlyMap<string, unknown>;
}): string {
  return serializeOwnershipJson({ cards: all.cards, supports: all.ssr.keys() });
}
