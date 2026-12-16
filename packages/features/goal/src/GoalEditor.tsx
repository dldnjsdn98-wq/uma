import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { Goal, GoalPace, GoalTarget } from '@uma/schema/goal';
import { GoalTarget as GoalTargetSchema } from '@uma/schema/goal';
import { coursesByTrack } from '@uma/data';
import {
  Button,
  Collapsible,
  Dialog,
  Field,
  Input,
  Picker,
  Segmented,
  Select,
  toast,
  type PickerOption,
} from '@uma/ui';
import { editGoal, saveNewGoal, targetName } from './actions.ts';
import { RunnerPicker } from './RunnerPicker.tsx';
import type { RunnerFitTarget } from '@uma/domain/goal';
import { guideRunnerIds } from './data.ts';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import {
  competitionStart,
  defaultCompetition,
  raceSeason,
  sortedCompetitions,
  sortedRaces,
  targetRace,
} from './model.ts';

type Kind = GoalTarget['kind'];
const PACES = ['escape', '1', '2', '3', '4'] as const;

export interface GoalEditorProps {
  open: boolean;
  /** 고칠 목표. null이면 새 목표 */
  goal: Goal | null;
  base: BaseData;
  today: string;
  onClose: () => void;
}

const selectOpts = (labels: Record<number, string>, max: number, unknown = true) => [
  ...(unknown ? [{ value: '0', label: m.editor.unknown }] : []),
  ...Object.entries(labels)
    .filter(([k]) => Number(k) <= max)
    .map(([k, v]) => ({ value: k, label: v })),
];

function initialTarget(kind: Kind, base: BaseData, today: string): GoalTarget {
  if (kind === 'competition')
    return {
      kind,
      competitionId:
        defaultCompetition(base.competitions, today)?.id ?? base.competitions[0]?.id ?? '',
    };
  const first = base.courses.items.find((c) => c.trackId === '10009') ?? base.courses.items[0];
  if (kind === 'race')
    return { kind, courseKey: first?.courseKey ?? '10906', season: 0, weather: 0, condition: 0 };
  return {
    kind,
    ground: 1,
    distance: 2000,
    trackId: 0,
    turn: 0,
    season: 0,
    weather: 0,
    condition: 0,
    banned: [],
  };
}

