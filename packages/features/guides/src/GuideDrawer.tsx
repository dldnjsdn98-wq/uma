import { useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { itemTargets, STAT_KEYS } from '@uma/domain/guides';
import { ASSET_BASE } from '@uma/runtime';
import type { GuideDeckPreset, GuideSkillRef } from '@uma/schema/data';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Drawer,
  HelpIcon,
  ImageCard,
  Stat,
  StatRow,
} from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { canDesignDeck, canSetGoal, designDeckFrom, setGoalFrom } from './actions.ts';
import { ExternalLink } from './ExternalLink.tsx';
import { deckRequest, type GuideItem } from './model.ts';
import { m } from './messages.ts';

export interface GuideDrawerProps {
  item: GuideItem | null;
  catalog: CatalogView;
  /** 대회 이름(목표 이름에 쓴다) */
  eventName: string;
  /** 항목 제목: 주자 이름 또는 '선행 공통' */
  title: (item: GuideItem) => string;
  onClose: () => void;
}

/** 공략 목표 값(v3): 있을 때만 숫자 한 줄 + 우선순위 */
function Targets({ item }: { item: GuideItem }) {
  const t = itemTargets(item);
  const stats = STAT_KEYS.filter((k) => t.stats[k] != null);
  const priority = item.runner?.priority.length ? item.runner.priority : item.group.priority;
  if (!stats.length && t.staminaCut == null && t.accelMin == null && !priority.length) return null;
  return (
    <>
      {(stats.length > 0 || t.staminaCut != null || t.accelMin != null) && (
        <section aria-label={m.targets.title}>
          <StatRow>
            {stats.map((k) => (
              <Stat key={k} label={m.targets.stats[k]} value={t.stats[k]} />
            ))}
            {t.staminaCut != null && (
              <Stat
                label={m.targets.staminaCut}
                value={t.staminaCut}
                hint={m.targets.staminaCutHint}
                accent
              />
            )}
            {t.accelMin != null && (
              <Stat label={m.targets.accelMin} value={t.accelMin} unit={m.targets.countUnit} />
            )}
          </StatRow>
        </section>
      )}
      {priority.length > 0 && (
        <section>
          <h3>{m.targets.priority}</h3>
          <ol class="guides-list" data-testid="guide-priority">
            {priority.map((s, i) => (
              <li key={`${i}-${s.name}`}>
                {s.name}
                {s.category ? (
                  <span class="uma-muted"> ({m.targets.categoryShort})</span>
                ) : (
                  s.id == null && <span class="uma-muted"> ({m.targets.unresolvedShort})</span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function Skills({ label, list }: { label: string; list: readonly GuideSkillRef[] }) {
  if (!list.length) return null;
  return (
    <section>
      <h3>{label}</h3>
      <ChipGroup label={label}>
        {list.map((s) =>
          s.category ? (
            <Chip key={s.name} title={m.detail.category} icon="filter">
              {s.name}
            </Chip>
          ) : s.id == null ? (
            <Chip key={s.name} title={m.detail.unresolved} icon="help">
              {s.name}
            </Chip>
          ) : (
            <Chip key={s.id}>{s.name}</Chip>
          ),
        )}
      </ChipGroup>
    </section>
  );
}

function Preset({
  preset,
  catalog,
  selected,
  onSelect,
}: {
  preset: GuideDeckPreset;
  catalog: CatalogView;
  selected: boolean;
  onSelect: () => void;
}) {
  const owned = preset.cards.filter((id) => ownership.hasSupport(id)).length;
  return (
    <div class="guides-preset" data-testid="guide-preset">
      <div class="guides-row">
        <Chip selected={selected} onClick={onSelect}>
          {preset.label}
        </Chip>
        <Badge>{m.detail.purpose[preset.purpose]}</Badge>
        <span class="uma-muted uma-num">{m.detail.owned(owned, preset.cards.length)}</span>
      </div>
      <div class="guides-deck">
        {preset.cards.map((id) => {
          const s = catalog.support(id);
          const name = s?.display.name ?? id;
          return (
            <ImageCard
              key={id}
              src={assetUrl('supports', id, 72, ASSET_BASE)}
              alt={s?.display.label ?? id}
              title={name}
              subtitle={id === preset.rental ? m.detail.rental : undefined}
              size={72}
              ratio={0.75}
              owned={ownership.hasSupport(id)}
              limitBreak={ownership.supportLB(id) ?? undefined}
            />
          );
        })}
      </div>
      {preset.targets.length > 0 && (
        <p class="guides-text">
          <span class="uma-muted">{m.detail.targets}</span>{' '}
          {preset.targets.map((t) => t.name).join(', ')}
        </p>
      )}
      {preset.note && <p class="guides-text uma-muted">{preset.note}</p>}
      {preset.source && <ExternalLink href={preset.source}>{m.detail.source}</ExternalLink>}
    </div>
  );
}

/** 상세 아래 버튼: 목표로 설정 · 덱 설계(주자를 모르면 막고 이유를 도움말로) */
function GuideActions({
  deckReady,
  busy,
  onGoal,
  onDeck,
}: {
  deckReady: boolean;
  busy: boolean;
  onGoal: () => void;
  onDeck: () => void;
}) {
  return (
    <div class="guides-row">
      {canSetGoal() && (
        <Button
          variant="primary"
          icon="target"
          title={m.actions.goalHelp}
          loading={busy}
          onClick={onGoal}
        >
          {m.actions.goal}
        </Button>
      )}
      {canDesignDeck() && (
        <Button icon="deck" disabled={busy || !deckReady} onClick={onDeck}>
          {m.actions.deck}
        </Button>
      )}
      {canDesignDeck() && !deckReady && (
        <HelpIcon label={m.actions.deck}>{m.actions.deckNoRunner}</HelpIcon>
      )}
    </div>
  );
}

/** 상세 본문: 그룹 메모·주자 조건·목표 값·스킬 목록·편성·원문 */
function GuideBody({
  item,
  catalog,
  preset,
  onSelectPreset,
}: {
  item: GuideItem;
  catalog: CatalogView;
  /** 고른 편성 */
  preset: GuideDeckPreset | null;
  onSelectPreset: (id: string) => void;
}) {
  return (
    <div class="guides-detail" data-testid="guide-detail">
      <div class="guides-row">
        {item.runner && <span class="uma-strong">{item.guide.title}</span>}
        {item.guide.checkedAt && (
          <span class="uma-muted uma-num">{m.checkedAt(item.guide.checkedAt)}</span>
        )}
      </div>
      {item.group.note && <p class="guides-text">{item.group.note}</p>}
      {item.runner?.condition && (
        <section>
          <h3>{m.detail.condition}</h3>
          <p class="guides-text">{item.runner.condition}</p>
          {item.runner.conditionSource && (
            <ExternalLink href={item.runner.conditionSource}>{m.detail.source}</ExternalLink>
          )}
        </section>
      )}
      <Targets item={item} />
      <Skills label={m.detail.required} list={item.group.required} />
      <Skills label={m.detail.recommended} list={item.group.recommended} />
      <Skills label={m.detail.conditional} list={item.group.conditional} />
      <Skills label={m.detail.parentSkills} list={item.group.parentSkills} />
      {item.presets.length > 0 && (
        <section>
          <h3>{m.detail.presets}</h3>
          {item.presets.map((p) => (
            <Preset
              key={p.id}
              preset={p}
              catalog={catalog}
              selected={p.id === preset?.id}
              onSelect={() => onSelectPreset(p.id)}
            />
          ))}
        </section>
      )}
      {item.guide.notes.length > 0 && (
        <section>
          <h3>{m.detail.notes}</h3>
          <ul class="guides-list">
            {item.guide.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      )}
      {item.group.source && <ExternalLink href={item.group.source}>{m.detail.source}</ExternalLink>}
    </div>
  );
}

/** 공략 상세(GDE-02): 그룹 메모·주자 조건·스킬 목록·편성·원문 + 목표 설정·덱 설계 */
export function GuideDrawer({ item, catalog, eventName, title, onClose }: GuideDrawerProps) {
  // 고른 편성은 항목마다 따로(다른 공략을 열면 첫 편성으로)
  const [picked, setPicked] = useState<{ item: string; preset: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const presetId = picked && picked.item === item?.id ? picked.preset : null;
  const preset = item?.presets.find((p) => p.id === presetId) ?? item?.presets[0] ?? null;
  const fallbackRunner = activeGoalProfile.value?.goal.runnerCardId ?? null;
  const name = item ? m.goalName(eventName, title(item)) : '';
  const deckReady = item ? deckRequest(item, preset, fallbackRunner) !== null : false;
  const run = (f: () => Promise<unknown>) => {
    setBusy(true);
    void f().finally(() => setBusy(false));
  };

  return (
    <Drawer
      docked
      open={!!item}
      onClose={onClose}
      title={
        !item ? '' : item.runner ? `${title(item)} · ${m.paces[item.group.pace]}` : item.guide.title
      }
      footer={
        item && (
          <GuideActions
            deckReady={deckReady}
            busy={busy}
            onGoal={() => run(() => setGoalFrom(item, name))}
            onDeck={() => run(() => designDeckFrom(item, preset, name, fallbackRunner))}
          />
        )
      }
    >
      {item && (
        <GuideBody
          item={item}
          catalog={catalog}
          preset={preset}
          onSelectPreset={(id) => setPicked({ item: item.id, preset: id })}
        />
      )}
    </Drawer>
  );
}
