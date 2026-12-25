import { useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { guideEvidence, itemTargets, STAT_KEYS } from '@uma/domain/guides';
import { ASSET_BASE, useLoad } from '@uma/runtime';
import type { GuideDeckPreset } from '@uma/schema/data';
import { Badge, Button, Chip, Drawer, HelpIcon, ImageCard, Stat, StatRow } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { canDesignDeck, canSetGoal, designDeckFrom, setGoalFrom } from './actions.ts';
import { loadGuideProfile, type GuidesData } from './data.ts';
import { ExternalLink } from './ExternalLink.tsx';
import { deckRequest, type GuideItem } from './model.ts';
import { m } from './messages.ts';
import { skillBasis, SkillList, type SkillBasis } from './SkillList.tsx';

export interface GuideDrawerProps {
  item: GuideItem | null;
  data: Pick<GuidesData, 'catalog' | 'competitions'>;
  /** 대회 이름(목표 이름에 쓴다) */
  eventName: string;
  /** 항목 제목: 주자 이름 또는 '선행 공통' */
  title: (item: GuideItem) => string;
  onClose: () => void;
}

/** 공략 목표 값(v3): 있을 때만 숫자 한 줄 + 우선순위 */
function Targets({ item, basis }: { item: GuideItem; basis: SkillBasis }) {
  const t = itemTargets(item);
  const stats = STAT_KEYS.filter((k) => t.stats[k] != null);
  const priority = item.runner?.priority.length ? item.runner.priority : item.group.priority;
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
      <SkillList
        label={m.targets.priority}
        list={priority}
        basis={basis}
        ordered
        testId="guide-priority"
      />
    </>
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
        <>
          <Button variant="primary" icon="target" loading={busy} onClick={onGoal}>
            {m.actions.goal}
          </Button>
          <HelpIcon label={m.actions.goalHelpLabel}>{m.actions.goalHelp}</HelpIcon>
        </>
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

/** 근거 한 줄: 참고한 글의 수, 기준 서버, 확인한 날짜 */
function Evidence({ item }: { item: GuideItem }) {
  const { articles, server, checkedAt } = guideEvidence(item.guide);
  const parts = [
    articles > 0 && m.evidence.articles(articles),
    server && m.evidence.server[server],
    checkedAt && m.checkedAt(checkedAt),
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span class="uma-muted uma-num" data-testid="guide-evidence">
      {parts.join(', ')}
    </span>
  );
}

/** 상세 본문: 그룹 메모·주자 조건·목표 값·스킬 목록·편성·원문 */
function GuideBody({
  item,
  data,
  preset,
  onSelectPreset,
}: {
  item: GuideItem;
  data: GuideDrawerProps['data'];
  /** 고른 편성 */
  preset: GuideDeckPreset | null;
  onSelectPreset: (id: string) => void;
}) {
  // 계산을 기다리지 않고 공략부터 보인다. 못 읽으면 이유는 공략 순위만 말한다
  const profile = useLoad(() => loadGuideProfile(item, data)).data ?? null;
  const basis = useMemo(() => skillBasis(item, profile), [item, profile]);
  return (
    <div class="guides-detail" data-testid="guide-detail">
      <div class="guides-row">
        {item.runner && <span class="uma-strong">{item.guide.title}</span>}
        <Evidence item={item} />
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
      <Targets item={item} basis={basis} />
      <SkillList label={m.detail.required} list={item.group.required} basis={basis} />
      <SkillList label={m.detail.recommended} list={item.group.recommended} basis={basis} />
      <SkillList label={m.detail.conditional} list={item.group.conditional} basis={basis} />
      <SkillList label={m.detail.parentSkills} list={item.group.parentSkills} basis={basis} />
      {item.presets.length > 0 && (
        <section>
          <h3>{m.detail.presets}</h3>
          {item.presets.map((p) => (
            <Preset
              key={p.id}
              preset={p}
              catalog={data.catalog}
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
export function GuideDrawer({ item, data, eventName, title, onClose }: GuideDrawerProps) {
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
          key={item.id}
          item={item}
          data={data}
          preset={preset}
          onSelectPreset={(id) => setPicked({ item: item.id, preset: id })}
        />
      )}
    </Drawer>
  );
}
