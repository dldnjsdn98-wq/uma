import { Badge, Button } from '@uma/ui';
import { useState } from 'preact/hooks';
import { closeJoin, joinLinked, joinOffer, undoJoinDeck, loadJoinDeck } from './join-deck.ts';
import { m } from './messages.ts';

/** 앱 화면의 이어받기(TRN-18). 버블의 카드와 같은 일을 한다. 넣은 알림은 버블에서 닫혀도 여기 남는다 */
export function JoinDeck({ onEditDeck }: { onEditDeck: () => void }) {
  const [more, setMore] = useState(false);
  const linked = joinLinked.value;
  if (linked)
    return (
      <div class="training-bar" role="status">
        <Badge tone="accent" icon="deck">
          {m.join.linked(linked)}
        </Badge>
        <Button size="sm" variant="ghost" onClick={onEditDeck}>
          {m.join.change}
        </Button>
        <Button size="sm" variant="ghost" onClick={undoJoinDeck}>
          {m.match.undo}
        </Button>
      </div>
    );
  const offer = joinOffer.value;
  if (offer?.kind !== 'ask') return null;
  const [best, ...others] = offer.decks;
  return (
    <div class="training-bar" role="status">
      {best ? (
        <Button size="sm" variant="primary" icon="deck" onClick={() => loadJoinDeck(best.id)}>
          {m.join.use(best.name)}
        </Button>
      ) : (
        <span>{m.join.none}</span>
      )}
      {more &&
        others.map((d) => (
          <Button key={d.id} size="sm" onClick={() => loadJoinDeck(d.id)}>
            {d.name}
          </Button>
        ))}
      {best && !more ? (
        <Button size="sm" variant="ghost" onClick={() => setMore(true)}>
          {m.join.more}
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={onEditDeck}>
          {m.join.pick}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={closeJoin}>
        {m.match.skip}
      </Button>
    </div>
  );
}
