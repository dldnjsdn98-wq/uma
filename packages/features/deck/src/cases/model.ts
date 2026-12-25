/** 챙길 스킬로 카드 찾기(DECK-14)의 화면용 계산(순수 함수) */
import { listedSupports } from '@uma/feature-collection/selectors';
import type { CaseCard, DeckCase } from '@uma/domain/deck';
import type { Design, DesignContext } from '../model.ts';
import { EMPTY_SLOTS, RENTAL_SLOT, type DeckEventChoice, type DeckState } from '../store.ts';

/** 후보 카드. 쓸 수 없는 카드도 이유와 함께 넣는다(못 얻는 스킬 설명용) */
export function caseCards(ctx: DesignContext, design: Pick<Design, 'trainee'>): CaseCard[] {
  const { catalog } = ctx.data;
  const listed = new Set(
    listedSupports(catalog, { includeUpcoming: ctx.includeUpcoming, today: ctx.today }).map(
      (s) => s.id,
    ),
  );
  return catalog.supports.map((s) => ({
    id: s.id,
    characterId: s.characterId,
    owned: ctx.ownership.hasSupport(s.id),
    hintSkills: s.hintSkills,
    eventSkills: s.eventSkills,
    blocked: !listed.has(s.id)
      ? 'unreleased'
      : s.characterId !== null && s.characterId === design.trainee?.characterId
        ? 'trainee'
        : s.rarity < 3 && !ctx.state.includeLowerRarity
          ? 'rarity'
          : undefined,
  }));
}

/** 이벤트 선택지를 읽어야 하는 카드: 고른 스킬을 이벤트로만 주는 카드 */
export const cardsNeedingEvents = (cards: readonly CaseCard[], wanted: ReadonlySet<string>) =>
  cards
    .filter(
      (c) => !c.blocked && c.eventSkills.some((id) => wanted.has(id) && !c.hintSkills.includes(id)),
    )
    .map((c) => c.id);

/** 대여는 한 칸이라 미보유가 두 장 이상인 경우는 덱에 넣을 수 없다 */
export const canApply = (c: DeckCase) => c.slots.filter((s) => !s.owned).length <= 1;

/** 경우를 덱에 적용할 값: 카드를 칸에 고정하고, 고를 이벤트 선택지와 스킬을 주는 자동 단계를 함께 저장한다 */
export function applyCase(c: DeckCase): Pick<DeckState, 'locked' | 'eventChoices'> {
  const locked = [...EMPTY_SLOTS];
  let next = 0;
  for (const s of c.slots) locked[s.rental ? RENTAL_SLOT : next++] = s.cardId;
  const eventChoices = c.slots.flatMap((s) =>
    s.option.picks
      .filter((p) => p.kind === 'choice' || p.skills.length > 0)
      .map((p): DeckEventChoice => ({
        cardId: s.cardId,
        eventId: p.eventId,
        choiceIndex: p.choiceIndex,
        skillIds: p.skills.map((x) => x.skillId),
        ...(p.kind !== 'choice' && { auto: true }),
      })),
  );
  return { locked, eventChoices };
}
