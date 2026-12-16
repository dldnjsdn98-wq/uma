import { useEffect, useMemo, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { persisted } from '@uma/runtime';
import {
  simulateStamina,
  RECOVERY_RATES,
  DEBUFF_RATES,
  type StaminaResult,
} from '@uma/domain/goal';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { Course } from '@uma/schema/data';
import type { GoalPace, GoalProfile } from '@uma/schema/goal';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  HelpIcon,
  IconButton,
  Input,
  PageHeader,
  Panel,
  ProgressBar,
  Segmented,
  Select,
  Skeleton,
  Stat,
  StatRow,
  Switch,
  toast,
  type BadgeTone,
} from '@uma/ui';
import { loadBase, loadCourse, type StaminaBase } from './data.ts';
import { m } from './messages.ts';
import { courseLabel, formFromGoal, setCount, toStaminaInput, totalRate } from './model.ts';
import { pendingGoalFill } from './state.ts';
import { DEFAULT_FORM, staminaStore, type StaminaForm } from './store.ts';
import './stamina.css';

const form$ = persisted(staminaStore);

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

const TONE: Record<StaminaResult['verdict'], BadgeTone> = {
  ample: 'ok',
  avoid: 'accent',
  finish: 'warn',
  short: 'danger',
};
const ICON = { ample: 'success', avoid: 'check', finish: 'warning', short: 'error' } as const;
const BAR_TONE = { ample: 'ok', avoid: 'primary', finish: 'warn', short: 'danger' } as const;

