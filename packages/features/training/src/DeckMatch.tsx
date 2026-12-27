import { Badge, Button } from '@uma/ui';
import { linkedDeck, loadNear, nearSaved, skipNear, unlinkDeck } from './deck-match-state.ts';
import { m } from './messages.ts';

/** 저장한 덱과 이은 것을 알리고 되돌리기, 거의 같은 덱이면 [불러오기] 권하기(TRN-11) */
export function DeckMatch() {
  const deck = linkedDeck.value;
  const near = nearSaved.value;
  if (deck)
    return (
      <div class="training-bar" role="status">
        <Badge tone="accent" icon="deck">
          {m.match.linked[deck]}
        </Badge>
        <Button size="sm" variant="ghost" onClick={unlinkDeck}>
          {m.match.undo}
        </Button>
      </div>
    );
  if (!near) return null;
  return (
    <div class="training-bar" role="status">
      <span>{m.match.near(near.changed, near.unread)}</span>
      <Button size="sm" icon="deck" onClick={loadNear}>
        {m.match.load}
      </Button>
      <Button size="sm" variant="ghost" onClick={skipNear}>
        {m.match.skip}
      </Button>
    </div>
  );
}
