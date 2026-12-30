import { assetUrl } from '@uma/assets';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { remainingEvents, type OwnerEvents } from '@uma/domain/training';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Checkbox, Chip, EmptyState, ImageCard, Panel, ProgressBar } from '@uma/ui';
import { useState } from 'preact/hooks';
import { deckEvents, names } from './data.ts';
import { m } from './messages.ts';
import { eventName, gradeOf, importantLeft, isImportant, ownerLabel } from './model.ts';
import { Unresolved } from './Review.tsx';
import { markEvent, state } from './state.ts';

/** 남은 이벤트 탭: 주인(서포트·육성마·공통)별 이벤트와 발생 체크 */
export function EventsTab({ onEditDeck }: { onEditDeck: () => void }) {
  const d = deckEvents.value;
  const deck = state.value.deck;
  if (!deck.trainee && !deck.supports.some(Boolean))
    return (
      <EmptyState
        icon="deck"
        title={m.events.noDeck}
        action={<Button onClick={onEditDeck}>{m.deck.edit}</Button>}
      />
    );
  if (!d) return <ProgressBar label={m.tabs.events} />;
  const owners = remainingEvents(state.value, d.index);
  return (
    <div class="training-stack">
      {owners.map((o) => (
        <OwnerBlock key={o.owner.kind === 'support' ? `s${o.owner.slot}` : o.owner.kind} o={o} />
      ))}
      {!owners.length && <EmptyState icon="info" title={m.events.noData} />}
      <Unresolved kind="event" />
      {d.attribution && <p class="uma-muted">{d.attribution}</p>}
    </div>
  );
}

function OwnerBlock({ o }: { o: OwnerEvents }) {
  const profile = activeGoalProfile.value;
  const [open, setOpen] = useState(o.owner.kind === 'support');
  const important = importantLeft(profile, o);
  return (
    <Panel>
      <button
        type="button"
        class="training-owner"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {o.owner.kind === 'support' && (
          <ImageCard
            alt=""
            src={assetUrl('supports', o.owner.id, 32, ASSET_BASE)}
            size={32}
            ratio={0.75}
          />
        )}
        <strong class="training-row__main">{ownerLabel(o.owner, names)}</strong>
        {important > 0 && (
          <Badge tone="accent" icon="star">
            {m.events.important} {important}
          </Badge>
        )}
        <Badge tone={o.remaining || o.unknown ? 'neutral' : 'ok'}>
          {m.events.remaining(o.remaining, o.total, o.unknown)}
        </Badge>
      </button>
      {open && (
        <ul class="training-rows">
          {o.events.map((e) => (
            <li key={e.id} class="training-row">
              <Checkbox
                checked={e.seen}
                onChange={(v) => markEvent(e.id, v)}
                label={<span class={e.seen || e.gone ? 'uma-muted' : ''}>{eventName(e)}</span>}
              />
              {e.gone && <Badge tone="neutral">{m.missing.gone}</Badge>}
              {e.unknown && <Badge tone="neutral">{m.events.unknown}</Badge>}
              <span class="training-spacer" />
              {e.hints.map((h) => {
                const g = gradeOf(profile, h.skillId);
                return (
                  <Chip
                    key={h.skillId ?? h.name}
                    {...(isImportant(g) ? { icon: 'star' as const } : {})}
                  >
                    {h.name}
                  </Chip>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
