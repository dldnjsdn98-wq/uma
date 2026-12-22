import { useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { listedCards } from '@uma/feature-collection/selectors';
import type { DeckRow, RequiredSkillStatus, RequiredState, TargetSkill } from '@uma/domain/deck';
import type { IconName } from '@uma/schema';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  Collapsible,
  Field,
  HelpIcon,
  ImageCard,
  Input,
  PedigreeLines,
  Picker,
  Segmented,
  Stat,
  StatRow,
  Switch,
  type BadgeTone,
  type PedigreeNode,
  type PickerOption,
} from '@uma/ui';
import { save } from './actions.ts';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';
import { traineeId } from './model.ts';
import { SlotDrawer } from './SlotDrawer.tsx';
import { EMPTY_SLOTS, type DeckState } from './store.ts';

interface Props {
  ctx: DesignContext;
  design: Design;
}

/** 칩에 보일 얻는 스킬 수(나머지는 "+n") */
const CHIPS = 4;

export function FactorTab({ ctx, design }: Props) {
  const { data, state } = ctx;
  const [selected, setSelected] = useState<string | null>(null);
  const skillName = (id: string) => data.index.byId(id)?.name ?? id;
  const supportLabel = (id: string) => data.catalog.support(id)?.display.label ?? id;

  const traineeOptions = useMemo<PickerOption[]>(
    () =>
      listedCards(data.catalog, { includeUpcoming: ctx.includeUpcoming, today: ctx.today }).map(
        (c) => ({
          value: c.id,
          label: c.display.label,
          keywords: [c.nameJa, c.id],
          prefix: (
            <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />
          ),
        }),
      ),
    [data, ctx.includeUpcoming, ctx.today],
  );

  // 결과가 바뀔 때만 선이 그려지는 장면을 한 번 보여 준다
  const signature = design.slots.map((s) => s?.cardId ?? '').join();
  const lastSig = useRef('');
  const draw = lastSig.current !== '' && lastSig.current !== signature;
  lastSig.current = signature;

  const cards = design.slots.filter((s): s is DeckRow => s != null);
  const requiredTotal = design.required.length;
  // 필수 스킬은 '필수 스킬'에서 따로 보여 준다(DECK-07)
  const missing = design.coverage.targets.filter(
    (t) => t.status !== 'deck' && t.status !== 'body' && !t.must,
  );
  const id = traineeId(state);
  const lockedCount = state.locked.filter(Boolean).length;

  const slotNode = (row: DeckRow | null, i: number): PedigreeNode => {
    if (!row) return { id: `empty-${i}`, content: `${m.slot.label(i)} ${m.slot.empty}` };
    const support = data.catalog.support(row.cardId);
    const shown = row.gains.slice(0, CHIPS);
    const locked = state.locked[i] === row.cardId || state.locked.includes(row.cardId);
    return {
      id: row.cardId,
      content: (
        <div class="deck-slot">
          <ImageCard
            src={assetUrl('supports', row.cardId, 72, ASSET_BASE)}
            alt={supportLabel(row.cardId)}
            title={support?.display.name}
            subtitle={support ? m.types[support.type] : undefined}
            size={72}
            owned={row.owned || row.rental}
            limitBreak={row.step}
            selected={selected === row.cardId}
            onClick={() => setSelected(row.cardId)}
            overlay={
              <span class="deck-slot__badges">
                {row.rental && <Badge tone="accent">{m.slot.rental}</Badge>}
                {locked && <Badge icon="check">{m.slot.locked}</Badge>}
              </span>
            }
          />
        </div>
      ),
      parents: row.gains.length
        ? [
            ...shown.map((g) => ({
              id: `${row.cardId}-${g.skillId}`,
              content: (
                <Chip
                  factor="white"
                  title={m.drawer.route[g.route]}
                  icon={g.must ? 'star' : undefined}
                >
                  {skillName(g.skillId)}
                </Chip>
              ),
            })),
            ...(row.gains.length > CHIPS
              ? [{ id: `${row.cardId}-more`, content: `+${row.gains.length - CHIPS}` }]
              : []),
          ]
        : [{ id: `${row.cardId}-none`, content: m.slot.none }],
    };
  };

  const traineeBox = useRef<HTMLDivElement>(null);
  const focusTrainee = () => traineeBox.current?.querySelector('input')?.focus();

  const root: PedigreeNode = {
    id: 'trainee',
    content: design.trainee ? (
      <ImageCard
        src={assetUrl('cards', design.trainee.id, 72, ASSET_BASE)}
        alt={design.trainee.display.label}
        title={design.trainee.display.name}
        size={72}
      />
    ) : (
      // 대상이 없어도 목표 기준으로 설계한다. 고르면 그 본체 스킬을 빼고 다시 계산한다
      <Button size="sm" onClick={focusTrainee}>
        {m.trainee.pick}
      </Button>
    ),
    parents: design.slots.map(slotNode),
  };

  return (
    <div class="deck-stack">
      <div class="deck-row">
        <div class="deck-grow" ref={traineeBox}>
          <Picker
            label={m.trainee.label}
            placeholder={m.trainee.placeholder}
            mode="popover"
            limit={30}
            options={traineeOptions}
            value={id}
            onChange={(v) => void save({ trainee: v, plan: null })}
          />
        </div>
        {state.plan && (
          <span class="deck-row">
            <Badge tone="accent" icon="tree">
              {m.trainee.plan}
            </Badge>
            <HelpIcon>{m.trainee.planHelp}</HelpIcon>
            <Button size="sm" variant="ghost" onClick={() => void save({ plan: null })}>
              {m.trainee.clearPlan}
            </Button>
          </span>
        )}
        <span class="deck-row">
          <Segmented
            label={m.basis.label}
            items={[
              { value: 'mine', label: m.basis.mine },
              { value: 'max', label: m.basis.max },
            ]}
            value={state.basis}
            onChange={(basis) => void save({ basis })}
          />
          <HelpIcon>{m.basis.help}</HelpIcon>
        </span>
        <span class="deck-row">
          <Switch
            checked={state.shrewd}
            onChange={(shrewd) => void save({ shrewd })}
            label={m.shrewd.label}
          />
          <HelpIcon>{m.shrewd.help}</HelpIcon>
        </span>
      </div>

      <StatRow>
        <Stat
          label={m.stat.coverage}
          value={m.pct(design.coverage.ratio)}
          hint={
            <span class="deck-row">
              {m.coverageValue(design.coverage.covered, design.coverage.targets.length)}
              {design.guide && (
                <Badge
                  tone="accent"
                  icon="map"
                  title={m.guideTitle(design.guide.guideKey, design.guide.prioritySource)}
                >
                  {m.guideBasis}
                </Badge>
              )}
            </span>
          }
          help={design.guide ? m.stat.guideHelp : m.stat.coverageHelp}
          accent
        />
        {requiredTotal > 0 && (
          <Stat
            label={m.stat.required}
            value={m.coverageValue(design.requiredCovered, requiredTotal)}
          />
        )}
        <Stat label={m.stat.deck} value={m.n0(design.total)} help={m.stat.deckHelp} />
      </StatRow>

      <PedigreeLines
        root={root}
        draw={draw}
        label={m.deckLabel(cards.length, design.coverage.ratio)}
      />

      {design.requiredStatus.length > 0 && (
        <section class="deck-section" aria-labelledby="deck-required">
          <h3 id="deck-required" class="deck-h">
            {m.required.title}
          </h3>
          <ul class="deck-lines">
            {design.requiredStatus.map((r) => (
              <RequiredLine
                key={r.skillId}
                r={r}
                skillName={skillName}
                supportLabel={supportLabel}
                onPick={setSelected}
              />
            ))}
          </ul>
        </section>
      )}

      <section class="deck-section" aria-labelledby="deck-missing">
        <h3 id="deck-missing" class="deck-h">
          {m.missing.title}
        </h3>
        {missing.length === 0 ? (
          <p class="uma-muted">{m.missing.none}</p>
        ) : (
          <ul class="deck-lines">
            {missing.map((t) => (
              <MissingLine
                key={t.skillId}
                t={t}
                skillName={skillName}
                supportLabel={supportLabel}
                onPick={setSelected}
              />
            ))}
          </ul>
        )}
      </section>

      <Collapsible title={m.extra.title}>
        {design.extra.length === 0 ? (
          <p class="uma-muted">{m.extra.none}</p>
        ) : (
          <ul class="deck-lines">
            {design.extra.map((x) => (
              <li key={x.cardId} class="deck-line">
                <Button size="sm" variant="ghost" onClick={() => setSelected(x.cardId)}>
                  {supportLabel(x.cardId)}
                </Button>
                {!x.owned && <Badge>{m.slot.unowned}</Badge>}
                <span class="deck-chips">
                  {x.gains.slice(0, 5).map((g) => (
                    <Chip key={g.skillId} factor="white" icon={g.must ? 'star' : undefined}>
                      {skillName(g.skillId)}
                    </Chip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Collapsible>

      <Collapsible title={m.advanced.title}>
        <Advanced state={state} lockedCount={lockedCount} />
      </Collapsible>

      <SlotDrawer ctx={ctx} design={design} cardId={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

const REQUIRED_TONE: Record<RequiredState, { tone: BadgeTone; icon: IconName }> = {
  banned: { tone: 'danger', icon: 'error' },
  mismatch: { tone: 'warn', icon: 'warning' },
  unique: { tone: 'neutral', icon: 'info' },
  upper: { tone: 'neutral', icon: 'info' },
  deck: { tone: 'ok', icon: 'success' },
  body: { tone: 'ok', icon: 'success' },
  owned: { tone: 'neutral', icon: 'info' },
  rental: { tone: 'neutral', icon: 'info' },
  inherit: { tone: 'warn', icon: 'warning' },
};

function RequiredLine({
  r,
  skillName,
  supportLabel,
  onPick,
}: {
  r: RequiredSkillStatus;
  skillName: (id: string) => string;
  supportLabel: (id: string) => string;
  onPick: (cardId: string) => void;
}) {
  const look = REQUIRED_TONE[r.state];
  const help = m.required.help[r.state];
  return (
    <li class="deck-line">
      <span class="uma-strong">{skillName(r.skillId)}</span>
      <Badge tone={look.tone} icon={look.icon}>
        {m.required.state[r.state]}
      </Badge>
      {help && <HelpIcon label={m.required.state[r.state]}>{help}</HelpIcon>}
      <span class="deck-chips">
        {r.cards.slice(0, 3).map((c) => (
          <Button key={c.cardId} size="sm" variant="ghost" onClick={() => onPick(c.cardId)}>
            {supportLabel(c.cardId)}
          </Button>
        ))}
        {r.cards.length > 3 && <span class="uma-muted">+{r.cards.length - 3}</span>}
      </span>
    </li>
  );
}

function MissingLine({
  t,
  skillName,
  supportLabel,
  onPick,
}: {
  t: TargetSkill;
  skillName: (id: string) => string;
  supportLabel: (id: string) => string;
  onPick: (cardId: string) => void;
}) {
  const tone = t.status === 'inherit' ? 'warn' : 'neutral';
  return (
    <li class="deck-line">
      <span class="uma-strong">{skillName(t.skillId)}</span>
      {/* 대상은 모두 핵심이라 필수만 표시한다 */}
      {t.must && <Badge tone="accent">{m.grades.required}</Badge>}
      <Badge
        tone={tone}
        icon={t.status === 'inherit' ? 'warning' : 'info'}
        title={m.statusHelp[t.status]}
      >
        {m.status[t.status]}
      </Badge>
      <span class="deck-chips">
        {t.cards.slice(0, 3).map((c) => (
          <Button key={c.cardId} size="sm" variant="ghost" onClick={() => onPick(c.cardId)}>
            {supportLabel(c.cardId)}
          </Button>
        ))}
        {t.cards.length > 3 && <span class="uma-muted">+{t.cards.length - 3}</span>}
      </span>
    </li>
  );
}

const WEIGHT_KEYS = ['skill', 'hint', 'pt', 'training'] as const;

function Advanced({ state, lockedCount }: { state: DeckState; lockedCount: number }) {
  const overrides = state.required.length + state.bookmarked.length + state.excluded.length;
  return (
    <div class="deck-stack">
      <Segmented
        label={m.advanced.weighting}
        items={[
          { value: 'goal', label: m.advanced.goal },
          { value: 'fixed', label: m.advanced.fixed },
        ]}
        value={state.weighting}
        onChange={(weighting) => void save({ weighting })}
      />
      <Switch
        checked={state.includeLowerRarity}
        onChange={(includeLowerRarity) => void save({ includeLowerRarity })}
        label={m.advanced.lower}
      />
      <div class="deck-weights" role="group" aria-label={m.advanced.weights}>
        {WEIGHT_KEYS.map((k) => (
          <Field key={k} label={m.advanced[k]}>
            {(fid) => (
              <Input
                id={fid}
                type="number"
                min={0}
                max={100}
                step={5}
                value={String(state.weights[k])}
                onChange={(v) => {
                  const n = Math.min(100, Math.max(0, Number(v) || 0));
                  void save((s) => ({ weights: { ...s.weights, [k]: n } }));
                }}
              />
            )}
          </Field>
        ))}
      </div>
      <div class="deck-row">
        <Button
          size="sm"
          disabled={!lockedCount}
          onClick={() => void save({ locked: [...EMPTY_SLOTS] })}
        >
          {m.actions.reset}
        </Button>
        <Button
          size="sm"
          disabled={!overrides}
          onClick={() => void save({ required: [], bookmarked: [], excluded: [] })}
        >
          {m.actions.clearOverrides}
        </Button>
        {overrides > 0 && <span class="uma-muted">{m.overridden(overrides)}</span>}
      </div>
    </div>
  );
}
