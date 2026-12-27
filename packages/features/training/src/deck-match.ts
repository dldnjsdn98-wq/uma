/** 시작 화면에서 읽은 덱이 저장한 덱(T07)과 같은지(TRN-11). 순수 계산 */
import { sameSix, type PlannedChoice, type TrainingDeck } from '@uma/domain/training';
import type { DeckSelection } from '@uma/feature-deck/selectors';

/** 이만큼까지 다르면 불러오기를 권한다 */
const NEAR = 2;

export type DeckMatch =
  /** 6장(인자작이면 육성마도)이 똑같다: 저절로 잇는다 */
  | { kind: 'same'; deck: 'main' | 'factor' }
  /** 인자작 덱과 거의 같다: 권하기만 한다. changed = 덱에 없는 카드 수, unread = 못 읽은 서포트 칸 수 */
  | { kind: 'near'; changed: number; unread: number }
  | null;

/** 칸 순서는 보지 않는다. 두 덱과 모두 같으면 어느 쪽인지 몰라 null */
export function matchSavedDeck(
  { trainee, supports }: Pick<TrainingDeck, 'trainee' | 'supports'>,
  saved: DeckSelection | null,
): DeckMatch {
  if (!saved) return null;
  const main = sameSix(supports, saved.mainDeck);
  const factor = sameSix(supports, saved.factorDeck);
  if (main && factor) return null;
  if (main) return { kind: 'same', deck: 'main' };
  if (!saved.trainee || (trainee && trainee !== saved.trainee)) return null;
  if (factor && trainee) return { kind: 'same', deck: 'factor' };
  if (!saved.factorDeck.every(Boolean)) return null;
  const shared = (deck: readonly (string | null)[]) =>
    supports.filter((id) => id && deck.includes(id)).length;
  // 못 읽은 칸이 있으면 본육성 덱일 수도 있다: 인자작 덱에 더 가까울 때만 권한다
  if (shared(saved.factorDeck) < 6 - NEAR || shared(saved.mainDeck) >= shared(saved.factorDeck))
    return null;
  const unread = supports.filter((id) => !id).length;
  return { kind: 'near', changed: 6 - unread - shared(saved.factorDeck), unread };
}

/**
 * 거의 같은 인자작 덱을 불러온 결과. 화면에서 읽은 카드는 그대로 둔다: 일부러 바꾼 카드일 수 있다. 못 읽은 칸은 나머지가 모두
 * 저장한 덱의 카드일 때만 채운다. 덱에 없는 카드의 선택지는 넣지 않는다
 */
export function nearDeck(
  { supports }: Pick<TrainingDeck, 'supports'>,
  saved: DeckSelection,
): { deck: Partial<TrainingDeck>; choices: PlannedChoice[] } {
  const rest = saved.factorDeck.filter((id) => id && !supports.includes(id));
  const known = supports.every((id) => !id || saved.factorDeck.includes(id));
  const filled = known ? supports.map((id) => id ?? rest.shift() ?? null) : [...supports];
  return {
    deck: { trainee: saved.trainee, supports: filled },
    choices: saved.eventChoices.filter((c) => filled.includes(c.cardId)),
  };
}
