/** 육성 시작·덱 고치기 창의 육성 목적과 출주표. 추천(TRN-13·15)이 읽는다 */
import {
  type AptitudeEdits,
  type RunAptitudes,
  lastEntries,
  raceTable,
  withEntry,
  type RaceAptitudes,
  type RaceEntry,
  type TrainingPurpose,
  type TurnRaces,
} from '@uma/domain/training';
import { GRADE_LABELS } from '@uma/domain/grades';
import { distanceType } from '@uma/domain/race';
import type { Race } from '@uma/schema/data';
import { Button, Chip, ChipGroup, Collapsible, HelpIcon, Select } from '@uma/ui';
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

const raceText = (r: Race) =>
  m.plan.race(
    r.nameKo,
    r.grade,
    m.plan.terrain[r.terrain],
    m.plan.distance[distanceType(r.distance)],
  );

function TurnRow({ row, onPick }: { row: TurnRaces; onPick: (raceId: string | null) => void }) {
  const { turn, picked } = row;
  const known = row.races.some((r) => r.id === picked);
  return (
    <li class="training-entry">
      <span class={picked ? undefined : 'uma-muted'}>{turnLabel(turn)}</span>
      <Select
        label={m.plan.pick(turnLabel(turn)!)}
        value={picked ?? ''}
        onChange={(v) => onPick(v || null)}
        options={[
          { value: '', label: '—' },
          ...row.races.map((r) => ({ value: r.id, label: raceText(r) })),
          // 자료에 없는 레이스는 지우지 않고 그대로 둔다
          ...(picked && !known ? [{ value: picked, label: m.plan.unknownRace }] : []),
        ]}
      />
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
  aptitudes,
  entries,
  onChange,
}: {
  trainee: string | null;
  /** 이번 육성의 적성. 모르면 null(거르지 않는다) */
  aptitudes: RaceAptitudes | null;
  entries: readonly RaceEntry[];
  onChange: (entries: RaceEntry[]) => void;
}) {
  return (
    <Collapsible title={m.plan.entries(entries.length)}>
      <EntriesEditor
        trainee={trainee}
        aptitudes={aptitudes}
        entries={entries}
        onChange={onChange}
      />
    </Collapsible>
  );
}

function EntriesEditor({
  trainee,
  aptitudes,
  entries,
  onChange,
}: Parameters<typeof EntriesField>[0]) {
  const [anyAptitude, setAnyAptitude] = useState(false);
  const [minor, setMinor] = useState(false);
  const rows = useMemo(
    () => raceTable(races.value, entries, { aptitudes: anyAptitude ? null : aptitudes, minor }),
    [races.value, entries, aptitudes, anyAptitude, minor],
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
  return (
    <div class="training-entries">
      <div class="training-bar">
        <ChipGroup label={m.plan.filter}>
          {aptitudes && (
            <Chip selected={anyAptitude} onClick={() => setAnyAptitude(!anyAptitude)}>
              {m.plan.anyAptitude}
            </Chip>
          )}
          <Chip selected={minor} onClick={() => setMinor(!minor)}>
            {m.plan.minor}
          </Chip>
        </ChipGroup>
        <HelpIcon label={m.plan.helpLabel}>{m.plan.help}</HelpIcon>
        {past && (
          <Button size="sm" onClick={() => onChange(past)}>
            {m.plan.loadPast}
          </Button>
        )}
        {entries.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            {m.deck.clear}
          </Button>
        )}
      </div>
      {rows.length ? (
        <ul class="training-entries__list" aria-label={m.plan.entries(entries.length)}>
          {rows.map((row) => (
            <TurnRow
              key={row.turn}
              row={row}
              onPick={(raceId) => onChange(withEntry(entries, row.turn, raceId))}
            />
          ))}
        </ul>
      ) : (
        <span class="uma-muted">{m.plan.noRaces}</span>
      )}
    </div>
  );
}
