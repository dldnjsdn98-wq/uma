/**
 * 훈련의 힌트 `!`(TRN-13 3단계). 단추의 `!`는 눌러 보지 않은 훈련도 알지만 누가 주는지는 눌러 봐야 안다.
 * 어느 스킬이 나올지는 알 수 없으므로, 필수·핵심 힌트가 남았다는 것까지만 말한다
 */
import type { TrainingPartner } from '@uma/schema/capture';
import type { StatName } from '../training/index.ts';
import { isKey } from './rules.ts';
import {
  STAT_KEYS,
  type AdviceInput,
  type TrainingMenuRead,
  type TrainingReason,
} from './types.ts';

/** `!`가 뜬 훈련. 나중에 읽은 단추가 먼저이고, 단추가 가려졌으면 얼굴의 `!`로 안다 */
export function hintedTrainings(menus: readonly TrainingMenuRead[]): StatName[] {
  return STAT_KEYS.filter((stat, k) => {
    const button = menus.findLast((r) => r.hintButtons?.[k] != null)?.hintButtons?.[k];
    if (button != null) return button;
    const read = menus.findLast((r) => r.selected === stat);
    return !!read?.partners?.some((p) => p.hint);
  });
}

/** 카드들이 훈련 힌트로 주는 스킬 가운데 못 받은 필수·핵심 */
function keyHints(i: AdviceInput, cards: readonly string[]): string[] {
  const given = new Set(cards.flatMap((id) => i.support?.(id)?.hintSkills ?? []));
  return (i.missing ?? [])
    .filter((x) => x.training && given.has(x.skillId) && isKey(i, x.skillId))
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
export function hintReason(
  i: AdviceInput,
  read: TrainingMenuRead,
): Extract<TrainingReason, { kind: 'hint' }> | null {
  let ids = deckOf(i);
  let supportId: string | null = null;
  if (read.partners) {
    const from = read.partners
      // 얼굴의 `!` 자리만 가려졌으면(null) 그 카드일 수도 있다
      .filter((p) => p.hint !== false && p.type !== 'none')
      .map((p) => ({ ...cardsOf(i, p), hint: p.hint }));
    ids = [...new Set(from.flatMap((x) => x.ids))];
    if (from.length === 1 && from[0]!.sure && from[0]!.hint) supportId = ids[0]!;
  }
  const names = keyHints(i, ids);
  return names.length ? { kind: 'hint', supportId, names } : null;
}