export default function StaminaPage() {
  const [base, setBase] = useState<StaminaBase | null>(null);
  const [error, setError] = useState(false);
  const [course, setCourse] = useState<Course | null>(null);
  const form = form$.value.value;
  const profile = activeGoalProfile.value;

  // 다시 시도는 기본 데이터와 코스를 모두 다시 읽는다(attempt가 코스 읽기를 다시 돌린다)
  const [attempt, setAttempt] = useState(0);
  const load = () => {
    setError(false);
    setAttempt((n) => n + 1);
    loadBase().then(setBase, () => setError(true));
  };
  useEffect(load, []);

  /** 저장하고 성공 여부를 돌려준다(실패는 여기서 알린다) */
  const save = (fn: (f: StaminaForm) => StaminaForm): Promise<boolean> =>
    form$.update(fn).then(
      () => true,
      () => {
        toast.error(m.saveFailed);
        return false;
      },
    );

  // 저장된 코스가 데이터에서 사라졌으면 기본 코스로 돌리고 알린다(열 때마다 오류가 나지 않게)
  const known = base?.courses.items.some((c) => c.courseKey === form.courseKey) ?? true;
  useEffect(() => {
    if (known || !base || !form$.loaded.value) return;
    const fallback =
      base.courses.items.find((c) => c.courseKey === DEFAULT_FORM.courseKey) ??
      base.courses.items[0];
    if (!fallback) return;
    void save((f) => ({ ...f, courseKey: fallback.courseKey, competitionId: null })).then(
      (ok) => ok && toast.show(m.courseMissing, { tone: 'warning' }),
    );
  }, [known, base]);

  useEffect(() => {
    if (!known) return;
    let live = true;
    loadCourse(form.courseKey).then(
      (c) => live && setCourse(c),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, [form.courseKey, attempt, known]);

  const fillFromGoal = async (p: GoalProfile) => {
    let courseFilled = true;
    const ok = await save((f) => {
      const r = formFromGoal(f, p);
      courseFilled = r.courseFilled;
      return r.form;
    });
    if (!ok) return;
    if (courseFilled) toast.success(m.filled);
    else toast.show(m.filledNoCourse, { tone: 'warning' });
  };

  // 목표에서 열렸으면(intent) 목표 값을 한 번 채운다
  useSignalEffect(() => {
    const p = activeGoalProfile.value;
    if (!pendingGoalFill.value || !p || !form$.loaded.value) return;
    pendingGoalFill.value = false;
    void fillFromGoal(p);
  });

  const result = useMemo(
    () =>
      course && course.courseKey === form.courseKey
        ? simulateStamina(toStaminaInput(form, course))
        : null,
    [form, course],
  );

  if (error)
    return (
      <>
        <PageHeader title={m.title} />
        <EmptyState title={m.loadFailed} action={<Button onClick={load}>{m.retry}</Button>} />
      </>
    );

  return (
    <>
      <PageHeader
        title={m.title}
        extra={<HelpIcon label={m.title}>{m.help}</HelpIcon>}
        actions={
          <>
            {profile && (
              <Button
                icon="target"
                onClick={() => void fillFromGoal(profile)}
                title={m.fromGoalHelp}
              >
                {m.fromGoal}
              </Button>
            )}
            <Button variant="ghost" onClick={() => void save(() => structuredClone(DEFAULT_FORM))}>
              {m.reset}
            </Button>
          </>
        }
      />
      <div class="stamina-layout">
        <div class="stamina-stack">
          {base ? <CoursePanel base={base} form={form} save={save} /> : <Skeleton />}
          <BuildPanel form={form} save={save} />
          <EffectsPanel form={form} save={save} />
          <RandomPanel form={form} save={save} result={result} />
        </div>
        <div class="stamina-result">
          {result ? <ResultPanel form={form} result={result} save={save} /> : <Skeleton />}
        </div>
      </div>
    </>
  );
}

type Save = (fn: (f: StaminaForm) => StaminaForm) => void;
interface PanelArgs {
  form: StaminaForm;
  save: Save;
}

function CoursePanel({ base, form, save }: PanelArgs & { base: StaminaBase }) {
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

function BuildPanel({ form, save }: PanelArgs) {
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

function EffectsPanel({ form, save }: PanelArgs) {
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

function RandomPanel({ form, save, result }: PanelArgs & { result: StaminaResult | null }) {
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
      </div>
    </Panel>
  );
}

function ResultPanel({
  form,
  result: r,
  save,
}: {
  form: StaminaForm;
  result: StaminaResult;
  save: Save;
}) {
  const spurt =
    r.lastSpurt.rate < 0.001
      ? m.result.spurtNone
      : r.lastSpurt.maxSpeedRate >= 0.999
        ? m.result.spurtMax
        : m.result.spurtSlow(r.lastSpurt.maxSpeedRate);
  const flag = (eligible: boolean, rate: number) =>
    !eligible
      ? m.result.notEligible
      : rate >= 0.999
        ? m.result.yes
        : rate <= 0.001
          ? m.result.no
          : m.result.rate(rate);
  return (
    <Panel>
      <div class="stamina-section" data-testid="stamina-result">
        <div class="stamina-row stamina-row--spread">
          <h2 class="uma-section-title">{m.section.result}</h2>
          <span data-testid="stamina-verdict">
            <Badge tone={TONE[r.verdict]} icon={ICON[r.verdict]}>
              {m.verdict[r.verdict]}
            </Badge>
          </span>
        </div>
        <span class="uma-muted">{m.verdictLine[r.verdict]}</span>
        <StatRow>
          <Stat
            label={m.result.margin}
            value={m.result.marginValue(r.marginHp)}
            hint={m.result.safety(r.safety)}
            accent
          />
        </StatRow>
        <ProgressBar
          value={r.reachPct}
          max={120}
          tone={BAR_TONE[r.verdict]}
          label={
            <span class="stamina-row">
              {m.result.reach}
              <HelpIcon label={m.result.reach}>{m.result.reachHelp}</HelpIcon>
            </span>
          }
          valueText={`${r.reachPct}%`}
          markers={[
            { value: r.finishLinePct, label: m.result.finishLine },
            { value: 100, label: m.result.conserveLine },
          ]}
        />
        <StatRow>
          <Stat
            label={m.result.usable}
            value={r.usableHp.toLocaleString('ko-KR')}
            unit="HP"
            hint={m.result.maxHpHint(r.maxHp)}
          />
          <Stat label={m.result.line} value={r.conserveLineHp.toLocaleString('ko-KR')} unit="HP" />
          <Stat
            label={m.result.finishLineHp}
            value={r.finishLineHp.toLocaleString('ko-KR')}
            unit="HP"
          />
        </StatRow>
        <div class="stamina-flags">
          <span>{m.result.spurt}</span>
          <span class="uma-strong" data-testid="stamina-spurt">
            {spurt}
          </span>
          <span class="stamina-row">
            {m.result.duel}
            <HelpIcon label={m.result.duel}>
              {m.result.duelHelp(r.staminaDuel.coefficient, r.staminaDuel.speedBonus)}
            </HelpIcon>
          </span>
          <span class="uma-strong">{flag(r.staminaDuel.eligible, r.staminaDuel.rate)}</span>
          <span class="stamina-row">
            {m.result.full}
            <HelpIcon label={m.result.full}>{m.result.fullHelp}</HelpIcon>
          </span>
          <span class="uma-strong">{flag(r.fullSpurt.eligible, r.fullSpurt.rate)}</span>
        </div>
        <div class="stamina-row stamina-row--spread">
          <span class="stamina-row">
            <Switch
              checked={form.mode === 'extreme'}
              label={m.random.extreme}
              onChange={(on) => save((f) => ({ ...f, mode: on ? 'extreme' : 'normal' }))}
            />
            <HelpIcon label={m.random.extreme}>{m.random.extremeHelp}</HelpIcon>
          </span>
          <span class="stamina-row uma-muted">
            {m.result.source}
            <HelpIcon label={m.result.source}>{m.result.sourceHelp}</HelpIcon>
          </span>
        </div>
        {(r.wastedRecoveryHp > 0 || form.positionKeep === 'expected') && (
          <span class="uma-muted">
            {[
              r.wastedRecoveryHp > 0 ? m.result.wasted(r.wastedRecoveryHp) : null,
              form.positionKeep === 'expected'
                ? m.result.pk(r.positionAdjustments, r.secureLeads)
                : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
      </div>
    </Panel>
  );
}
