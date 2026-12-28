import { Badge, Button, Chip, ChipGroup, IconButton } from '@uma/ui';
import type { ComponentChildren } from 'preact';
import { m } from './messages.ts';
import {
  RESULT_SEND,
  type DeckOffer,
  type OverlaySnapshot,
  type PastOffer,
  type ResultOffer,
} from './overlay-model.ts';

type OnAction = (type: string) => void;

/** 버블 패널·오버레이의 제안(T19b): 저장한 덱과 잇기, 끝난 육성의 인자 등록. 이벤트 선택지보다 아래에 두고, 닫을 수 있다 */
export function Offers({ snap, onAction }: { snap: OverlaySnapshot; onAction: OnAction }) {
  return (
    <>
      {snap.deckOffer && <DeckCard offer={snap.deckOffer} onAction={onAction} />}
      {snap.pastOffer && <PastCard offer={snap.pastOffer} onAction={onAction} />}
      {snap.result && <ResultCard result={snap.result} onAction={onAction} />}
    </>
  );
}

function Card({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}) {
  return (
    <section class="training-offer" aria-label={title}>
      <div class="training-offer__head">
        <strong>{title}</strong>
        <IconButton icon="close" label={m.offer.close(title)} onClick={onClose} />
      </div>
      {children}
    </section>
  );
}

function DeckCard({ offer, onAction }: { offer: DeckOffer; onAction: OnAction }) {
  const linked = offer.kind === 'linked';
  return (
    <Card title={m.match.title} onClose={() => onAction('deck-close')}>
      <span>{linked ? m.match.linked[offer.deck] : m.match.near(offer.changed, offer.unread)}</span>
      <Button
        size="sm"
        variant={linked ? 'secondary' : 'primary'}
        {...(linked ? {} : { icon: 'deck' as const })}
        onClick={() => onAction(linked ? 'deck-undo' : 'deck-load')}
      >
        {linked ? m.match.undo : m.match.load}
      </Button>
    </Card>
  );
}

function PastCard({ offer, onAction }: { offer: PastOffer; onAction: OnAction }) {
  const used = offer.kind === 'used';
  const what = [offer.purpose && m.plan.purposes[offer.purpose], m.plan.entries(offer.entries)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card title={m.past.title} onClose={() => onAction('past-close')}>
      <span>{used ? m.past.used(what) : what}</span>
      <Button
        size="sm"
        variant={used ? 'secondary' : 'primary'}
        onClick={() => onAction(used ? 'past-undo' : 'past-use')}
      >
        {used ? m.match.undo : m.past.use}
      </Button>
    </Card>
  );
}

function ResultCard({ result, onAction }: { result: ResultOffer; onAction: OnAction }) {
  const done = result.state === 'sent' || result.state === 'unlinked';
  return (
    <Card title={m.factors.title} onClose={() => onAction('result-close')}>
      {result.trainee && <span class="uma-muted">{result.trainee}</span>}
      {done ? (
        <span role="status">
          <Badge tone="ok" icon="check">
            {m.factors.done}
          </Badge>
          {result.state === 'unlinked' && <span class="uma-muted"> {m.factors.unlinked}</span>}
        </span>
      ) : (
        <>
          {result.people.length > 1 && <span>{m.factors.several}</span>}
          {result.people.map((p) => (
            <div key={p.id} class="training-offer__person">
              <ChipGroup label={m.factors.title}>
                {p.heads.map((f) => (
                  <Chip key={f.color} factor={f.color}>
                    {f.name} {'★'.repeat(f.stars ?? 0)}
                  </Chip>
                ))}
                {p.whites > 0 && <Chip factor="white">{m.factors.whites(p.whites)}</Chip>}
              </ChipGroup>
              <Button
                size="sm"
                variant="primary"
                loading={result.state === 'sending'}
                onClick={() => onAction(RESULT_SEND + p.id)}
              >
                {m.factors.send}
              </Button>
            </div>
          ))}
          {result.state === 'failed' && (
            <span role="alert">
              <Badge tone="warn" icon="warning">
                {m.factors.failed}
              </Badge>
            </span>
          )}
          {result.dropped > 0 && <span class="uma-muted">{m.factors.dropped(result.dropped)}</span>}
        </>
      )}
    </Card>
  );
}
