import { assetUrl } from '@uma/assets';
import { INHERIT_ONLY_LABEL } from '@uma/domain/factors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import type { FactorIndividual } from '@uma/schema/factors';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Checkbox, Dialog, EmptyState, HelpIcon, ImageCard, Picker } from '@uma/ui';
import { useState } from 'preact/hooks';
import { names } from './data.ts';
import { m } from './messages.ts';
import type { DeckSlotView } from './deck-view.ts';
import { recordDate, slotLabel, solidDate } from './model.ts';
import { deckSlots } from './overlay-state.ts';
import { linkParent, setAcquired } from './state.ts';

const slotName = (x: DeckSlotView): string => {
  if (!x.id) return (x.linked && factorIndividuals.byId(x.linked)?.name) || slotLabel(x.ref);
  return (x.ref.kind === 'support' ? names.support(x.id) : names.card(x.id)) ?? m.unknownCard;
};

const slotKey = (x: DeckSlotView) =>
  x.ref.kind === 'trainee' ? 't' : `${x.ref.kind[0]}${x.ref.index}`;

/**
 * 덱 줄(TRN-09): 육성마 1·서포트 6·부모 2 아이콘. 누르면 그 칸의 스킬(힌트 Lv·획득·목표 등급).
 * 빈 칸은 누를 수 없지만, 부모 칸은 못 읽었어도 인자 개체를 연결할 수 있다.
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
        // 부모를 못 읽었으면 연결한 개체의 카드를 보인다
        const image = x.id ?? (x.linked && factorIndividuals.byId(x.linked)?.cardId);
        return (
          <ImageCard
            key={slotKey(x)}
            alt={name}
            src={
              image ? assetUrl(support ? 'supports' : 'cards', image, 32, ASSET_BASE) : undefined
            }
            size={32}
            {...(support ? { ratio: 0.75 } : {})}
            {...(x.id || x.ref.kind === 'parent'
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
      {slot && slot.ref.kind === 'parent' && <ParentLink key={slotKey(slot)} slot={slot} />}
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

/** 이름이 같은 개체를 가리는 데 쓰는 한 줄: 청인자와 고친 날 */
const describe = (x: FactorIndividual): string => {
  const blue = x.factors.find((f) => (f.category ?? f.colorCategory) === 'stat');
  return [
    blue && `${blue.name} ${'★'.repeat(blue.stars ?? 0)}`.trim(),
    solidDate(recordDate(x.updatedAt)),
  ]
    .filter(Boolean)
    .join(' · ');
};

/** 부모 칸: 연결한 인자 개체가 있을 때만 흰 인자. 없으면 "인자 정보 없음"과 한 번에 연결(저절로 잇지 않는다, TRN-09) */
function ParentLink({ slot }: { slot: DeckSlotView }) {
  const index = slot.ref.kind === 'parent' ? slot.ref.index : 0;
  const list = factorIndividuals.list.value;
  if (slot.linked)
    return (
      <div class="training-deckskills__link">
        <span class="uma-muted">
          {m.deckSkills.linked(factorIndividuals.byId(slot.linked)?.name ?? slot.linked)}
        </span>
        <Button size="sm" variant="ghost" onClick={() => linkParent(index, null)}>
          {m.deckSkills.unlink}
        </Button>
      </div>
    );
  // 다른 부모 칸에 연결한 개체는 고를 수 없다. 최근에 고친 것부터
  const other = deckSlots.value.find((x) => x.ref.kind === 'parent' && x.ref.index !== index);
  const all = list
    .filter((x) => x.id !== other?.linked)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // 같은 카드의 개체 안에서만 계승 전용 표시를 앞에 둔다(B12). 나머지는 최근 순서 그대로
  const same = slot.id
    ? all
        .filter((x) => x.cardId === slot.id)
        .sort((a, b) => Number(!!b.inheritOnly) - Number(!!a.inheritOnly))
    : [];
  const rest = all.filter((x) => !same.includes(x));
  return (
    <div class="training-stack">
      <EmptyState
        icon="info"
        title={all.length ? m.deckSkills.noFactors : m.deckSkills.noIndividuals}
      />
      {same.length === 1 && (
        <Button variant="primary" onClick={() => linkParent(index, same[0]!.id)}>
          {m.deckSkills.linkOne(same[0]!.name)}
        </Button>
      )}
      {same.length > 1 && (
        <ul class="training-rows" aria-label={m.deckSkills.linkSame}>
          {same.map((x) => (
            <li key={x.id} class="training-row">
              <Button size="sm" onClick={() => linkParent(index, x.id)}>
                {m.deckSkills.linkOne(x.name)}
              </Button>
              {x.inheritOnly && <Badge tone="neutral">{INHERIT_ONLY_LABEL}</Badge>}
              <span class="uma-muted">{describe(x)}</span>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <Picker
          label={same.length ? m.deckSkills.linkOther : m.deckSkills.linkPick}
          placeholder={same.length ? m.deckSkills.linkOther : m.deckSkills.linkPick}
          mode={same.length ? 'popover' : 'inline'}
          options={rest.map((x) => ({ value: x.id, label: x.name, description: describe(x) }))}
          value={null}
          onChange={(id) => linkParent(index, id)}
        />
      )}
    </div>
  );
}
