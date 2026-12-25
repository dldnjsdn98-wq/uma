/** 보유 화면의 육성 우마무스메 탭: 의상별 격자, 캐릭터별 격자와 드로어 */
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CardView, CharacterView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import {
  Button,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  ImageCard,
  SearchInput,
  Segmented,
} from '@uma/ui';
import { characterRow, filterCards, filterCharacters, type CharacterRow } from './card-list.ts';
import { m } from './messages.ts';
import { saveCards } from './owned-state.ts';
import type { OwnedFilter } from './ownership.ts';
import { Sentinel, useProgressive } from './progressive.tsx';
import { releaseBadge, releaseNote } from './release-badge.tsx';
import { ownership } from './selectors.ts';

type View = 'costume' | 'character';

export function CardsTab({
  cards,
  characters,
}: {
  cards: CardView[];
  characters: readonly CharacterView[];
}) {
  const ownedIds = ownership.all().cards;
  const query = useSignal('');
  const view = useSignal<View>('costume');
  const ownedFilter = useSignal<OwnedFilter>('all');
  const openChar = useSignal<string | null>(null);

  // 서랍을 여닫거나 목록을 더 그릴 때는 다시 거르지 않는다
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const [shownCards, charRows] = useMemo(() => {
    const filter = { query: query.value, owned: ownedFilter.value };
    return [
      filterCards(cards, ownedIds, filter),
      filterCharacters(characters, byId, ownedIds, filter),
    ];
  }, [cards, characters, byId, ownedIds, query.value, ownedFilter.value]);
  const costume = view.value === 'costume';
  const count = costume ? shownCards.length : charRows.length;
  const resetKey = [view.value, query.value, ownedFilter.value].join('|');
  const cardList = useProgressive(shownCards, resetKey);
  const charList = useProgressive(charRows, resetKey);
  // 목록에서 걸러진 캐릭터도 열어 둔 드로어는 남긴다
  const selected = characters.find((c) => c.id === openChar.value);

  const toggleOwned = (f: OwnedFilter) => (ownedFilter.value = ownedFilter.value === f ? 'all' : f);

  return (
    <>
      <div class="collection-toolbar">
        <SearchInput label={m.search} value={query.value} onChange={(v) => (query.value = v)} />
        <Segmented<View>
          label={m.view.label}
          value={view.value}
          onChange={(v) => (view.value = v)}
          items={[
            { value: 'costume', label: m.view.costume },
            { value: 'character', label: m.view.character },
          ]}
        />
        <ChipGroup label={m.filter.label}>
          <Chip selected={ownedFilter.value === 'owned'} onClick={() => toggleOwned('owned')}>
            {m.filter.owned}
          </Chip>
          <Chip selected={ownedFilter.value === 'unowned'} onClick={() => toggleOwned('unowned')}>
            {m.filter.unowned}
          </Chip>
        </ChipGroup>
        <span class="collection-count uma-num" aria-live="polite">
          {m.count(count)}
        </span>
      </div>
      {count === 0 ? (
        <EmptyState icon="search" title={m.empty} />
      ) : (
        <div class="uma-image-grid" data-testid={costume ? 'card-grid' : undefined}>
          {costume
            ? cardList.visible.map((c) => (
                <CostumeTile key={c.id} card={c} owned={ownedIds.has(c.id)} />
              ))
            : charList.visible.map((row) => (
                <CharacterTile
                  key={row.ch.id}
                  row={row}
                  ownedIds={ownedIds}
                  selected={openChar.value === row.ch.id}
                  onOpen={() => (openChar.value = row.ch.id)}
                />
              ))}
          <Sentinel list={costume ? cardList : charList} />
        </div>
      )}
      {selected && (
        <CharacterDrawer
          row={characterRow(selected, byId)}
          byId={byId}
          ownedIds={ownedIds}
          onClose={() => (openChar.value = null)}
        />
      )}
    </>
  );
}

function CostumeTile({ card, owned }: { card: CardView; owned: boolean }) {
  return (
    <ImageCard
      src={assetUrl('cards', card.id, 112, ASSET_BASE)}
      alt={card.display.label}
      title={card.display.name}
      subtitle={card.display.title}
      size={112}
      ratio={1}
      owned={owned}
      selected={owned}
      onClick={() => saveCards([card.id], !owned)}
      overlay={releaseBadge(card.dates, owned)}
    />
  );
}

function CharacterTile({
  row: { ch, ids },
  ownedIds,
  selected,
  onOpen,
}: {
  row: CharacterRow;
  ownedIds: ReadonlySet<string>;
  selected: boolean;
  onOpen: () => void;
}) {
  const n = ids.filter((id) => ownedIds.has(id)).length;
  return (
    <ImageCard
      src={assetUrl('cards', ids[0]!, 112, ASSET_BASE)}
      alt={ch.displayName}
      title={ch.displayName}
      subtitle={m.character.ownedOf(n, ids.length)}
      size={112}
      ratio={1}
      owned={n > 0}
      selected={selected}
      onClick={onOpen}
    />
  );
}

/** 캐릭터 한 명의 의상을 하나씩 또는 한꺼번에 바꾼다. */
function CharacterDrawer({
  row,
  byId,
  ownedIds,
  onClose,
}: {
  row: CharacterRow;
  byId: ReadonlyMap<string, CardView>;
  ownedIds: ReadonlySet<string>;
  onClose: () => void;
}) {
  const notes = row.ids.flatMap((id) => {
    const card = byId.get(id)!;
    const text = releaseNote(card.dates);
    return text ? [{ id, title: card.display.title, text }] : [];
  });
  return (
    <Drawer
      docked
      open
      onClose={onClose}
      title={row.ch.displayName}
      footer={
        <div class="collection-actions">
          <Button variant="primary" icon="check" onClick={() => saveCards(row.ids, true)}>
            {m.character.ownAll}
          </Button>
          <Button onClick={() => saveCards(row.ids, false)}>{m.character.clearAll}</Button>
        </div>
      }
    >
      <div class="uma-image-grid collection-grid--drawer">
        {row.ids.map((id) => {
          const c = byId.get(id)!;
          return (
            <ImageCard
              key={id}
              src={assetUrl('cards', id, 72, ASSET_BASE)}
              alt={c.display.label}
              title={c.display.title}
              size={72}
              owned={ownedIds.has(id)}
              selected={ownedIds.has(id)}
              onClick={() => saveCards([id], !ownedIds.has(id))}
            />
          );
        })}
      </div>
      {notes.length > 0 && (
        <ul class="collection-notes" aria-label={m.release.label}>
          {notes.map((n) => (
            <li key={n.id}>
              <span>{n.title}</span>
              <span class="uma-muted">{n.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
