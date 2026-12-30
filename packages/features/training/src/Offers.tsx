import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { ActionRow, Badge, Button, Chip, ChipGroup, IconButton, LinkList, SlotTray } from '@uma/ui';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Headline } from './Headline.tsx';
import { m } from './messages.ts';
import {
  JOIN_USE,
  RESULT_SEND,
  type DeckOffer,
  type JoinDeckView,
  type OverlaySnapshot,
  type PastOffer,
  type ResultOffer,
} from './overlay-model.ts';

type OnAction = (type: string) => void;

/** 버블 패널·오버레이의 제안(T19b): 저장한 덱과 잇기, 끝난 육성의 인자 등록. 이벤트 선택지보다 아래에 두고, 닫을 수 있다 */
export function Offers(p: {
  snap: OverlaySnapshot;
  onAction: OnAction;
  onOpenApp?: (() => void) | undefined;
}) {
  const hold = useOffers(p.snap, p.onAction);
  return (
    <>
      <JoinOfferCard hold={hold} onOpenApp={p.onOpenApp} />
      <OtherOffers snap={p.snap} hold={hold} />
    </>
  );
}

type Hold = ReturnType<typeof useOffers>;

/** 어느 덱으로 이어 가는지. 패널이 묻는 카드만 위에 따로 둔다(T30) */
export function JoinOfferCard({
  hold: { shown, busy, press },
  lead = false,
  onOpenApp,
}: {
  hold: Hold;
  /** 묻는 문장이 패널의 큰 제목 */
  lead?: boolean;
  onOpenApp?: (() => void) | undefined;
}) {
  if (!shown?.joinOffer) return null;
  const { joinOffer: offer } = shown;
  const rest = {
    busy,
    onAction: press,
    onPick: () => {
      press('join-pick');
      onOpenApp?.();
    },
  };
  return offer.kind === 'ask' ? (
    <JoinAsk decks={offer.decks} lead={lead} {...rest} />
  ) : (
    <JoinLinked name={offer.name} {...rest} />
  );
}

/** 이어받기 말고 나머지 제안 */
export function OtherOffers({
  snap,
  hold: { shown, busy, press },
}: {
  snap: OverlaySnapshot;
  hold: Hold;
}) {
  return (
    <>
      {shown?.deckOffer && <DeckCard offer={shown.deckOffer} busy={busy} onAction={press} />}
      {shown?.pastOffer && <PastCard offer={shown.pastOffer} busy={busy} onAction={press} />}
      {snap.result && <ResultCard result={snap.result} onAction={press} />}
    </>
  );
}

/** 누른 단추는 이만큼(ms) 그 자리에 둔다: 이어서 한 번 더 누른 것이 새로 온 단추에 닿지 않게(D382) */
const HOLD_MS = 700;

/**
 * 누른 뒤 잠깐은 더 누를 수 없고, 닫은 것이 아니면 제안의 자리도 그대로 둔다.
 * 카드를 나눠 두는 곳은 이 손잡이 하나를 함께 쓰고, 어느 자리에 둘지도 `shown`으로 정한다
 */
export function useOffers(snap: OverlaySnapshot | null, onAction: OnAction | undefined) {
  const [held, setHeld] = useState<{ snap: OverlaySnapshot | null; type: string } | null>(null);
  const pressed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const press = (type: string) => {
    if (pressed.current) return;
    pressed.current = true;
    if (!type.endsWith('-close')) setHeld({ snap, type });
    timer.current = setTimeout(() => {
      pressed.current = false;
      setHeld(null);
    }, HOLD_MS);
    onAction?.(type);
  };
  return { shown: held?.snap ?? snap, busy: held?.type ?? null, press };
}

function Card({
  title,
  undo,
  onClose,
  children,
}: {
  title: string;
  /** [되돌리기]. 앞서 누른 단추의 자리가 아니라 닫기 옆에 둔다(D382) */
  undo?: ComponentChildren;
  onClose: () => void;
  children: ComponentChildren;
}) {
  return (
    <section class="training-offer" aria-label={title}>
      <div class="training-offer__head">
        <strong>{title}</strong>
        <span class="training-offer__side">
          {undo}
          <IconButton icon="close" label={m.offer.close(title)} onClick={onClose} />
        </span>
      </div>
      {children}
    </section>
  );
}

interface OfferProps<T> {
  offer: T;
  /** 방금 누른 동작 */
  busy: string | null;
  onAction: OnAction;
}

function OfferButton({
  type,
  busy,
  onAction,
  children,
  ...look
}: Omit<OfferProps<never>, 'offer'> & {
  type: string;
  variant: 'primary' | 'ghost';
  icon?: 'deck';
  children: ComponentChildren;
}) {
  return (
    <Button size="sm" {...look} loading={busy === type} onClick={() => onAction(type)}>
      {children}
    </Button>
  );
}

