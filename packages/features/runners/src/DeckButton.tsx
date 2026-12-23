import { useState } from 'preact/hooks';
import type { MissingSkill } from '@uma/domain/runner-analysis';
import { Button, Dialog } from '@uma/ui';
import { canFindCards, findCards } from './actions.ts';
import { m } from './messages.ts';
import { deckTargets } from './model.ts';

/** 빠진 스킬을 덱으로 넘긴다. 덱에 고정한 카드가 풀리므로 먼저 묻는다 */
export function DeckButton({
  cardId,
  missing,
}: {
  cardId: string | null;
  missing: readonly MissingSkill[];
}) {
  const [open, setOpen] = useState(false);
  const ids = deckTargets(missing);
  if (!cardId || ids.length === 0 || !canFindCards()) return null;
  return (
    <>
      <Button size="sm" icon="deck" onClick={() => setOpen(true)}>
        {m.deck.find}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.deck.title}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {m.deck.cancel}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setOpen(false);
                void findCards(cardId, ids);
              }}
            >
              {m.deck.ok}
            </Button>
          </>
        }
      >
        <p>{m.deck.confirm(ids.length)}</p>
      </Dialog>
    </>
  );
}
