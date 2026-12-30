/** 추천 덱 고르기: 지금 쓰는 덱은 크게 따로 보이고, 여기에는 나머지를 한 줄씩 둔다 */
import { useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, ImageCard, Notice, toast } from '@uma/ui';
import { deckState, save, withChosen } from './actions.ts';
import { cm } from './cases/messages.ts';
import { loadSupportEvents } from './data.ts';
import { DeckSkills } from './DeckSkills.tsx';
import { skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { deckChoices, pickCards, type Design, type DesignContext } from './model.ts';
import { MissingSkills, missingTargets } from './SkillLines.tsx';
import type { ShownDesign } from './useDesign.ts';

const cardIds = (d: Pick<Design, 'slots'>) => d.slots.map((s) => s?.cardId ?? null);
const sameCards = (a: Design, b: Design) => {
  const ids = new Set(cardIds(a));
  return cardIds(b).every((id) => ids.has(id));
};
const covered = (d: Design) =>
  new Set(
    d.coverage.targets.flatMap((t) =>
      t.status === 'deck' || t.status === 'body' ? [t.skillId] : [],
    ),
  );

/** 고른 덱을 저장한다. null이면 추천으로 되돌린다 */
async function choose(goalId: string, deck: Parameters<typeof withChosen>[2]) {
  const before = deckState.value.value.chosen;
  if (!(await save((s) => ({ chosen: withChosen(s.chosen, goalId, deck) })))) return;
  toast.success(deck ? m.options.used : m.options.restored, {
    duration: 8000,
    action: { label: cm.undo, onClick: () => void save({ chosen: before }) },
  });
}

/** [이 덱 쓰기]: 고를 이벤트 선택지까지 함께 저장한다 */
async function applyDeck(ctx: DesignContext, design: Design) {
  // 못 읽으면 카드만 남긴다. 선택지는 비어 있는 것으로 보인다
  const events = await loadSupportEvents(pickCards(ctx, design)).catch(() => null);
  await choose(ctx.profile.goal.id, {
    slots: cardIds(design),
    eventChoices: events ? deckChoices(ctx, design, events.byCard) : [...ctx.state.eventChoices],
  });
}

/** 지금 쓰는 덱과 비교해 더 얻거나 못 얻는 스킬 */
function Difference({ ctx, design, used }: { ctx: DesignContext; design: Design; used: Design }) {
  const [mine, now] = [covered(design), covered(used)];
  const names = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
    [...a].filter((id) => !b.has(id)).map((id) => skillName(ctx.data, id));
  const [more, less] = [names(mine, now), names(now, mine)];
  return (
    <>
      {more.length > 0 && (
        <span class="deck-row">
          <Badge tone="ok" icon="plus">
            {m.options.more}
          </Badge>
          {more.join(', ')}
        </span>
      )}
      {less.length > 0 && (
        <span class="deck-row">
          <Badge icon="minus">{m.options.less}</Badge>
          <span class="uma-muted">{less.join(', ')}</span>
        </span>
      )}
    </>
  );
}

function Option({
  ctx,
  design,
  used,
  title,
  onPick,
}: {
  ctx: DesignContext;
  design: Design;
  used: Design;
  title: string;
  onPick: (cardId: string) => void;
}) {
  const { data } = ctx;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { targets } = design.coverage;
  const got = covered(design);
  const listed = targets.filter((t) => t.guide);
  const missing = missingTargets(design);
  const apply = async () => {
    setBusy(true);
    await applyDeck(ctx, design);
    setBusy(false);
  };
  return (
    <li class="deck-option" role="group" aria-label={title}>
      <span class="deck-row">
        <span class="uma-strong">{title}</span>
        <span>{m.options.core(got.size, targets.length)}</span>
        <span class="uma-muted">{m.options.score(m.n0(design.total))}</span>
        {listed.length > 0 && (
          <Badge tone="accent" icon="map">
            {m.guideCount(listed.filter((t) => got.has(t.skillId)).length, listed.length)}
          </Badge>
        )}
      </span>
      <span class="deck-option__cards">
        {design.slots.map(
          (row) =>
            row && (
              <ImageCard
                key={row.cardId}
                src={assetUrl('supports', row.cardId, 48, ASSET_BASE)}
                alt={supportLabel(data, row.cardId)}
                size={48}
                ratio={0.75}
                owned={row.owned || row.rental}
                onClick={() => onPick(row.cardId)}
                overlay={
                  row.rental && (
                    <span class="deck-slot__badges">
                      <Badge tone="accent">{m.slot.rental}</Badge>
                    </span>
                  )
                }
              />
            ),
        )}
      </span>
      <Difference ctx={ctx} design={design} used={used} />
      <span class="deck-row">
        <Button size="sm" icon="check" loading={busy} onClick={() => void apply()}>
          {m.options.use}
        </Button>
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? cm.fold : m.options.skills}
        </Button>
      </span>
      {open && (
        <div class="deck-stack">
          <section class="deck-section" aria-label={m.options.got(got.size)}>
            <h4 class="deck-h">{m.options.got(got.size)}</h4>
            <DeckSkills ctx={ctx} design={design} onPick={onPick} />
          </section>
          <section class="deck-section" aria-label={m.missing.count(missing.length)}>
            <h4 class="deck-h">{m.missing.count(missing.length)}</h4>
            <MissingSkills data={data} targets={missing} onPick={onPick} />
          </section>
        </div>
      )}
    </li>
  );
}

/** 고른 덱의 상태: 추천과 다른지, 쓸 수 없게 된 카드가 있는지 */
export function ChosenDeck({
  ctx,
  design,
  best,
  lost,
}: Pick<ShownDesign, 'ctx' | 'design' | 'best' | 'lost'>) {
  if (!lost) return null;
  const back = () => void choose(ctx.profile.goal.id, null);
  return (
    <div class="deck-section">
      {lost.length > 0 && (
        <Notice tone="warn">
          {m.options.lost(lost.map((id) => supportLabel(ctx.data, id)).join(', '))}
        </Notice>
      )}
      <span class="deck-row">
        <Badge tone="accent" icon="check">
          {m.options.chosen}
        </Badge>
        {!sameCards(design, best) && <Badge>{m.options.differs}</Badge>}
        <Button size="sm" variant={lost.length ? 'primary' : 'ghost'} onClick={back}>
          {m.options.back}
        </Button>
      </span>
    </div>
  );
}

export function DeckOptions({
  ctx,
  design: used,
  best,
  others,
  onPick,
}: Pick<ShownDesign, 'ctx' | 'design' | 'best' | 'others'> & { onPick: (cardId: string) => void }) {
  const rows = [best, ...others]
    .map((design, i) => ({ design, title: m.options.title(i + 1) }))
    .filter(({ design }) => design !== used && !sameCards(design, used));
  if (!rows.length) return null;
  return (
    <section class="deck-section" aria-labelledby="deck-options">
      <h3 id="deck-options" class="deck-h">
        {m.options.heading}
      </h3>
      <ul class="deck-options">
        {rows.map(({ design, title }) => (
          <Option
            key={cardIds(design).join()}
            ctx={ctx}
            design={design}
            used={used}
            title={title}
            onPick={onPick}
          />
        ))}
      </ul>
    </section>
  );
}
