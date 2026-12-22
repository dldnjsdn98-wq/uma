/** 온존 계산 입력 패널: 스탯, 코스, 그리고 '자세히 조정' 안의 적성·회복·디버프·무작위 요소 */
import { useMemo } from 'preact/hooks';
import { DEBUFF_RATES, RECOVERY_RATES, type StaminaResult } from '@uma/domain/goal';
import type { GoalPace } from '@uma/schema/goal';
import { Field, HelpIcon, IconButton, Input, Panel, Segmented, Select, Switch } from '@uma/ui';
import type { StaminaBase } from './data.ts';
import { m } from './messages.ts';
import { courseLabel, setCount, totalRate } from './model.ts';
import type { StaminaForm } from './store.ts';

const GRADES = ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
const PACES: GoalPace[] = ['escape', '1', '2', '3', '4'];
const PACE_NAMES: Record<GoalPace, string> = {
  escape: '대도주',
  1: '도주',
  2: '선행',
  3: '선입',
  4: '추입',
};
const CONDITIONS: Record<number, string> = { 1: '양호', 2: '다습', 3: '포화', 4: '불량' };
const GROUNDS: Record<number, string> = { 1: '잔디', 2: '더트' };
const STAT_KEYS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;

/** 입력을 고쳐 저장한다 */
type Save = (fn: (f: StaminaForm) => StaminaForm) => void;
export interface PanelArgs {
  form: StaminaForm;
  save: Save;
}

