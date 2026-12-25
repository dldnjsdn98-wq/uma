/**
 * 보유 판정·수정 규칙(순수 함수). DOM-07: 육성 카드는 체크한 것만, 서포트는 한국에 나온 R·SR은 보유(`assumed.ts`), SSR은 체크한 것만.
 * 돌파 미입력(null)은 계산에서 0돌로 본다(총괄 확정, docs/06 4장. 02 문서 4.1.1의 "풀돌 취급"을 대체).
 */
import type { LimitBreak } from '@uma/schema';
import type { LimitBreakRow } from '@uma/schema/data';
import type { OwnershipState } from './store.ts';

export const SSR = 3;
export const LIMIT_BREAKS = [0, 1, 2, 3, 4] as const;

/** 등급·돌파로 레벨 상한을 정한다. R·SR은 풀돌 레벨, SSR 미입력(null)은 0돌 레벨. */
export function levelOf(
  rarity: number,
  limitBreak: LimitBreak,
  table: readonly LimitBreakRow[],
): number | undefined {
  const row = table.find((r) => r.rarity === rarity);
  if (!row) return undefined;
  const lb = rarity < SSR ? 4 : (limitBreak ?? 0);
  return row.levels[lb];
}

/** 육성 카드 보유를 바꾼다(여러 장을 한꺼번에). 순서는 처음 등록한 순서를 지킨다. */
export function setCardsOwned(
  state: OwnershipState,
  ids: readonly string[],
  owned: boolean,
): OwnershipState {
  if (owned) {
    const have = new Set(state.ownedCards);
    const add = ids.filter((id) => !have.has(id) && (have.add(id), true));
    return add.length ? { ...state, ownedCards: [...state.ownedCards, ...add] } : state;
  }
  const drop = new Set(ids);
  const next = state.ownedCards.filter((id) => !drop.has(id));
  return next.length === state.ownedCards.length ? state : { ...state, ownedCards: next };
}

/** SSR 서포트 보유·돌파를 바꾼다. limitBreak를 생략하면 지금 값(없으면 미입력)을 둔다. */
export function setSupportOwned(
  state: OwnershipState,
  id: string,
  owned: boolean,
  limitBreak?: LimitBreak,
): OwnershipState {
  const i = state.ownedSupports.findIndex((s) => s.id === id);
  if (!owned) {
    if (i < 0) return state;
    return { ...state, ownedSupports: state.ownedSupports.filter((_, j) => j !== i) };
  }
  if (i < 0)
    return {
      ...state,
      ownedSupports: [...state.ownedSupports, { id, limitBreak: limitBreak ?? null }],
    };
  if (limitBreak === undefined || state.ownedSupports[i]!.limitBreak === limitBreak) return state;
  const ownedSupports = state.ownedSupports.slice();
  ownedSupports[i] = { id, limitBreak };
  return { ...state, ownedSupports };
}

