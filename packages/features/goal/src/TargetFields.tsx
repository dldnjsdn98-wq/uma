import { useMemo } from 'preact/hooks';
import type { GoalTarget } from '@uma/schema/goal';
import { coursesByTrack } from '@uma/data';
import { Field, Input, Picker, Select, type PickerOption } from '@uma/ui';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import { competitionStart, raceSeason, sortedCompetitions, sortedRaces } from './model.ts';

type TargetOf<K extends GoalTarget['kind']> = Extract<GoalTarget, { kind: K }>;
interface FieldsProps<K extends GoalTarget['kind']> {
  target: TargetOf<K>;
  patch: (p: Partial<TargetOf<K>>) => void;
  base: BaseData;
}

const selectOpts = (labels: Record<number, string>, max: number, unknown = true) => [
  ...(unknown ? [{ value: '0', label: m.editor.unknown }] : []),
  ...Object.entries(labels)
    .filter(([k]) => Number(k) <= max)
    .map(([k, v]) => ({ value: k, label: v })),
];

/** 코스 데이터가 있는 경기장과 경기장별 코스 */
function trackChoices(base: BaseData) {
  const tracks = coursesByTrack(base.courses);
  const trackOpts = base.courses.tracks
    .filter((t) => tracks.has(t.trackId))
    .map((t) => ({ value: t.trackId, label: t.name }));
  return { tracks, trackOpts };
}

/** 대회 목표 */
export function CompetitionFields({ target, patch, base }: FieldsProps<'competition'>) {
  return (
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
  );
}

/** 레이스 목표: 이름으로 고르거나 경기장·코스를 직접 고른다 */
export function RaceFields({ target, patch, base }: FieldsProps<'race'>) {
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
  const { tracks, trackOpts } = trackChoices(base);
  const raceTrack = base.courses.items.find((c) => c.courseKey === target.courseKey)?.trackId ?? '';
  return (
    <>
      {base.races.length > 0 && (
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
      <div class="goal-grid">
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
        <ConditionSelects target={target} patch={patch} />
      </div>
    </>
  );
}

/** 직접 입력 목표 */
export function CustomFields({
  target,
  patch,
  base,
  bannedText,
  onBannedText,
}: FieldsProps<'custom'> & { bannedText: string; onBannedText: (v: string) => void }) {
  const { trackOpts } = trackChoices(base);
  return (
    <div class="goal-grid">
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
      <ConditionSelects target={target} patch={patch} />
      <div class="goal-grid__wide">
        <Field label={m.editor.banned}>
          {(id) => (
            <textarea
              id={id}
              class="uma-input"
              rows={3}
              value={bannedText}
              onInput={(e) => onBannedText((e.target as HTMLTextAreaElement).value)}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

/** 계절·날씨·마장 상태(레이스·직접 입력 공통) */
function ConditionSelects({
  target,
  patch,
}: {
  target: Pick<TargetOf<'race'>, 'season' | 'weather' | 'condition'>;
  patch: (p: Partial<Pick<TargetOf<'race'>, 'season' | 'weather' | 'condition'>>) => void;
}) {
  return (
    <>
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
    </>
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