export function CoursePanel({ base, form, save }: PanelArgs & { base: StaminaBase }) {
  const tracks = useMemo(
    () => new Map(base.courses.tracks.map((t) => [t.trackId, t.name])),
    [base],
  );
  const current = base.courses.items.find((c) => c.courseKey === form.courseKey);
  const trackId = current?.trackId ?? base.courses.items[0]!.trackId;
  const comps = useMemo(
    () =>
      [...base.competitions].sort((a, b) => {
        const d = (c: (typeof base.competitions)[number]) =>
          c.dates.krDate ?? c.dates.krEstimated ?? c.dates.jpDate ?? '';
        return d(b).localeCompare(d(a));
      }),
    [base],
  );
  return (
    <Panel>
      <div class="stamina-section">
        <h2 class="uma-section-title">{m.section.course}</h2>
        <div class="stamina-grid">
          <div class="stamina-grid__wide">
            <Field label={m.course.preset}>
              {(id) => (
                <Select
                  id={id}
                  value={form.competitionId ?? ''}
                  options={[
                    { value: '', label: m.course.presetNone },
                    ...comps.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  onChange={(v) => {
                    const c = comps.find((x) => x.id === v);
                    save((f) =>
                      c
                        ? {
                            ...f,
                            competitionId: c.id,
                            courseKey: c.courseKey,
                            condition: (c.condition ?? f.condition) as StaminaForm['condition'],
                          }
                        : { ...f, competitionId: null },
                    );
                  }}
                />
              )}
            </Field>
          </div>
          <Field label={m.course.track}>
            {(id) => (
              <Select
                id={id}
                value={trackId}
                options={base.courses.tracks.map((t) => ({ value: t.trackId, label: t.name }))}
                onChange={(v) => {
                  const first = base.courses.items.find((c) => c.trackId === v);
                  if (first)
                    save((f) => ({ ...f, courseKey: first.courseKey, competitionId: null }));
                }}
              />
            )}
          </Field>
          <div class="stamina-grid__wide">
            <Field label={m.course.course}>
              {(id) => (
                <Select
                  id={id}
                  value={form.courseKey}
                  options={base.courses.items
                    .filter((c) => c.trackId === trackId)
                    .map((c) => ({ value: c.courseKey, label: courseLabel(c, tracks, GROUNDS) }))}
                  onChange={(v) => save((f) => ({ ...f, courseKey: v, competitionId: null }))}
                />
              )}
            </Field>
          </div>
          <Field label={m.course.pace}>
            {(id) => (
              <Select
                id={id}
                value={form.pace}
                options={PACES.map((p) => ({ value: p, label: PACE_NAMES[p] }))}
                onChange={(v) => save((f) => ({ ...f, pace: v }))}
              />
            )}
          </Field>
          <Field label={m.course.condition}>
            {(id) => (
              <Select
                id={id}
                value={String(form.condition)}
                options={[1, 2, 3, 4].map((c) => ({ value: String(c), label: CONDITIONS[c]! }))}
                onChange={(v) =>
                  save((f) => ({ ...f, condition: Number(v) as StaminaForm['condition'] }))
                }
              />
            )}
          </Field>
        </div>
      </div>
    </Panel>
  );
}

function NumberField({
  label,
  help,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  help?: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <Field label={label} help={help}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={String(value)}
          onChange={(v) => {
            const n = Math.round(Number(v));
            if (v !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
      )}
    </Field>
  );
}

export function BuildPanel({ form, save }: PanelArgs) {
  return (
    <Panel>
      <div class="stamina-section">
        <div class="stamina-row">
          <h2 class="uma-section-title">{m.section.build}</h2>
          <HelpIcon label={m.section.build}>{m.stats.help}</HelpIcon>
        </div>
        <div class="stamina-grid">
          {STAT_KEYS.map((k) => (
            <NumberField
              key={k}
              label={m.stats[k]}
              value={form.stats[k]}
              min={1}
              max={2500}
              onChange={(n) => save((f) => ({ ...f, stats: { ...f.stats, [k]: n } }))}
            />
          ))}
        </div>
      </div>
    </Panel>
  );
}

/** 적성·컨디션과 레이스에서 더해지는 값 */
export function AdjustPanel({ form, save }: PanelArgs) {
  return (
    <Panel>
      <div class="stamina-section">
        <h2 class="uma-section-title">{m.section.adjust}</h2>
        <div class="stamina-grid">
          <NumberField
            label={m.stats.bonusSpeed}
            help={m.stats.bonusHelp}
            value={form.bonus.speed}
            min={0}
            max={1000}
            onChange={(n) => save((f) => ({ ...f, bonus: { ...f.bonus, speed: n } }))}
          />
          <NumberField
            label={m.stats.bonusStamina}
            help={m.stats.bonusHelp}
            value={form.bonus.stamina}
            min={0}
            max={1000}
            onChange={(n) => save((f) => ({ ...f, bonus: { ...f.bonus, stamina: n } }))}
          />
          {(['distance', 'style'] as const).map((k) => (
            <Field key={k} label={m.stats[k]}>
              {(id) => (
                <Select
                  id={id}
                  value={form.aptitude[k]}
                  options={GRADES.map((g) => ({ value: g, label: g }))}
                  onChange={(v) => save((f) => ({ ...f, aptitude: { ...f.aptitude, [k]: v } }))}
                />
              )}
            </Field>
          ))}
          <Field label={m.stats.mood}>
            {(id) => (
              <Select
                id={id}
                value={String(form.mood)}
                options={[2, 1, 0, -1, -2].map((v) => ({ value: String(v), label: m.moods[v]! }))}
                onChange={(v) => save((f) => ({ ...f, mood: Number(v) as StaminaForm['mood'] }))}
              />
            )}
          </Field>
        </div>
      </div>
    </Panel>
  );
}

function Counts({
  title,
  help,
  rates,
  counts,
  onChange,
}: {
  title: string;
  help: string;
  rates: readonly number[];
  counts: Readonly<Record<string, number>>;
  onChange: (next: Record<string, number>) => void;
}) {
  return (
    <div class="stamina-section">
      <div class="stamina-row stamina-row--spread">
        <span class="stamina-row">
          <span class="uma-strong">{title}</span>
          <HelpIcon label={title}>{help}</HelpIcon>
        </span>
        <span class="uma-muted">{m.effects.total(totalRate(counts))}</span>
      </div>
      <div class="stamina-counts" role="group" aria-label={title}>
        {rates.map((r) => {
          const n = counts[String(r)] ?? 0;
          return (
            <div key={r} class="stamina-count">
              <span>{m.effects.rate(r)}</span>
              <span class="stamina-row">
                <IconButton
                  icon="minus"
                  size="sm"
                  label={m.effects.minus(r)}
                  disabled={n === 0}
                  onClick={() => onChange(setCount(counts, r, n - 1))}
                />
                <span class={n ? 'uma-strong' : 'uma-muted'} aria-label={m.effects.count(r)}>
                  {n}
                </span>
                <IconButton
                  icon="plus"
                  size="sm"
                  label={m.effects.plus(r)}
                  onClick={() => onChange(setCount(counts, r, n + 1))}
                />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EffectsPanel({ form, save }: PanelArgs) {
  return (
    <Panel>
      <div class="stamina-section">
        <h2 class="uma-section-title">{m.section.effects}</h2>
        <Counts
          title={m.effects.recovery}
          help={m.effects.recoveryHelp}
          rates={RECOVERY_RATES}
          counts={form.recoveries}
          onChange={(recoveries) => save((f) => ({ ...f, recoveries }))}
        />
        <Counts
          title={m.effects.debuff}
          help={m.effects.debuffHelp}
          rates={DEBUFF_RATES}
          counts={form.debuffs}
          onChange={(debuffs) => save((f) => ({ ...f, debuffs }))}
        />
      </div>
    </Panel>
  );
}

export function RandomPanel({ form, save, result }: PanelArgs & { result: StaminaResult | null }) {
  const items = [
    { value: 'off' as const, label: m.random.off },
    { value: 'expected' as const, label: m.random.expected },
  ];
  const rows = [
    { key: 'positionKeep' as const, help: m.random.positionKeepHelp },
    { key: 'downhill' as const, help: m.random.downhillHelp },
    { key: 'temptation' as const, help: m.random.temptationHelp(result?.temptationPct ?? 0) },
  ];
  return (
    <Panel>
      <div class="stamina-section">
        <h2 class="uma-section-title">{m.section.random}</h2>
        <div class="stamina-flags">
          {rows.map((r) => (
            <>
              <span class="stamina-row" key={`${r.key}-l`}>
                {m.random[r.key]}
                <HelpIcon label={m.random[r.key]}>{r.help}</HelpIcon>
              </span>
              <Segmented
                key={r.key}
                label={m.random[r.key]}
                items={items}
                value={form[r.key]}
                onChange={(v) => save((f) => ({ ...f, [r.key]: v }))}
              />
            </>
          ))}
        </div>
        <span class="stamina-row">
          <Switch
            checked={form.mode === 'extreme'}
            label={m.random.extreme}
            onChange={(on) => save((f) => ({ ...f, mode: on ? 'extreme' : 'normal' }))}
          />
          <HelpIcon label={m.random.extreme}>{m.random.extremeHelp}</HelpIcon>
        </span>
      </div>
    </Panel>
  );
}
