import { useMemo } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { AptitudeKey } from '@uma/domain/grades';
import { raceTypes, type LineageRace } from '@uma/domain/lineage';
import { PARENT_PIN_MAX, REQUIRED_MAX } from '@uma/domain/lineage-search';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  Collapsible,
  Field,
  ImageCard,
  Input,
  Picker,
  Segmented,
  Select,
  Switch,
  type PickerOption,
} from '@uma/ui';
import { commit, setInheritOnlyFilter, setSettings } from './actions.ts';
import { cardOption } from './card-options.tsx';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';
import { DEFAULT_RACE, weightsOf } from './model.ts';
import { WEIGHT_MAX, type PlannerSettings } from './store.ts';

interface Props {
  ctx: PlannerCtx;
  hasGoal: boolean;
  /** 목표의 대회(목표가 없으면 null) */
  goalRace: LineageRace | null;
  onRentals: () => void;
}

/** 설계 조건(기본 닫힘): 자주 바꾸는 것은 행 하나씩, 목표에서 정한 값을 덮어쓰는 것은 고급에 둔다(PLN-01~04) */
export function Conditions({ ctx, hasGoal, goalRace, onRentals }: Props) {
  const s = ctx.state.settings;
  const rental = ctx.state.rentals.find((r) => r.id === s.rentalId);
  return (
    <section aria-labelledby="pln-conditions">
      <h2 id="pln-conditions" class="uma-section-title">
        {m.conditions}
      </h2>
      <Collapsible look="row" plain title={m.preset} value={m.presets[s.preset]}>
        <PresetFields settings={s} />
      </Collapsible>
      <Collapsible
        look="row"
        plain
        title={m.advanced.required}
        value={s.required.length ? m.count(s.required.length) : undefined}
      >
        <RequiredField ctx={ctx} />
      </Collapsible>
      <Collapsible look="row" plain title={m.rental.title} value={rental?.name}>
        <RentalFields ctx={ctx} onRentals={onRentals} />
      </Collapsible>
      <Collapsible look="row" plain title={m.advanced.title}>
        <div class="pln-stack">
          <RaceFields ctx={ctx} goalRace={goalRace} />
          {hasGoal && (s.race || s.runnerId) && (
            <div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void commit((st) => ({
                    settings: { ...st.settings, race: null, runnerId: null },
                    draft: st.draft.map((n) => (n.index === 0 ? { ...n, cardId: '' } : n)),
                  }))
                }
              >
                {m.advanced.fromGoal}
              </Button>
            </div>
          )}
          <SearchFields settings={s} inheritOnly={ctx.inheritOnlyFilter} />
        </div>
      </Collapsible>
    </section>
  );
}

/** 주자·대회·남길 적인자(PLN-01) */
function RaceFields({ ctx, goalRace }: Pick<Props, 'ctx' | 'goalRace'>) {
  const s = ctx.state.settings;
  const { race } = ctx.inputs;
  const setRace = (p: Partial<LineageRace>) =>
    void setSettings((now) => ({ race: { ...(now.race ?? goalRace ?? DEFAULT_RACE), ...p } }));
  const runnerOptions = useMemo<PickerOption[]>(() => ctx.cards.map(cardOption), [ctx.cards]);
  return (
    <div class="pln-grid">
      <Field label={m.advanced.runner}>
        {() => (
          <Picker
            options={runnerOptions}
            value={ctx.inputs.runner?.id ?? null}
            onChange={(v) =>
              void commit((st) => ({
                settings: { ...st.settings, runnerId: v },
                draft: st.draft.map((n) =>
                  n.index === 0 ? { ...n, cardId: v, individualId: undefined } : n,
                ),
              }))
            }
            label={m.advanced.runner}
            mode="popover"
          />
        )}
      </Field>
      <Field label={m.advanced.surface}>
        {(id) => (
          <Select
            id={id}
            value={race.surface}
            onChange={(v) => setRace({ surface: v })}
            options={(['turf', 'dirt'] as const).map((v) => ({
              value: v,
              label: m.surfaces[v],
            }))}
          />
        )}
      </Field>
      <Field label={m.advanced.distance}>
        {(id) => (
          <Input
            id={id}
            type="number"
            value={String(race.distance)}
            min={1000}
            max={4000}
            step={100}
            onChange={(v) =>
              Number(v) >= 1000 && Number(v) <= 4000 && setRace({ distance: Number(v) })
            }
          />
        )}
      </Field>
      <Field label={m.advanced.pace}>
        {(id) => (
          <Select
            id={id}
            value={race.pace}
            onChange={(v) => setRace({ pace: v as LineageRace['pace'] })}
            options={(['escape', '1', '2', '3', '4'] as const).map((v) => ({
              value: v,
              label: m.paces[v]!,
            }))}
          />
        )}
      </Field>
      <Field label={m.advanced.output}>
        {(id) => (
          <Select
            id={id}
            value={s.output ?? ''}
            onChange={(v) => void setSettings({ output: (v || null) as AptitudeKey | null })}
            options={[
              { value: '', label: `${m.advanced.outputAuto} (${apt(ctx.inputs.output)})` },
              ...raceTypes(race).map((t) => ({ value: t, label: `${apt(t)} 3★` })),
            ]}
          />
        )}
      </Field>
    </div>
  );
}