function DeckCard({ offer, ...rest }: OfferProps<DeckOffer>) {
  const linked = offer.kind === 'linked';
  return (
    <Card
      title={m.match.title}
      undo={
        linked && (
          <OfferButton type="deck-undo" variant="ghost" {...rest}>
            {m.match.undo}
          </OfferButton>
        )
      }
      onClose={() => rest.onAction('deck-close')}
    >
      <span>{linked ? m.match.linked[offer.deck] : m.match.near(offer.changed, offer.unread)}</span>
      {!linked && (
        <OfferButton type="deck-load" variant="primary" icon="deck" {...rest}>
          {m.match.load}
        </OfferButton>
      )}
    </Card>
  );
}

interface JoinProps extends Omit<OfferProps<never>, 'offer'> {
  /** 앱의 덱 창을 연다 */
  onPick: () => void;
}

/** 이어받을 덱을 넣었음(TRN-18): 한 줄과 [바꾸기]·[되돌리기] */
function JoinLinked({ name, onPick, ...rest }: JoinProps & { name: string }) {
  return (
    <Card
      title={m.join.title}
      undo={
        <OfferButton type="join-undo" variant="ghost" {...rest}>
          {m.match.undo}
        </OfferButton>
      }
      onClose={() => rest.onAction('join-close')}
    >
      <span role="status">{m.join.linked(name)}</span>
      <Button size="sm" variant="ghost" onClick={onPick}>
        {m.join.change}
      </Button>
    </Card>
  );
}

/** 어느 덱인지 묻기(TRN-18, T30): 물음 한 문장, 가장 그럴듯한 덱의 카드 6장, 큰 단추. 나머지는 [다른 덱 고르기] 뒤에 */
function JoinAsk({
  decks: [best, ...others],
  lead,
  busy,
  onAction,
  onPick,
}: JoinProps & { decks: readonly JoinDeckView[]; lead: boolean }) {
  const [more, setMore] = useState(false);
  // 누르려는 사이에 권하는 덱이 바뀌면 단추가 하는 일도 바뀐다: 잠깐 받지 않는다(D382)
  const asked = useRef({ id: best?.id, at: 0 });
  if (asked.current.id !== best?.id) asked.current = { id: best?.id, at: Date.now() };
  const steady = (run: () => void) => () => {
    if (Date.now() - asked.current.at >= HOLD_MS) run();
  };
  const title = best ? m.join.ask(best.name) : m.join.askNone;
  const never = steady(() => onAction('join-close'));
  const pick = steady(onPick);
  return (
    <section class="training-overlay__group training-join" aria-label={m.join.title}>
      {lead ? <Headline>{title}</Headline> : <h2 class="uma-heading">{title}</h2>}
      {best && (
        <SlotTray
          layout="row"
          label={best.name}
          slots={best.cards.map(
            (c) => c && { name: c.name, image: assetUrl('supports', c.id, 48, ASSET_BASE) },
          )}
        />
      )}
      <p class="uma-muted">{m.join.why}</p>
      <div class="training-overlay__chunk">
        {best ? (
          <Button
            variant="primary"
            size="lg"
            block
            loading={busy === JOIN_USE + best.id}
            onClick={steady(() => onAction(JOIN_USE + best.id))}
          >
            {m.join.go}
          </Button>
        ) : (
          <Button variant="primary" size="lg" block onClick={pick}>
            {m.join.pick}
          </Button>
        )}
        {best ? (
          <Button size="lg" block aria-expanded={more} onClick={() => setMore(!more)}>
            {m.join.others}
          </Button>
        ) : (
          <Button size="lg" block onClick={never}>
            {m.join.never}
          </Button>
        )}
        {best && more && (
          <LinkList label={m.join.others} plain>
            {others.map((d) => (
              <ActionRow key={d.id} onClick={steady(() => onAction(JOIN_USE + d.id))}>
                {d.name}
              </ActionRow>
            ))}
            <ActionRow onClick={pick}>{m.join.inApp}</ActionRow>
            <ActionRow onClick={never}>{m.join.never}</ActionRow>
          </LinkList>
        )}
      </div>
    </section>
  );
}

function PastCard({ offer, ...rest }: OfferProps<PastOffer>) {
  const used = offer.kind === 'used';
  const what = [offer.purpose && m.plan.purposes[offer.purpose], m.plan.entries(offer.entries)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card
      title={m.past.title}
      undo={
        used && (
          <OfferButton type="past-undo" variant="ghost" {...rest}>
            {m.match.undo}
          </OfferButton>
        )
      }
      onClose={() => rest.onAction('past-close')}
    >
      <span>{used ? m.past.used(what) : what}</span>
      {!used && (
        <OfferButton type="past-use" variant="primary" {...rest}>
          {m.past.use}
        </OfferButton>
      )}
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
