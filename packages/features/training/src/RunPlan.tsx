/** 육성 시작·덱 고치기 창의 육성 목적과 출주표. 추천(TRN-13·15)이 읽는다 */
import {
  type AptitudeEdits,
  type RunAptitudes,
  fillEntries,
  lastEntries,
  longStreaks,
  raceTable,
  sameEntries,
  withEntry,
  type RaceAptitudes,
  type RaceEntry,
  type TrainingPurpose,
  type TurnRaces,
} from '@uma/domain/training';
import { raceAllowed } from '@uma/domain/training-advice';
import { GRADE_LABELS } from '@uma/domain/grades';
import { distanceType } from '@uma/domain/race';
import { Button, Checkbox, Chip, ChipGroup, Collapsible, HelpIcon, Select } from '@uma/ui';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { races } from './data.ts';
import { m } from './messages.ts';
import { turnLabel } from './model.ts';
import { activeId, records } from './state.ts';

const PURPOSES: readonly TrainingPurpose[] = ['main', 'factor'];

/** 본육성·인자작. 고른 것을 다시 누르면 정하지 않은 것이 된다 */
export function PurposePick({
  value,
  onChange,
}: {
  value: TrainingPurpose | null;
  onChange: (p: TrainingPurpose | null) => void;
}) {
  return (
    <div class="training-deck__group">
      <strong>{m.plan.purpose}</strong>
      <ChipGroup label={m.plan.purpose}>
        {PURPOSES.map((p) => (
          <Chip key={p} selected={value === p} onClick={() => onChange(value === p ? null : p)}>
            {m.plan.purposes[p]}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}

/** 한 턴의 레이스들. 누르면 들어가고 다시 누르면 빠진다. 다른 것을 누르면 바뀐다 */
function TurnRow({ row, onPick }: { row: TurnRaces; onPick: (raceId: string | null) => void }) {
  const label = turnLabel(row.turn)!;
  const item = (id: string, text: ComponentChildren) => (
    <Checkbox
      key={id}
      checked={row.picked === id}
      onChange={(on) => onPick(on ? id : null)}
      label={text}
    />
  );
  return (
    <li class="training-entry">
      <span class="training-entry__turn uma-muted" aria-hidden="true">
        {label.slice(label.indexOf(' ') + 1)}
      </span>
      <div class="training-entry__races" role="group" aria-label={label}>
        {row.races.map((r) =>
          item(
            r.id,
            <>
              <span class={row.picked === r.id ? 'uma-body uma-strong' : 'uma-body'}>
                {r.grade} {r.nameKo}
              </span>{' '}
              <span class="training-entry__course uma-caption uma-muted">
                {m.plan.raceCourse(
                  m.plan.terrain[r.terrain],
                  m.plan.distance[distanceType(r.distance)],
                )}
              </span>
            </>,
          ),
        )}
        {/* 자료에 없는 레이스는 지우지 않고 그대로 둔다 */}
        {row.unknown.map((id) => item(id, m.plan.unknownRace))}
      </div>
    </li>
  );
}

/** 레이스를 고르는 데 쓰는 적성 */
const RACE_KEYS = ['turf', 'dirt', 'short', 'mile', 'middle', 'long'] as const;
const GRADES = GRADE_LABELS.flatMap((label, i) =>
  i ? [{ value: String(i), label }] : [],
).reverse();

/** 접힌 한 줄('적성')에서 연다. 계산한 값은 맨 위 선택지에, 고친 값은 등급만 보인다 */
export function AptitudeField({
  auto,
  edits,
  onChange,
}: {
  /** 고친 것을 빼고 계산한 것 */
  auto: RunAptitudes;
  edits: AptitudeEdits;
  onChange: (edits: AptitudeEdits) => void;
}) {
  const t = m.aptitude;
  const set = (key: (typeof RACE_KEYS)[number], value: string) => {
    const { [key]: _, ...rest } = edits;
    onChange(value ? { ...rest, [key]: Number(value) } : rest);
  };
  return (
    <Collapsible title={t.title(Object.keys(edits).length)}>
      <div class="training-entries">
        <HelpIcon label={t.title(0)}>{t.help}</HelpIcon>
        <ul class="training-aptitudes" aria-label={t.title(0)}>
          {RACE_KEYS.map((k) => {
            const from = auto.from[k];
            return (
              <li key={k} class="training-aptitude">
                <span class={edits[k] ? undefined : 'uma-muted'}>{t.names[k]}</span>
                <Select
                  label={t.names[k]}
                  value={edits[k] ? String(edits[k]) : ''}
                  onChange={(v) => set(k, v)}
                  options={[
                    {
                      value: '',
                      label: t.auto(
                        GRADE_LABELS[auto.values[k]]!,
                        from === 'edited' ? 'card' : from,
                      ),
                    },
                    ...GRADES.map((g) => ({ ...g, label: m.aptitude.edited(g.label) })),
                  ]}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </Collapsible>
  );
}

/** 접힌 한 줄('출주표 12개')에서 연다 */
export function EntriesField({
  trainee,
  scenario,
  aptitudes,
  entries,
  onChange,
}: {
  trainee: string | null;
  /** 시나리오 id. 레이스를 고를 수 없는 턴을 가린다 */
  scenario: string | null;
  /** 이번 육성의 적성. 모르면 null(거르지 않는다) */
  aptitudes: RaceAptitudes | null;
  entries: readonly RaceEntry[];
  onChange: (entries: readonly RaceEntry[]) => void;
}) {
  return (
    <Collapsible title={m.plan.entries(entries.length)}>
      <EntriesEditor
        trainee={trainee}
        scenario={scenario}
        aptitudes={aptitudes}
        entries={entries}
        onChange={onChange}
      />
    </Collapsible>
  );
}

const RACE_GRADES = ['G1', 'G2', 'G3'] as const;
const TERRAINS = ['turf', 'dirt'] as const;
const DISTANCES = ['short', 'mile', 'middle', 'long'] as const;
interface Filter {
  anyAptitude: boolean;
  minor: boolean;
  grades: readonly (typeof RACE_GRADES)[number][];
  terrains: readonly (typeof TERRAINS)[number][];
  distances: readonly (typeof DISTANCES)[number][];
}
const NO_FILTER: Filter = {
  anyAptitude: false,
  minor: false,
  grades: [],
  terrains: [],
  distances: [],
};
const flip = <T,>(list: readonly T[], x: T): T[] =>
  list.includes(x) ? list.filter((y) => y !== x) : [...list, x];

function FilterChips({
  value: f,
  aptitudes,
  onChange,
}: {
  value: Filter;
  aptitudes: boolean;
  onChange: (f: Filter) => void;
}) {
  return (
    <>
      <ChipGroup label={m.plan.filter}>
        {aptitudes && (
          <Chip
            selected={f.anyAptitude}
            onClick={() => onChange({ ...f, anyAptitude: !f.anyAptitude })}
          >
            {m.plan.anyAptitude}
          </Chip>
        )}
        {RACE_GRADES.map((g) => (
          <Chip
            key={g}
            selected={f.grades.includes(g)}
            onClick={() => onChange({ ...f, grades: flip(f.grades, g) })}
          >
            {g}
          </Chip>
        ))}
        <Chip selected={f.minor} onClick={() => onChange({ ...f, minor: !f.minor })}>
          {m.plan.minor}
        </Chip>
      </ChipGroup>
      <ChipGroup label={m.plan.course}>
        {TERRAINS.map((t) => (
          <Chip
            key={t}
            selected={f.terrains.includes(t)}
            onClick={() => onChange({ ...f, terrains: flip(f.terrains, t) })}
          >
            {m.plan.terrain[t]}
          </Chip>
        ))}
        {DISTANCES.map((d) => (
          <Chip
            key={d}
            selected={f.distances.includes(d)}
            onClick={() => onChange({ ...f, distances: flip(f.distances, d) })}
          >
            {m.plan.distance[d]}
          </Chip>
        ))}
      </ChipGroup>
    </>
  );
}

const yearOf = (turn: number) => Math.floor((turn - 1) / 24);

function EntriesEditor({
  trainee,
  scenario,
  aptitudes,
  entries,
  onChange,
}: Parameters<typeof EntriesField>[0]) {
  const [filter, setFilter] = useState(NO_FILTER);
  /** 고른 적이 있는 것. 빼도 거르기를 바꾸기 전까지는 줄을 남겨, 누른 자리가 움직이거나 다시 고를 수 없게 되지 않게 한다 */
  const [keep, setKeep] = useState<readonly RaceEntry[]>([]);
  const [bulk, setBulk] = useState<{
    before: readonly RaceEntry[];
    after: readonly RaceEntry[];
    text: string;
  } | null>(null);
  /** 한 번에 바꾼 것. 그 뒤에 고르면 되돌리기는 사라진다 */
  const done = bulk?.after === entries ? bulk : null;
  const shown = { ...filter, aptitudes: filter.anyAptitude ? null : aptitudes };
  const rows = useMemo(
    () => raceTable(races.value, entries, { ...shown, keep }),
    [races.value, entries, aptitudes, filter, keep],
  );
  const past = useMemo(
    () =>
      lastEntries(
        records.value
          .filter((r) => r.id !== activeId.value)
          .map((r) => ({ createdAt: r.createdAt, trainee: r.summary.trainee, log: r.log })),
        trainee,
      ),
    [records.value, activeId.value, trainee],
  );
  const change = (after: RaceEntry[], text: string) => {
    // 바뀐 것이 없으면 알리기만 한다: 앞의 것을 되돌릴 수 있게 두고, 고친 것으로도 치지 않는다
    if (sameEntries(after, entries))
      return setBulk({ before: entries, ...done, after: entries, text });
    setBulk({ before: entries, after, text });
    onChange(after);
  };
  const pick = (turn: number, raceId: string | null) => {
    setKeep((k) => [...k, ...entries.filter((e) => e.turn === turn)]);
    onChange(withEntry(entries, turn, raceId));
  };
  const fill = () => {
    // 뺀 뒤 남겨 둔 줄은 넣을 것이 아니다
    const {
      entries: after,
      added,
      left,
    } = fillEntries(raceTable(races.value, entries, shown), entries, (turn) =>
      raceAllowed(scenario, turn),
    );
    change(after, m.plan.filled(added, left));
  };
  const streaks = longStreaks(entries);
  const years = [...new Set(rows.map((x) => yearOf(x.turn)))];
  return (
    <div class="training-entries">
      <FilterChips
        value={filter}
        aptitudes={!!aptitudes}
        onChange={(f) => {
          setFilter(f);
          setKeep([]);
        }}
      />
      <div class="training-bar">
        <Button size="sm" disabled={!rows.length} onClick={fill}>
          {m.plan.fill}
        </Button>
        {past && (
          <Button size="sm" onClick={() => change(past, m.plan.loaded(past.length))}>
            {m.plan.loadPast}
          </Button>
        )}
        {entries.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => change([], m.plan.cleared)}>
            {m.deck.clear}
          </Button>
        )}
        <HelpIcon label={m.plan.helpLabel}>{m.plan.help}</HelpIcon>
      </div>
      <div class="training-entries__now">
        <span role="status">{done?.text ?? m.plan.picked(entries.length)}</span>
        {done && done.before !== entries && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setBulk(null);
              onChange(done.before);
            }}
          >
            {m.match.undo}
          </Button>
        )}
      </div>
      <div role="status">
        {streaks.length > 0 && (
          <>
            {streaks.map((x) => m.plan.inRow(turnLabel(x.from)!, x.count)).join('. ')}{' '}
            <HelpIcon label={m.plan.inRowHelp}>{m.plan.inRowHelp}</HelpIcon>
          </>
        )}
      </div>
      {years.map((y) => (
        <section key={y} class="training-entries" aria-label={m.years[y]}>
          <h3 class="uma-heading">{m.years[y]}</h3>
          <ul class="training-races">
            {rows
              .filter((x) => yearOf(x.turn) === y)
              .map((row) => (
                <TurnRow key={row.turn} row={row} onPick={(id) => pick(row.turn, id)} />
              ))}
          </ul>
        </section>
      ))}
      {!rows.length && <span class="uma-muted">{m.plan.noRaces}</span>}
    </div>
  );
}