/** 목표 계승기와 부모 고정(PLN-02) */
function RequiredField({ ctx }: { ctx: PlannerCtx }) {
  const s = ctx.state.settings;
  const skillOptions = useMemo<PickerOption[]>(
    () =>
      ctx.data.inherited
        .filter((x) => x.cards.some((id) => ctx.card(id)))
        .map((x) => ({
          value: x.id,
          label: x.name,
          keywords: x.cards.map((id) => ctx.card(id)?.display.label ?? id),
          description: x.cards.map((id) => ctx.card(id)?.display.label ?? id).join(', '),
          disabled: s.required.includes(x.id),
        })),
    [ctx.data.inherited, ctx.card, s.required],
  );
  const skillName = (id: string) => ctx.data.inherited.find((x) => x.id === id)?.name ?? id;
  return (
    <Field label={m.advanced.required} help={m.advanced.requiredHelp}>
      {() => (
        <div class="pln-section">
          <div class="pln-row">
            {s.required.map((id) => (
              <span key={id} class="pln-row">
                <Chip
                  factor="green"
                  onClick={() =>
                    void setSettings((now) => ({
                      required: now.required.filter((x) => x !== id),
                      pins: now.pins.filter((x) => x !== id),
                    }))
                  }
                  icon="close"
                >
                  {skillName(id)}
                </Chip>
                <RequiredCostumes ctx={ctx} skillId={id} />
                <Checkbox
                  checked={s.pins.includes(id)}
                  disabled={!s.pins.includes(id) && s.pins.length >= PARENT_PIN_MAX}
                  onChange={(on) =>
                    void setSettings((now) => ({
                      pins: [...now.pins.filter((x) => x !== id), ...(on ? [id] : [])],
                    }))
                  }
                  label={m.advanced.pin}
                />
              </span>
            ))}
          </div>
          {s.required.length < REQUIRED_MAX && (
            <Picker
              options={skillOptions}
              value={null}
              onChange={(v) =>
                void setSettings((now) => ({ required: [...new Set([...now.required, v])] }))
              }
              label={m.advanced.required}
              mode="popover"
            />
          )}
        </div>
      )}
    </Field>
  );
}

/** 필수 계승기를 가진 의상 초상화와 보유/대여 필요(PLN-02) */
function RequiredCostumes({ ctx, skillId }: { ctx: PlannerCtx; skillId: string }) {
  const cards = (ctx.data.inherited.find((x) => x.id === skillId)?.cards ?? []).flatMap(
    (id) => ctx.card(id) ?? [],
  );
  if (!cards.length) return null;
  const anyOwned = cards.some((c) => ctx.isOwned(c.id));
  return (
    <span class="pln-row">
      {cards.map((c) => (
        <ImageCard
          key={c.id}
          size={32}
          src={assetUrl('cards', c.id, 32, ASSET_BASE)}
          alt={`${c.display.label} ${ctx.isOwned(c.id) ? m.owned : m.rentalNeeded}`}
          owned={ctx.isOwned(c.id)}
        />
      ))}
      <Badge tone={anyOwned ? 'ok' : 'warn'} icon={anyOwned ? 'check' : 'warning'}>
        {anyOwned ? m.owned : m.rentalNeeded}
      </Badge>
    </span>
  );
}

