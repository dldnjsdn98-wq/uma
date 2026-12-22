import { assetUrl } from '@uma/assets';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Checkbox, Dialog, EmptyState, HelpIcon, ImageCard, Select } from '@uma/ui';
import { useState } from 'preact/hooks';
import { names } from './data.ts';
import { m } from './messages.ts';
import type { DeckSlotView } from './deck-view.ts';
import { deckSlots, linkParent, setAcquired } from './state.ts';

const slotName = (x: DeckSlotView): string => {
  if (!x.id) return x.ref.kind === 'parent' ? m.deck.parents : m.deck.slot(0);
  return (x.ref.kind === 'support' ? names.support(x.id) : names.card(x.id)) ?? m.unknownCard;
};

const slotKey = (x: DeckSlotView) =>
  x.ref.kind === 'trainee' ? 't' : `${x.ref.kind[0]}${x.ref.index}`;

/**
 * 덱 줄(TRN-09): 육성마 1·서포트 6·부모 2 아이콘. 누르면 그 칸의 스킬(힌트 Lv·획득·목표 등급).
 * 빈 칸은 누를 수 없다.
 */
export function DeckSkillRow() {
  const slots = deckSlots.value;
  const [open, setOpen] = useState<string | null>(null);
  const current = slots.find((x) => slotKey(x) === open) ?? null;
  return (
    <div class="training-deckrow" role="group" aria-label={m.deckSkills.row}>
      {slots.map((x) => {
        const name = slotName(x);
        const support = x.ref.kind === 'support';
        return (
          <ImageCard
            key={slotKey(x)}
            alt={
              x.id
                ? name
                : x.ref.kind === 'trainee'
                  ? m.deck.trainee
                  : x.ref.kind === 'parent'
                    ? m.deck.parentSlot(x.ref.index)
                    : m.deck.supportSlot(x.ref.index)
            }
            src={x.id ? assetUrl(support ? 'supports' : 'cards', x.id, 32, ASSET_BASE) : undefined}
            size={32}
            {...(support ? { ratio: 0.75 } : {})}
            {...(x.id
              ? {
                  onClick: () => setOpen(slotKey(x)),
                  selected: open === slotKey(x),
                }
              : {})}
          />
        );
      })}
      <SkillSheet slot={current} onClose={() => setOpen(null)} />
    </div>
  );
}

function SkillSheet({ slot, onClose }: { slot: DeckSlotView | null; onClose: () => void }) {
  return (
    <Dialog
      open={slot !== null}
      onClose={onClose}
      title={slot ? slotName(slot) : ''}
      titleExtra={
        <HelpIcon label={m.deckSkills.acquiredHelp}>{m.deckSkills.acquiredHelp}</HelpIcon>
      }
      size="sm"
    >
      {slot && slot.ref.kind === 'parent' && <ParentLink slot={slot} />}
      {slot &&
        (slot.rows === null ? null : slot.rows.length === 0 ? (
          <EmptyState icon="info" title={m.deckSkills.empty} />
        ) : (
          <ul class="training-rows training-deckskills">
            {slot.rows.map((r) => (
              <li key={r.skillId} class="training-row">
                <Checkbox
                  checked={r.acquired}
                  onChange={(v) => setAcquired(r.skillId, v)}
                  label={<span class="uma-strong">{r.name}</span>}
                />
                <span class="training-spacer" />
                <Badge tone="neutral">
                  {r.source === 'factor' && r.stars
                    ? m.deckSkills.stars(r.stars)
                    : m.deckSkills.source[r.source]}
                </Badge>
                {r.hintLv > 0 && <Badge tone="accent">Lv{r.hintLv}</Badge>}
                {r.important && r.grade && (
                  <Badge tone="accent" icon="star">
                    {m.grades[r.grade]}
                  </Badge>
                )}
                {r.manual && <span class="uma-muted">{m.deckSkills.manual}</span>}
              </li>
            ))}
          </ul>
        ))}
    </Dialog>
  );
}

/** 부모 칸: 연결한 인자 개체가 있을 때만 흰 인자. 없으면 "인자 정보 없음" + 연결(자동 추정 없음) */
function ParentLink({ slot }: { slot: DeckSlotView }) {
  const index = slot.ref.kind === 'parent' ? slot.ref.index : 0;
  const list = factorIndividuals.list.value;
  const [pick, setPick] = useState('');
  const linked = slot.linked ? factorIndividuals.byId(slot.linked) : undefined;
  if (slot.linked)
    return (
      <div class="training-deckskills__link">
        <span class="uma-muted">{m.deckSkills.linked(linked?.name ?? slot.linked)}</span>
        <Button size="sm" variant="ghost" onClick={() => linkParent(index, null)}>
          {m.deckSkills.unlink}
        </Button>
      </div>
    );
  // 같은 카드로 등록한 개체를 앞에
  const options = [...list].sort(
    (a, b) => Number(b.cardId === slot.id) - Number(a.cardId === slot.id),
  );
  return (
    <>
      <EmptyState icon="info" title={m.deckSkills.noFactors} />
      <div class="training-deckskills__link">
        {options.length === 0 ? (
          <span class="uma-muted">{m.deckSkills.noIndividuals}</span>
        ) : (
          <>
            <Select
              label={m.deckSkills.linkPick}
              value={pick}
              onChange={setPick}
              options={[
                { value: '', label: '—' },
                ...options.map((o) => ({ value: o.id, label: o.name })),
              ]}
            />
            <Button
              size="sm"
              variant="primary"
              disabled={!pick}
              onClick={() => linkParent(index, pick)}
            >
              {m.deckSkills.link}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