/** 큰 돌파. null(모름)은 숫자에 진다. */
function maxLb(a: LimitBreak, b: LimitBreak): LimitBreak {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

export interface OwnershipDiff {
  cards: readonly string[];
  supports: readonly { id: string; limitBreak: LimitBreak }[];
}

/**
 * intent payload를 런타임에 정리한다(다른 기능·인식 결과에서 오므로 타입만 믿지 않는다).
 * - id가 문자열이 아닌 항목은 뺀다.
 * - 돌파가 0~4 정수가 아니면 "모름"(null)으로 본다. 값 하나 때문에 diff 전체가 거부되지 않게 한다.
 */
export function sanitizeOwnershipDiff(raw: unknown): OwnershipDiff {
  const r = (raw ?? {}) as { cards?: unknown; supports?: unknown };
  const cards = Array.isArray(r.cards)
    ? r.cards.filter((id): id is string => typeof id === 'string' && id !== '')
    : [];
  const supports: { id: string; limitBreak: LimitBreak }[] = [];
  if (Array.isArray(r.supports)) {
    for (const s of r.supports as unknown[]) {
      const { id, limitBreak } = (s ?? {}) as { id?: unknown; limitBreak?: unknown };
      if (typeof id !== 'string' || !id) continue;
      const lb =
        typeof limitBreak === 'number' &&
        Number.isInteger(limitBreak) &&
        limitBreak >= 0 &&
        limitBreak <= 4
          ? (limitBreak as LimitBreak)
          : null;
      supports.push({ id, limitBreak: lb });
    }
  }
  return { cards, supports };
}

export interface ApplyResult {
  state: OwnershipState;
  /** 새로 보유한 카드·SSR 수 */
  added: number;
  /** 돌파가 바뀐 SSR 수 */
  changed: number;
}

/**
 * 사진·화면 인식 결과를 반영한다(collection.applyOwnership). 지우지 않고 더하기만 한다.
 * - 모르는 id, SSR이 아닌 서포트는 건너뛴다(R·SR은 원래 보유).
 * - 돌파가 숫자면 기존 값과 비교해 큰 값을 남긴다(게임에서 돌파는 줄지 않음).
 * - null은 "돌파 모름": 이미 보유했으면 기존 돌파를 두고, 새로 보유하면 미입력(null)으로 저장한다.
 */
export function applyOwnershipDiff(
  state: OwnershipState,
  diff: OwnershipDiff,
  known: { isCard(id: string): boolean; isSsr(id: string): boolean },
): ApplyResult {
  let added = 0;
  let changed = 0;
  const cards = diff.cards.filter(known.isCard);
  let next = setCardsOwned(state, cards, true);
  added += next.ownedCards.length - state.ownedCards.length;
  const seen = new Map<string, LimitBreak>();
  for (const s of diff.supports)
    if (known.isSsr(s.id)) seen.set(s.id, maxLb(seen.get(s.id) ?? null, s.limitBreak));
  for (const [id, lb] of seen) {
    const current = next.ownedSupports.find((s) => s.id === id);
    if (!current) {
      next = setSupportOwned(next, id, true, lb);
      added += 1;
    } else {
      const merged = maxLb(current.limitBreak, lb);
      if (merged !== current.limitBreak) {
        next = setSupportOwned(next, id, true, merged);
        changed += 1;
      }
    }
  }
  return { state: next, added, changed };
}

// ─── 화면용 필터·통계 ──────────────────────────────────────

export type OwnedFilter = 'all' | 'owned' | 'unowned';
/** 'unset' = 돌파 미입력만 */
export type LimitBreakFilter = 'all' | 'unset' | 0 | 1 | 2 | 3 | 4;

export interface SupportLike {
  id: string;
  rarity: number;
  type: string;
}

export interface SupportFilter {
  types: readonly string[];
  /** 비우면 전체 등급 */
  rarity: number | null;
  owned: OwnedFilter;
  limitBreak: LimitBreakFilter;
}

/** 보유한 서포트의 상태. 미보유는 undefined */
export interface SupportStatus {
  limitBreak: LimitBreak;
  /** 등록한 것이 아니라 가정한 보유(나온 R·SR, 풀돌) */
  assumed: boolean;
}

/** 서포트 보유 상태. assumed: 체크하지 않아도 보유로 치는 카드인지(`isAssumedOwned`) */
export function supportStatus(
  s: { id: string },
  lbById: ReadonlyMap<string, LimitBreak>,
  assumed: boolean,
): SupportStatus | undefined {
  if (assumed) return { limitBreak: 4, assumed: true };
  return lbById.has(s.id) ? { limitBreak: lbById.get(s.id)!, assumed: false } : undefined;
}

export function matchSupportFilter(
  s: SupportLike,
  st: SupportStatus | undefined,
  f: SupportFilter,
): boolean {
  if (f.types.length && !f.types.includes(s.type)) return false;
  if (f.rarity !== null && s.rarity !== f.rarity) return false;
  if (f.owned === 'owned' && !st) return false;
  if (f.owned === 'unowned' && st) return false;
  if (f.limitBreak !== 'all') {
    // 돌파 필터는 보유한 SSR에만 의미가 있다
    if (!st || st.assumed) return false;
    if (f.limitBreak === 'unset' ? st.limitBreak !== null : st.limitBreak !== f.limitBreak)
      return false;
  }
  return true;
}

export interface CollectionStats {
  /** 도감 수(미출시 토글을 따름) */
  cardsTotal: number;
  ssrTotal: number;
  /** 보유 수(토글과 무관한 원시 개수) */
  cardsOwned: number;
  ssrOwned: number;
  /** 풀돌(4돌) SSR */
  ssrFull: number;
  /** 돌파 미입력 SSR */
  ssrUnset: number;
}

export function collectionStats(
  state: OwnershipState,
  visible: { cards: number; ssr: number },
): CollectionStats {
  return {
    cardsTotal: visible.cards,
    ssrTotal: visible.ssr,
    cardsOwned: state.ownedCards.length,
    ssrOwned: state.ownedSupports.length,
    ssrFull: state.ownedSupports.filter((s) => s.limitBreak === 4).length,
    ssrUnset: state.ownedSupports.filter((s) => s.limitBreak === null).length,
  };
}