/** 무엇을 앞세울지와 가중치. 가중치를 하나라도 고치면 '직접'이 된다 */
function PresetFields({ settings }: { settings: PlannerSettings }) {
  return (
    <div class="pln-stack">
      <Segmented
        block
        label={m.preset}
        value={settings.preset}
        onChange={(v) => void setSettings({ preset: v as PlannerSettings['preset'] })}
        items={(['affinity', 'skill', 'balanced', 'custom'] as const).map((v) => ({
          value: v,
          label: m.presets[v],
        }))}
      />
      <WeightFields settings={settings} />
    </div>
  );
}

function WeightFields({ settings }: { settings: PlannerSettings }) {
  const w = weightsOf(settings);
  const setWeight = (k: keyof typeof w, v: string) => {
    const n = Number(v);
    if (Number.isFinite(n))
      void setSettings((now) => ({
        preset: 'custom',
        weights: { ...weightsOf(now), [k]: Math.min(WEIGHT_MAX[k], Math.max(0, n)) },
      }));
  };
  return (
    <div class="pln-grid">
      {(['skill', 'red', 'newTraining'] as const).map((k) => (
        <Field key={k} label={`${m.advanced.weights}: ${m.advanced.weight[k]}`}>
          {(id) => (
            <Input
              id={id}
              type="number"
              min={0}
              max={WEIGHT_MAX[k]}
              step={0.1}
              value={String(w[k])}
              onChange={(v) => setWeight(k, v)}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

/** 대여 이력 고정과 이력 관리(PLN-03) */
function RentalFields({ ctx, onRentals }: Pick<Props, 'ctx' | 'onRentals'>) {
  const s = ctx.state.settings;
  return (
    <div class="pln-stack">
      <Field label={m.advanced.rental}>
        {(id) => (
          <Select
            id={id}
            value={s.rentalId ?? ''}
            onChange={(v) => void setSettings({ rentalId: v || null })}
            options={[
              { value: '', label: m.advanced.rentalNone },
              ...ctx.state.rentals.map((r) => ({ value: r.id, label: r.name })),
            ]}
          />
        )}
      </Field>
      <Button onClick={onRentals}>{m.actions.rentals}</Button>
    </div>
  );
}

/** 탐색 방식·시간, 실제 개체 사용 */
function SearchFields({
  settings: s,
  inheritOnly,
}: {
  settings: PlannerSettings;
  inheritOnly: boolean;
}) {
  return (
    <div class="pln-grid">
      <Field label={m.advanced.mode}>
        {(id) => (
          <Select
            id={id}
            value={s.mode}
            onChange={(v) => void setSettings({ mode: v })}
            options={(['precise', 'fast'] as const).map((v) => ({
              value: v,
              label: m.advanced.modes[v],
            }))}
          />
        )}
      </Field>
      <Field label={m.advanced.budget}>
        {(id) => (
          <Select
            id={id}
            value={String(s.budgetMs)}
            disabled={s.mode === 'fast'}
            onChange={(v) =>
              void setSettings({ budgetMs: Number(v) as PlannerSettings['budgetMs'] })
            }
            options={[15000, 60000, 180000].map((v) => ({
              value: String(v),
              label: m.advanced.budgets[v]!,
            }))}
          />
        )}
      </Field>
      <Switch
        checked={s.useIndividuals}
        onChange={(v) => void setSettings({ useIndividuals: v })}
        label={m.advanced.individuals}
      />
      <Switch
        checked={inheritOnly}
        disabled={!s.useIndividuals}
        onChange={(v) => void setInheritOnlyFilter(v)}
        label={m.advanced.inheritOnly}
      />
    </div>
  );
}
