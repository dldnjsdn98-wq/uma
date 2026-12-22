/** 육성 우마무스메 목록 거르기(순수 함수) */
import type { CardView, CharacterView } from '@uma/data';
import type { OwnedFilter } from './ownership.ts';
import { matchItem } from './search.ts';

export interface CardFilter {
  query: string;
  owned: OwnedFilter;
}

/** 캐릭터 한 명과 화면에 보이는 의상 id */
export interface CharacterRow {
  ch: CharacterView;
  ids: string[];
}

const passOwned = (filter: OwnedFilter, isOwned: boolean) =>
  filter === 'all' || (filter === 'owned') === isOwned;

export function filterCards(
  cards: readonly CardView[],
  ownedIds: ReadonlySet<string>,
  f: CardFilter,
): CardView[] {
  return cards.filter((c) => matchItem(f.query, c) && passOwned(f.owned, ownedIds.has(c.id)));
}

export function characterRow(
  ch: CharacterView,
  visible: ReadonlyMap<string, CardView>,
): CharacterRow {
  return { ch, ids: ch.cardIds.filter((id) => visible.has(id)) };
}

/** 의상 하나라도 검색에 맞고, 하나라도 보유했으면 보유로 본다. 보이는 의상이 없는 캐릭터는 뺀다. */
export function filterCharacters(
  characters: readonly CharacterView[],
  visible: ReadonlyMap<string, CardView>,
  ownedIds: ReadonlySet<string>,
  f: CardFilter,
): CharacterRow[] {
  return characters
    .map((ch) => characterRow(ch, visible))
    .filter(
      ({ ids }) =>
        ids.some((id) => matchItem(f.query, visible.get(id)!)) &&
        passOwned(
          f.owned,
          ids.some((id) => ownedIds.has(id)),
        ),
    );
}
