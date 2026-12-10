import { useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { PERF_GROUP_KEYS } from '@uma/domain/support-perf';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  ImageCard,
  Select,
  Stat,
  StatRow,
  Tooltip,
} from '@uma/ui';
import { save } from './actions.ts';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';
import { setSlot, toggleId } from './store.ts';

interface Props {
  ctx: DesignContext;
  design: Design;
  /** 열 카드. 덱 밖 카드(추가 후보·대여 후보)도 연다 */
  cardId: string | null;
  onClose: () => void;
}

/**
 * 카드 상세(DECK-08). 필수·북마크를 바꾸면 덱이 다시 계산되지만 이 패널은 카드 id로 열려 있어 닫히지 않는다
 * (현행 DECK-13 문제: 체크 하나에 전체가 다시 그려져 모달이 닫혔다).
 */
export function SlotDrawer({ ctx, design, cardId, onClose }: Props) {
  const { data, state } = ctx;
  const support = cardId ? data.catalog.support(cardId) : undefined;
  const candidate = cardId ? design.candidates.find((c) => c.id === cardId) : undefined;
  const slotIndex = cardId ? design.slots.findIndex((s) => s?.cardId === cardId) : -1;
  const row = slotIndex >= 0 ? design.slots[slotIndex]! : null;
  const lockedAt = cardId ? state.locked.indexOf(cardId) : -1;
  const [target, setTarget] = useState<string>('5');

  if (!cardId || !support) return <Drawer open={false} onClose={onClose} title="" />;

  const skillName = (id: string) => data.index.byId(id)?.name ?? id;
  const values = new Map(design.skills.map((s) => [s.id, s]));
  const owned = candidate?.owned ?? false;
  const skills = (candidate?.skills ?? []).filter((s) => values.has(s.id));
  const gains = new Set(row?.gains.map((g) => g.skillId));
  const lockSlot = (i: number) => void save((s) => ({ locked: setSlot(s.locked, i, cardId) }));
  const slotOptions = Array.from({ length: 6 }, (_, i) => ({
    value: String(i),
    label: m.slot.label(i),
    disabled: !owned && i < 5,
  })).filter((o) => !o.disabled);

  const footer =
    lockedAt >= 0 ? (
      <Button onClick={() => void save((s) => ({ locked: setSlot(s.locked, lockedAt, null) }))}>
        {m.drawer.unlock}
      </Button>
    ) : row ? (
      <Button variant="primary" icon="check" onClick={() => lockSlot(slotIndex)}>
        {m.drawer.lock}
      </Button>
    ) : (
      <span class="deck-row">
        <Select
          label={m.drawer.lock}
          value={owned ? target : '5'}
          onChange={setTarget}
          options={slotOptions}
        />
        <Button
          variant="primary"
          icon="check"
          onClick={() => lockSlot(Number(owned ? target : '5'))}
        >
          {m.drawer.lock}
        </Button>
      </span>
    );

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
      footer={footer}
    >
      <div class="deck-stack">
        <div class="deck-row">
          <ImageCard
            src={assetUrl('supports', cardId, 112, ASSET_BASE)}
            alt={support.display.label}
            size={112}
            owned={owned || !!row?.rental}
            limitBreak={row?.step ?? candidate?.step ?? null}
          />
          <dl class="deck-dl">
            <dt>{m.drawer.level(0).replace('0돌', '돌파')}</dt>
            <dd>{m.drawer.level(row?.step ?? candidate?.step ?? 4)}</dd>
            <dt>{m.types[support.type]}</dt>
            <dd>{['R', 'SR', 'SSR'][support.rarity - 1]}</dd>
            {row && (
              <>
                <dt>{m.drawer.total}</dt>
                <dd>{m.reason[row.reason]}</dd>
              </>
            )}
          </dl>
        </div>

        {row && (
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
        )}

        <section class="deck-section" aria-labelledby="deck-drawer-skills">
          <h3 id="deck-drawer-skills" class="deck-h">
            {m.drawer.gains}
          </h3>
          <ul class="deck-lines">
            {skills.map((s) => {
              const global = ctx.skillRequired.has(s.id);
              const globalBm = ctx.skillBookmarks.has(s.id);
              const name = skillName(s.id);
              return (
                <li key={s.id} class="deck-line">
                  <span class={gains.has(s.id) ? 'uma-strong' : 'uma-muted'}>{name}</span>
                  <Badge>{m.drawer.route[s.route]}</Badge>
                  {row && !gains.has(s.id) && <span class="uma-muted">{m.drawer.overlap}</span>}
                  <span class="deck-line__end">
                    <Checkbox
                      checked={design.mustSkills.has(s.id)}
                      disabled={global}
                      onChange={(on) =>
                        void save((st) => ({ required: toggleId(st.required, s.id, on) }))
                      }
                      label={m.drawer.mustMark}
                    />
                    <Checkbox
                      checked={design.bookmarkSkills.has(s.id)}
                      disabled={globalBm}
                      onChange={(on) =>
                        void save((st) => ({ bookmarked: toggleId(st.bookmarked, s.id, on) }))
                      }
                      label={m.drawer.bookmarkMark}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
          {skills.length === 0 && <p class="uma-muted">{m.slot.none}</p>}
        </section>
        {candidate && !owned && (
          <Tooltip content={m.perf.notOwned}>
            <span tabIndex={0} class="uma-muted">
              {m.perf.notOwned}
            </span>
          </Tooltip>
        )}
      </div>
    </Drawer>
  );
}