/** 목표 만들기·고치기(선택기 대화상자) */
export function GoalEditor({ open, goal, base, today, onClose }: GoalEditorProps) {
  const [target, setTarget] = useState<GoalTarget>(
    () => goal?.target ?? initialTarget('competition', base, today),
  );
  const [pace, setPace] = useState<GoalPace>(goal?.pace ?? '2');
  const [name, setName] = useState(goal?.name ?? '');
  const [valuator, setValuator] = useState<Goal['valuator']>(goal?.valuator ?? 'auto');
  const [runner, setRunner] = useState<string | null>(goal?.runnerCardId ?? null);
  const [bannedText, setBannedText] = useState(
    goal?.target.kind === 'custom' ? goal.target.banned.join('\n') : '',
  );
  const [autoName, setAutoName] = useState('');
  const [saving, setSaving] = useState(false);

  // 열 때(또는 고칠 목표가 바뀔 때)만 입력을 초기화한다. 그리기 전에 해야 사용자가 먼저 고른 값을
  // 늦게 도는 초기화가 덮지 않는다. 열려 있는 동안 같은 목표 객체가 새로 만들어져도 입력은 그대로 둔다.
  const openKey = open ? (goal?.id ?? '') : null;
  useLayoutEffect(() => {
    if (openKey === null) return;
    setTarget(goal?.target ?? initialTarget('competition', base, today));
    setPace(goal?.pace ?? '2');
    setName(goal?.name ?? '');
    setValuator(goal?.valuator ?? 'auto');
    setRunner(goal?.runnerCardId ?? null);
    setBannedText(goal?.target.kind === 'custom' ? goal.target.banned.join('\n') : '');
  }, [openKey]);

  useEffect(() => {
    let alive = true;
    void targetName(target).then(
      (t) => alive && setAutoName(m.editor.defaultName(t, m.paces[pace])),
    );
    return () => {
      alive = false;
    };
  }, [target, pace]);

  // 보유 주자 추천에 쓰는 목표 적성 칸(마장·거리·각질)과 공략 주자
  const [guideRunners, setGuideRunners] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void guideRunnerIds({ target, pace }).then((ids) => alive && setGuideRunners(ids));
    return () => {
      alive = false;
    };
  }, [target, pace]);
  const fit = useMemo<RunnerFitTarget | null>(() => {
    const race = targetRace(target, base);
    return race ? { ...race, pace, guideRunnerIds: guideRunners } : null;
  }, [target, pace, base, guideRunners]);

  const patch = (p: Partial<GoalTarget>) => setTarget((t) => ({ ...t, ...p }) as GoalTarget);
  const raceOpts = useMemo<PickerOption[]>(() => {
    const trackNames = new Map(base.courses.tracks.map((t) => [t.trackId, t.name]));
    return sortedRaces(base.races).map((r) => ({
      value: r.id,
      label: r.nameKo,
      keywords: [r.nameJa],
      description: m.editor.raceInfo({
        grade: r.grade,
        track: trackNames.get(r.trackId) ?? '',
        ground: m.grounds[r.terrain === 'dirt' ? 2 : 1] ?? '',
        distance: r.distance,
        offSchedule: r.schedule.length === 0,
      }),
    }));
  }, [base]);
  const tracks = coursesByTrack(base.courses);
  const trackOpts = base.courses.tracks
    .filter((t) => tracks.has(t.trackId))
    .map((t) => ({ value: t.trackId, label: t.name }));

  const save = async () => {
    const t: GoalTarget =
      target.kind === 'custom'
        ? {
            ...target,
            banned: bannedText
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : target;
    const parsed = GoalTargetSchema.safeParse(t);
    if (!parsed.success) return toast.error(m.saveFailed);
    const finalName = (name.trim() || autoName || m.title).slice(0, 40);
    setSaving(true);
    try {
      if (goal) {
        const changed =
          JSON.stringify(goal.target) !== JSON.stringify(parsed.data) || goal.pace !== pace;
        await editGoal(goal.id, (g) => ({
          ...g,
          name: finalName,
          target: parsed.data,
          pace,
          valuator,
          runnerCardId: runner,
          // 대상·각질이 바뀌면 균형 규칙은 새 프리셋으로
          balance: changed ? null : g.balance,
        }));
      } else {
        await saveNewGoal({ name: finalName, target: parsed.data, pace, runnerCardId: runner });
      }
      toast.success(m.saved);
      onClose();
    } catch {
      toast.error(m.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const raceTrack =
    target.kind === 'race'
      ? (base.courses.items.find((c) => c.courseKey === target.courseKey)?.trackId ?? '')
      : '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={goal ? m.editor.titleEdit : m.editor.titleNew}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {m.editor.cancel}
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>
            {m.editor.save}
          </Button>
        </>
      }
    >
      <div class="goal-stack">
        <Segmented<Kind>
          label={m.editor.kind}
          value={target.kind}
          onChange={(k) => k !== target.kind && setTarget(initialTarget(k, base, today))}
          items={(['competition', 'race', 'custom'] as const).map((k) => ({
            value: k,
            label: m.editor.kinds[k],
          }))}
        />
        {target.kind === 'competition' && (
          <Field label={m.editor.competition}>
            {(id) => (
              <Select
                id={id}
                value={target.competitionId}
                onChange={(competitionId) => patch({ competitionId })}
                options={sortedCompetitions(base.competitions).map((c) => ({
                  value: c.id,
                  label: `${c.name} (${competitionStart(c)})`,
                }))}
              />
            )}
          </Field>
        )}
        {target.kind === 'race' && base.races.length > 0 && (
          <Field label={m.editor.race} help={m.editor.raceHelp}>
            {() => (
              <Picker
                label={m.editor.raceSearch}
                placeholder={m.editor.racePlaceholder}
                options={raceOpts}
                value={target.raceId ?? null}
                onChange={(raceId) => {
                  const r = base.races.find((x) => x.id === raceId);
                  if (r) patch({ raceId, courseKey: r.courseKey, season: raceSeason(r) });
                }}
                mode="popover"
                limit={60}
                emptyText={m.editor.raceEmpty}
              />
            )}
          </Field>
        )}
        {target.kind === 'race' && (
          <div class="goal-grid" key="race">
            <Field label={m.editor.track}>
              {(id) => (
                <Select
                  id={id}
                  value={raceTrack}
                  options={trackOpts}
                  onChange={(trackId) => {
                    const first = tracks.get(trackId)?.[0];
                    // 코스를 직접 바꾸면 고른 레이스는 풀린다
                    if (first) patch({ courseKey: first.courseKey, raceId: undefined });
                  }}
                />
              )}
            </Field>
            <Field label={m.editor.course}>
              {(id) => (
                <Select
                  id={id}
                  value={target.courseKey}
                  options={(tracks.get(raceTrack) ?? []).map((c) => ({
                    value: c.courseKey,
                    label: `${m.grounds[c.terrain] ?? ''} ${c.length}m${m.inout[c.inout] ?? ''}`,
                  }))}
                  onChange={(courseKey) => patch({ courseKey, raceId: undefined })}
                />
              )}
            </Field>
            <NumSelect
              label={m.editor.season}
              value={target.season}
              opts={selectOpts(m.seasons, 4)}
              onChange={(season) => patch({ season })}
            />
            <NumSelect
              label={m.editor.weather}
              value={target.weather}
              opts={selectOpts(m.weathers, 4)}
              onChange={(weather) => patch({ weather })}
            />
            <NumSelect
              label={m.editor.condition}
              value={target.condition}
              opts={selectOpts(m.conditions, 4)}
              onChange={(condition) => patch({ condition })}
            />
          </div>
        )}
        {target.kind === 'custom' && (
          <div class="goal-grid" key="custom">
            <NumSelect
              label={m.editor.ground}
              value={target.ground}
              opts={selectOpts(m.grounds, 2, false)}
              onChange={(ground) => patch({ ground })}
            />
            <Field label={m.editor.distance}>
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={100}
                  max={4000}
                  value={String(target.distance)}
                  onChange={(v) => {
                    const n = Math.round(Number(v));
                    if (Number.isFinite(n)) patch({ distance: Math.min(4000, Math.max(100, n)) });
                  }}
                />
              )}
            </Field>
            <Field label={m.editor.track}>
              {(id) => (
                <Select
                  id={id}
                  value={String(target.trackId)}
                  options={[{ value: '0', label: m.editor.unknown }, ...trackOpts]}
                  onChange={(v) => patch({ trackId: Number(v) })}
                />
              )}
            </Field>
            <NumSelect
              label={m.editor.turn}
              value={target.turn}
              opts={selectOpts(m.turns, 3)}
              onChange={(turn) => patch({ turn })}
            />
            <NumSelect
              label={m.editor.season}
              value={target.season}
              opts={selectOpts(m.seasons, 4)}
              onChange={(season) => patch({ season })}
            />
            <NumSelect
              label={m.editor.weather}
              value={target.weather}
              opts={selectOpts(m.weathers, 4)}
              onChange={(weather) => patch({ weather })}
            />
            <NumSelect
              label={m.editor.condition}
              value={target.condition}
              opts={selectOpts(m.conditions, 4)}
              onChange={(condition) => patch({ condition })}
            />
            <div class="goal-grid__wide">
              <Field label={m.editor.banned}>
                {(id) => (
                  <textarea
                    id={id}
                    class="uma-input"
                    rows={3}
                    value={bannedText}
                    onInput={(e) => setBannedText((e.target as HTMLTextAreaElement).value)}
                  />
                )}
              </Field>
            </div>
          </div>
        )}
        <Segmented<GoalPace>
          label={m.editor.pace}
          value={pace}
          onChange={setPace}
          items={PACES.map((v) => ({ value: v, label: m.paces[v] }))}
        />
        <RunnerPicker value={runner} onChange={setRunner} fit={fit} />
        <Field label={m.editor.name}>
          {(id) => (
            <Input id={id} value={name} placeholder={autoName} maxLength={40} onChange={setName} />
          )}
        </Field>
        <Collapsible title={m.editor.valuator}>
          <Field label={m.editor.valuator} help={m.editor.valuatorHelp}>
            {(id) => (
              <Select<Goal['valuator']>
                id={id}
                value={valuator}
                onChange={setValuator}
                options={(['auto', 'heuristic'] as const).map((v) => ({
                  value: v,
                  label: m.editor.valuators[v],
                }))}
              />
            )}
          </Field>
        </Collapsible>
      </div>
    </Dialog>
  );
}

function NumSelect({
  label,
  value,
  opts,
  onChange,
}: {
  label: string;
  value: number;
  opts: { value: string; label: string }[];
  onChange: (v: number) => void;
}) {
  return (
    <Field label={label}>
      {(id) => (
        <Select
          id={id}
          value={String(value)}
          options={opts}
          onChange={(v) => onChange(Number(v))}
        />
      )}
    </Field>
  );
}
