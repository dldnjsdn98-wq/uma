import { useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { SupportView } from '@uma/data';
import type { DeckCandidate, DeckRow } from '@uma/domain/deck';
import { PERF_GROUP_KEYS } from '@uma/domain/support-perf';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Collapsible,
  Drawer,
  ImageCard,
  Select,
  Stat,
  StatRow,
} from '@uma/ui';
import { save, setRequired } from './actions.ts';
import { ChosenEvents } from './cases/ChosenEvents.tsx';
import { rarityLabel, skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { isUnsetInDeck, swapCards, type Design, type DesignContext } from './model.ts';
import { SkillBonusLine } from './SkillBonus.tsx';
import { RENTAL_SLOT, setSlot, toggleId } from './store.ts';

/** 칸 고정·해제: 고정한 카드는 해제, 덱에 든 카드는 그 칸에, 덱 밖 카드는 칸을 골라 고정한다 */
function LockControls({
  cardId,
  lockedAt,
  slotIndex,
  owned,
  target,
  onTarget,
}: {
  cardId: string;
  /** 고정한 칸(없으면 -1) */
  lockedAt: number;
  /** 추천 덱에서 놓인 칸(없으면 -1) */
  slotIndex: number;
  owned: boolean;
  target: string;
  onTarget: (slot: string) => void;
}) {
  const lock = (i: number) => void save((s) => ({ locked: setSlot(s.locked, i, cardId) }));
  if (lockedAt >= 0)
    return (
      <Button onClick={() => void save((s) => ({ locked: setSlot(s.locked, lockedAt, null) }))}>
        {m.drawer.unlock}
      </Button>
    );
  if (slotIndex >= 0)
    return (
      <Button variant="primary" icon="check" onClick={() => lock(slotIndex)}>
        {m.drawer.lock}
      </Button>
    );
  // 미보유 카드는 대여 칸에만 둘 수 있다
  const slots = owned ? [0, 1, 2, 3, 4, RENTAL_SLOT] : [RENTAL_SLOT];
  const value = owned ? target : String(RENTAL_SLOT);
  return (
    <span class="deck-row">
      <Select
        label={m.drawer.lock}
        value={value}
        onChange={onTarget}
        options={slots.map((i) => ({ value: String(i), label: m.slot.label(i) }))}
      />
      <Button variant="primary" icon="check" onClick={() => lock(Number(value))}>
        {m.drawer.lock}
      </Button>
    </span>
  );
}

/** 카드 그림, 돌파, 유형·등급, 고른 이유 */
function CardSummary({
  support,
  candidate,
  row,
  unset,
}: {
  support: SupportView;
  candidate: DeckCandidate | undefined;
  row: DeckRow | null;
  /** 돌파를 입력하지 않아 0돌로 계산한 카드 */
  unset: boolean;
}) {
  const step = row?.step ?? candidate?.step;
  return (
    <div class="deck-row">
      <ImageCard
        src={assetUrl('supports', support.id, 112, ASSET_BASE)}
        alt={support.display.label}
        size={112}
        ratio={0.75}
        owned={!!candidate?.owned || !!row?.rental}
        limitBreak={unset ? null : (step ?? null)}
      />
      <dl class="deck-dl">
        <dt>{m.drawer.lb}</dt>
        <dd>{unset ? m.drawer.unsetLevel(step ?? 0) : m.drawer.level(step ?? 4)}</dd>
        <dt>{m.types[support.type]}</dt>
        <dd>{rarityLabel(support.rarity)}</dd>
        {row && (
          <>
            <dt>{m.drawer.why}</dt>
            <dd>{m.reason[row.reason]}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** 덱에 든 카드의 점수 내역 */
function ScoreParts({ row }: { row: DeckRow }) {
  return (
    <section class="deck-section" aria-label={m.drawer.parts}>
      <StatRow>
        <Stat label={m.advanced.skill} value={m.n0(row.parts.skill ?? 0)} />
        {PERF_GROUP_KEYS.map((k) => (
          <Stat
            key={k}
            label={m.groups[k]}
            value={row.parts[k] == null ? '–' : m.n0(row.parts[k])}
          />
        ))}
        <Stat label={m.drawer.total} value={m.n0(row.total)} accent />
      </StatRow>
      {row.sameType > 0 && (
        <p class="uma-muted">{m.drawer.sameType(row.sameType, row.multiplier)}</p>
      )}
    </section>
  );
}

/** 이 카드가 주는 목표 스킬. 필수·북마크는 덱 덮어쓰기로 저장한다(도감에서 정한 것은 못 바꾼다) */
function TargetSkills({
  ctx,
  design,
  candidate,
  row,
}: {
  ctx: DesignContext;
  design: Design;
  candidate: DeckCandidate | undefined;
  row: DeckRow | null;
}) {
  const targets = new Set(design.skills.map((s) => s.id));
  const skills = (candidate?.skills ?? []).filter((s) => targets.has(s.id));
  const gains = new Set(row?.gains.map((g) => g.skillId));
  const overlap = new Set(row?.overlap);
  return (
    <section class="deck-section" aria-labelledby="deck-drawer-skills">
      <h3 id="deck-drawer-skills" class="deck-h">
        {m.drawer.gains}
      </h3>
      <ul class="deck-lines">
        {skills.map((s) => (
          <li key={s.id} class="deck-line">
            <span class={gains.has(s.id) ? 'uma-strong' : 'uma-muted'}>
              {skillName(ctx.data, s.id)}
            </span>
            <Badge>{m.drawer.route[s.route]}</Badge>
            {row && !gains.has(s.id) && (
              <span class="uma-muted">
                {overlap.has(s.id) ? m.drawer.overlap : m.status.choice}
              </span>
            )}
            <span class="deck-line__end">
              <Checkbox
                checked={design.mustSkills.has(s.id)}
                disabled={ctx.skillRequired.has(s.id)}
                onChange={(on) => void setRequired(s.id, on)}
                label={m.drawer.mustMark}
              />
              <Checkbox
                checked={design.bookmarkSkills.has(s.id)}
                disabled={ctx.skillBookmarks.has(s.id)}
                onChange={(on) =>
                  void save((st) => ({ bookmarked: toggleId(st.bookmarked, s.id, on) }))
                }
                label={m.drawer.bookmarkMark}
              />
            </span>
          </li>
        ))}
      </ul>
      {skills.length === 0 && <p class="uma-muted">{m.slot.none}</p>}
    </section>
  );
}

/** 이 칸에 넣어도 덱이 챙기는 핵심 스킬이 같은 카드 */
function SwapCards({
  data,
  ids,
  onPick,
}: {
  data: DesignContext['data'];
  ids: readonly string[];
  onPick: (cardId: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <Collapsible title={m.swap.title(ids.length)}>
      <ul class="deck-lines deck-names">
        {ids.map((id) => (
          <li key={id}>
            <Button size="sm" variant="ghost" onClick={() => onPick(id)}>
              {supportLabel(data, id)}
            </Button>
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}

/**
 * 카드 상세(DECK-08). 필수·북마크를 바꾸면 덱이 다시 계산되지만 이 패널은 카드 id로 열려 있어 닫히지 않는다
 * (현행 DECK-13 문제: 체크 하나에 전체가 다시 그려져 모달이 닫혔다).
 */
export function SlotDrawer({
  ctx,
  design,
  cardId,
  onPick,
  onClose,
}: {
  ctx: DesignContext;
  design: Design;
  /** 열 카드. 덱 밖 카드(추가 후보·대여 후보)도 연다 */
  cardId: string | null;
  /** 다른 카드의 상세 열기 */
  onPick?: (cardId: string) => void;
  onClose: () => void;
}) {
  // 고른 칸은 다른 카드를 열거나 닫아도 남는다
  const [target, setTarget] = useState(String(RENTAL_SLOT));
  const support = cardId ? ctx.data.catalog.support(cardId) : undefined;
  if (!cardId || !support) return <Drawer open={false} onClose={onClose} title="" />;

  const candidate = design.candidates.find((c) => c.id === cardId);
  const slotIndex = design.slots.findIndex((s) => s?.cardId === cardId);
  const row = design.slots[slotIndex] ?? null;
  const lockedAt = ctx.state.locked.indexOf(cardId);
  const owned = candidate?.owned ?? false;
  const unset = isUnsetInDeck(ctx, row ?? { cardId, rental: false });

  return (
    <Drawer
      open
      docked
      onClose={onClose}
      title={support.display.label}
      titleExtra={
        <span class="deck-row">
          {row?.rental && <Badge tone="accent">{m.slot.rental}</Badge>}
          {lockedAt >= 0 && <Badge icon="check">{m.slot.locked}</Badge>}
          {!owned && <Badge>{m.slot.unowned}</Badge>}
        </span>
      }
      footer={
        <LockControls
          cardId={cardId}
          lockedAt={lockedAt}
          slotIndex={slotIndex}
          owned={owned}
          target={target}
          onTarget={setTarget}
        />
      }
    >
      <div class="deck-stack">
        <CardSummary support={support} candidate={candidate} row={row} unset={unset} />
        <SkillBonusLine data={ctx.data} cardId={cardId} />
        <ChosenEvents ctx={ctx} design={design} cardId={cardId} />
        <TargetSkills ctx={ctx} design={design} candidate={candidate} row={row} />
        {row && <ScoreParts row={row} />}
        {row && lockedAt < 0 && onPick && (
          <SwapCards data={ctx.data} ids={swapCards(design, slotIndex)} onPick={onPick} />
        )}
        {candidate && !owned && <p class="uma-muted">{m.perf.notOwned}</p>}
      </div>
    </Drawer>
  );
}
