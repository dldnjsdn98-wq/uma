import { useMemo } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { cardAliases } from '@uma/feature-collection/selectors';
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
  Select,
  Switch,
  type PickerOption,
} from '@uma/ui';
import { commit, setSettings } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';
import { DEFAULT_RACE, type raceFromProfile, weightsOf } from './model.ts';
import { WEIGHT_MAX, type PlannerSettings } from './store.ts';

interface Props {
  ctx: PlannerCtx;
  hasGoal: boolean;
  goalRace: ReturnType<typeof raceFromProfile>;
  onRentals: () => void;
}

/** 고급 설정(기본 닫힘): 목표에서 정한 자동값을 덮어쓴다(PLN-01·02·03·04) */
export function Advanced({ ctx, hasGoal, goalRace, onRentals }: Props) {
  const s = ctx.state.settings;
  const race = ctx.inputs.race;
  const setRace = (p: Partial<LineageRace>) =>
    void setSettings({ race: { ...(s.race ?? goalRace ?? DEFAULT_RACE), ...p } });
  const runnerOptions = useMemo<PickerOption[]>(
    () =>
      ctx.cards.map((c) => ({
        value: c.id,
        label: c.display.label,
        keywords: [c.nameJa, c.id, ...cardAliases(c.id)],
        prefix: <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />,
      })),
    [ctx.cards],
  );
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
  const w = weightsOf(s);
  const setWeight = (k: keyof typeof w, v: string) => {
    const n = Number(v);
    if (Number.isFinite(n))
      void setSettings({
        preset: 'custom',
        weights: { ...w, [k]: Math.min(WEIGHT_MAX[k], Math.max(0, n)) },
      });
  };
  const types = raceTypes(race);
  const skillName = (id: string) => ctx.data.inherited.find((x) => x.id === id)?.name ?? id;

  return (
    <Collapsible title={m.advanced.title}>
      <div class="pln-stack">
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
                  ...types.map((t) => ({ value: t, label: `${apt(t)} 3★` })),
                ]}
              />
            )}
          </Field>
        </div>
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
        <Field label={m.advanced.required} help={m.advanced.requiredHelp}>
          {() => (
            <div class="pln-section">
              <div class="pln-row">
                {s.required.map((id) => (
                  <span key={id} class="pln-row">
                    <Chip
                      factor="green"
                      onClick={() =>
                        void setSettings({
                          required: s.required.filter((x) => x !== id),
                          pins: s.pins.filter((x) => x !== id),
                        })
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
                        void setSettings({
                          pins: on ? [...s.pins, id] : s.pins.filter((x) => x !== id),
                        })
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
                  onChange={(v) => void setSettings({ required: [...s.required, v] })}
                  label={m.advanced.required}
                  mode="popover"
                />
              )}
            </div>
          )}
        </Field>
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
          <div class="pln-section">
            <Switch
              checked={s.useIndividuals}
              onChange={(v) => void setSettings({ useIndividuals: v })}
              label={m.advanced.individuals}
            />
            <Button size="sm" variant="ghost" onClick={onRentals}>
              {m.actions.rentals}
            </Button>
          </div>
        </div>
      </div>
    </Collapsible>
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
