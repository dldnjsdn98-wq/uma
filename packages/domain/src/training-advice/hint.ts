/**
 * 훈련의 힌트 `!`(TRN-13 3단계). 단추의 `!`는 눌러 보지 않은 훈련도 알지만 누가 주는지는 눌러 봐야 안다.
 * 어느 스킬이 나올지는 알 수 없으므로, 필수·핵심 힌트가 남았다는 것까지만 말한다
 */
import type { TrainingPartner } from '@uma/schema/capture';
import type { StatName } from '../training/index.ts';
import { isKey } from './rules.ts';
import { STAT_KEYS, type AdviceInput, type TrainingMenuRead, type HintReason } from './types.ts';

/** `!`가 뜬 훈련. 나중에 읽은 단추가 먼저이고, 단추가 가려졌으면 얼굴의 `!`로 안다 */
export function hintedTrainings(menus: readonly TrainingMenuRead[]): StatName[] {
  return STAT_KEYS.filter((stat, k) => {
    const button = menus.findLast((r) => r.hintButtons?.[k] != null)?.hintButtons?.[k];
    if (button != null) return button;
    const read = menus.findLast((r) => r.selected === stat);
    return !!read?.partners?.some((p) => p.hint);
  });
}

/** 이 훈련에 `!`가 있는지 모름: 단추도 얼굴도 못 읽었다 */
export function hintUnread(menus: readonly TrainingMenuRead[], stat: StatName): boolean {
  const k = STAT_KEYS.indexOf(stat);
  if (menus.some((r) => r.hintButtons?.[k] != null)) return false;
  const read = menus.findLast((r) => r.selected === stat);
  return !read?.partners || read.partners.some((p) => p.hint == null);
}

/** 카드들이 훈련 힌트로 주는 스킬 가운데 못 받은 필수·핵심. 인자작이면 못 받은 것 모두(필수·핵심이 앞) */
function keyHints(i: AdviceInput, cards: readonly string[]): string[] {
  const given = new Set(cards.flatMap((id) => i.support?.(id)?.hintSkills ?? []));
  return (i.missing ?? [])
    .filter((x) => x.training && given.has(x.skillId))
    .filter((x) => i.factorRun || isKey(i, x.skillId))
    .sort((a, b) => Number(isKey(i, b.skillId)) - Number(isKey(i, a.skillId)))
    .flatMap((x) => i.skills?.byId(x.skillId)?.name ?? []);
}

const deckOf = (i: AdviceInput) => i.state.deck.supports.filter((id): id is string => !!id);

/** 덱에 남은 필수·핵심 힌트 */
export const deckKeyHints = (i: AdviceInput): string[] => keyHints(i, deckOf(i));

/** 이 얼굴일 수 있는 카드. sure = 덱 6장의 유형을 모두 알고 하나로 좁혀짐 */
function cardsOf(i: AdviceInput, p: TrainingPartner): { ids: string[]; sure: boolean } {
  const deck = deckOf(i);
  if (p.type == null) return { ids: deck, sure: false };
  const types = deck.map((id) => i.support?.(id)?.type);
  const ids = deck.filter((_, k) => types[k] === p.type || types[k] == null);
  const known = i.state.deck.supports.length === deck.length && types.every((t) => t != null);
  return { ids, sure: known && ids.length === 1 };
}

/** 눌러 본 훈련의 `!`가 핵심 힌트일 수 있는지. 아니거나 남은 핵심 힌트가 없으면 null */
export function hintReason(i: AdviceInput, read: TrainingMenuRead): HintReason | null {
  if (!read.partners) return vague(keyHints(i, deckOf(i)));
  // 얼굴의 `!` 자리만 가려졌으면(null) 그 카드일 수도 있다
  const maybe = read.partners.filter((p) => p.hint !== false && p.type !== 'none');
  const shown = maybe.filter((p) => p.hint);
  if (shown.length === 1) {
    // `!`가 보이는 카드가 하나로 좁혀지고 핵심이 남았으면, 가려진 얼굴이 있어도 그 카드는 맞다
    const { ids, sure } = cardsOf(i, shown[0]!);
    const names = sure ? keyHints(i, ids) : [];
    if (names.length) return { supportId: ids[0]!, names };
  }
  return vague(keyHints(i, [...new Set(maybe.flatMap((p) => cardsOf(i, p).ids))]));
}

/** 누가 주는지 모름 */
const vague = (names: string[]): HintReason | null =>
  names.length ? { supportId: null, names } : null;
