import type { Signal } from '@preact/signals';
import { Field, Input, Select } from '@uma/ui';
import { m } from './messages.ts';
import type { CustomRace } from './store.ts';

function NumberField({
  label,
  value,
  min,
  max,
  options,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  options?: Record<number, string>;
  onChange: (v: number) => void;
}) {
  if (options) {
    const opts = [
      ...(min === 0 ? [{ value: '0', label: m.race.unknown }] : []),
      ...Object.entries(options)
        .filter(([k]) => Number(k) <= max)
        .map(([k, v]) => ({ value: k, label: v })),
    ];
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
  return (
    <Field label={label}>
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
            if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
      )}
    </Field>
  );
}

export interface CustomRaceFormProps {
  custom: CustomRace;
  /** 저장하기 전의 금지 목록 입력. 이 칸이 사라져도 남도록 RacePanel이 갖는다 */
  bannedDraft: Signal<string | null>;
  onChange: (patch: Partial<CustomRace>) => void;
}

/** 직접 입력 대회의 조건 칸 */
export function CustomRaceForm({ custom, bannedDraft, onChange }: CustomRaceFormProps) {
  return (
    <div class="skills-custom">
      <NumberField
        label={m.race.ground}
        value={custom.ground}
        min={1}
        max={2}
        options={m.grounds}
        onChange={(ground) => onChange({ ground })}
      />
      <NumberField
        label={m.race.distance}
        value={custom.distance}
        min={100}
        max={4000}
        onChange={(distance) => onChange({ distance })}
      />
      <NumberField
        label={m.race.track}
        value={custom.trackId}
        min={0}
        max={99999}
        onChange={(trackId) => onChange({ trackId })}
      />
      <NumberField
        label={m.race.turn}
        value={custom.turn}
        min={0}
        max={3}
        options={m.turns}
        onChange={(turn) => onChange({ turn })}
      />
      <NumberField
        label={m.race.season}
        value={custom.season}
        min={0}
        max={4}
        options={m.seasons}
        onChange={(season) => onChange({ season })}
      />
      <NumberField
        label={m.race.weather}
        value={custom.weather}
        min={0}
        max={4}
        options={m.weathers}
        onChange={(weather) => onChange({ weather })}
      />
      <NumberField
        label={m.race.condition}
        value={custom.condition}
        min={0}
        max={4}
        options={m.conditions}
        onChange={(condition) => onChange({ condition })}
      />
      <div class="skills-custom__wide">
        <Field label={m.race.bannedList}>
          {(id) => (
            <textarea
              id={id}
              class="uma-input"
              rows={3}
              value={bannedDraft.value ?? custom.banned.join('\n')}
              onInput={(e) => (bannedDraft.value = (e.target as HTMLTextAreaElement).value)}
              onBlur={() => {
                if (bannedDraft.value === null) return;
                const banned = bannedDraft.value
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean);
                bannedDraft.value = null;
                onChange({ banned });
              }}
            />
          )}
        </Field>
      </div>
    </div>
  );
}
