/** 덱 고르기: 추천 몇 개를 바꿔 보고, 첫 추천과 견준 뒤 하나를 쓴다 */
import { useState } from 'preact/hooks';
import { Badge, Button, Notice, Segmented, toast } from '@uma/ui';
import { deckState, save, withChosen } from './actions.ts';
import { cm } from './cases/messages.ts';
import { loadSupportEvents } from './data.ts';
import { skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { deckChoices, pickCards, type Design, type DesignContext } from './model.ts';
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

export interface DeckRowOption {
  /** 카드 6장으로 만든 이름. 같은 덱이면 다시 계산해도 같다 */
  key: string;
  title: string;
  design: Design;
}

/** 고를 수 있는 덱. 지금 쓰는 덱이 추천에 없으면(고른 뒤 추천이 바뀜) 맨 앞에 둔다 */
export function deckRows({
  design: used,
  best,
  others,
}: Pick<ShownDesign, 'design' | 'best' | 'others'>): DeckRowOption[] {
  const rows = [best, ...others].map((d, i) => {
    // 고른 덱에는 정해 둔 이벤트 선택지가 있어 그쪽을 쓴다
    const design = sameCards(d, used) ? used : d;
    return { key: cardIds(design).join(), title: m.options.title(i + 1), design };
  });
  return rows.some((r) => r.design === used)
    ? rows
    : [{ key: cardIds(used).join(), title: m.options.mine, design: used }, ...rows];
}

/** 덱마다 챙기는 스킬 수를 함께 보인다. 하나뿐이면 고를 것이 없다 */
export function DeckSwitch({
  rows,
  value,
  onChange,
}: {
  rows: readonly DeckRowOption[];
  value: string;
  onChange: (key: string) => void;
}) {
  if (rows.length < 2) return null;
  return (
    <Segmented
      block
      label={m.options.heading}
      value={value}
      onChange={onChange}
      items={rows.map(({ key, title, design }) => ({
        value: key,
        label: title,
        detail: m.count(design.coverage.covered),
      }))}
    />
  );
}

/** 고른 덱을 저장한다. null이면 추천으로 되돌린다 */
async function choose(goalId: string, deck: Parameters<typeof withChosen>[2]) {
  const before = deckState.value.value.chosen;
  if (!(await save((s) => ({ chosen: withChosen(s.chosen, goalId, deck) })))) return;
  toast.success(deck ? m.options.used : m.options.restored, {
    duration: 8000,
    action: { label: cm.undo, onClick: () => void save({ chosen: before }) },
  });
}

/** [이 덱으로 정하기]: 고를 이벤트 선택지까지 함께 저장한다 */
async function applyDeck(ctx: DesignContext, design: Design) {
  // 못 읽으면 카드만 남긴다. 선택지는 비어 있는 것으로 보인다
  const events = await loadSupportEvents(pickCards(ctx, design)).catch(() => null);
  await choose(ctx.profile.goal.id, {
    slots: cardIds(design),
    eventChoices: events ? deckChoices(ctx, design, events.byCard) : [...ctx.state.eventChoices],
  });
}

/** 첫 추천과 견줘 더 얻는 스킬과 따로 챙길 스킬 */
export function difference({ data }: Pick<DesignContext, 'data'>, design: Design, best: Design) {
  const [mine, first] = [covered(design), covered(best)];
  const names = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
    [...a].filter((id) => !b.has(id)).map((id) => skillName(data, id));
  return { more: names(mine, first), less: names(first, mine) };
}

/** 한 줄에 다 적지 못한 스킬까지 모두 */
export function DifferenceLines({ more, less }: ReturnType<typeof difference>) {
  return (
    <div class="deck-section">
      {more.length > 0 && (
        <span class="deck-row">
          <Badge tone="ok" icon="plus">
            {m.options.more}
          </Badge>
          <span>{more.join(', ')}</span>
        </span>
      )}
      {less.length > 0 && (
        <span class="deck-row">
          <Badge icon="minus">{m.options.less}</Badge>
          <span class="uma-muted">{less.join(', ')}</span>
        </span>
      )}
    </div>
  );
}

/** 화면의 주요 버튼 하나: 보고 있는 덱을 쓴다. 이미 고른 덱이면 추천으로 되돌린다 */
export function DeckAction({
  ctx,
  design,
  chosen,
  lost,
}: {
  ctx: DesignContext;
  design: Design;
  /** 보고 있는 덱이 직접 고른 덱인지 */
  chosen: boolean;
  /** 고른 덱에 쓸 수 없는 카드가 있는지: 되돌리는 것이 할 일이 된다 */
  lost: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await (chosen ? choose(ctx.profile.goal.id, null) : applyDeck(ctx, design));
    setBusy(false);
  };
  return (
    <Button
      variant={chosen && !lost ? 'secondary' : 'primary'}
      size="lg"
      block
      loading={busy}
      onClick={() => void run()}
    >
      {chosen ? m.options.back : m.options.use}
    </Button>
  );
}

/** 고른 덱에서 쓸 수 없게 된 카드 */
export function LostCards({ ctx, lost }: { ctx: DesignContext; lost: readonly string[] }) {
  if (!lost.length) return null;
  return (
    <Notice tone="warn">
      {m.options.lost(lost.map((id) => supportLabel(ctx.data, id)).join(', '))}
    </Notice>
  );
}
