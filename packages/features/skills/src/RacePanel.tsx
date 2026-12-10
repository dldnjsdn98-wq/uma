import { useSignal } from '@preact/signals';
import type { Competition } from '@uma/schema/data';
import { navigate } from '@uma/runtime';
import {
  Badge,
  Button,
  Collapsible,
  Field,
  HelpIcon,
  Input,
  Segmented,
  Select,
  Switch,
} from '@uma/ui';
import { m } from './messages.ts';
import { competitionStart, isEnded, sortedCompetitions, type ActiveRace } from './model.ts';
import { customRaceSchema, type CustomRace, type SkillPrefs } from './store.ts';

export interface RacePanelProps {
  prefs: SkillPrefs;
  competitions: readonly Competition[];
  race: ActiveRace;
  today: string;
  onChange: (patch: Partial<SkillPrefs>) => void;
}

const AUTO = '';

/** 대회 요약 한 줄: "한신 잔디 2200m, 우회전, 여름" */
export function raceSummary(race: ActiveRace): string {
  const c = race.context;
  const parts = [
    race.competition
      ? race.competition.trackName
      : (race.goal?.trackName ?? (race.goal ? '' : m.race.customName)),
    `${m.grounds[c.ground] ?? ''} ${c.distance}m`.trim(),
    c.turn ? m.turns[c.turn] : null,
    c.season ? m.seasons[c.season] : null,
    c.weather ? m.weathers[c.weather] : null,
    c.condition ? m.conditions[c.condition] : null,
  ];
  return parts.filter(Boolean).join(', ');
}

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

/** 대회 요약 줄의 배지(예상·종료·금지) */
function RaceBadges({ race, today }: { race: ActiveRace; today: string }) {
  const comp = race.competition;
  const rules = race.context.rules;
  return (
    <>
      {comp?.status === 'estimated' && (
        <Badge tone="warn" icon="warning">
          {m.race.estimated}
        </Badge>
      )}
      {comp && isEnded(comp, today) && <Badge>{m.race.ended}</Badge>}
      {rules.banDebuffs && (
        <Badge tone="danger" icon="error">
          {m.race.debuffBan}
        </Badge>
      )}
      {rules.banned.length > 0 && (
        <Badge title={rules.banned.join(', ')}>{m.race.banned(rules.banned.length)}</Badge>
      )}
      {comp?.note && <HelpIcon label={comp.name}>{comp.note}</HelpIcon>}
    </>
  );
}

/** 현재 목표(T06)가 있으면: 목표의 대회·각질로 판정하고, 바꾸기는 목표 화면에서 */
function GoalRace({ race, today }: { race: ActiveRace; today: string }) {
  return (
    <div class="skills-row skills-row--spread">
      <div class="skills-row" data-testid="race-summary">
        <Badge tone="accent" icon="target">
          {race.goal!.name}
        </Badge>
        <span>{raceSummary(race)}</span>
        <span>{m.paces[race.pace]}</span>
        <RaceBadges race={race} today={today} />
      </div>
      <Button variant="ghost" size="sm" icon="target" onClick={() => navigate('/goal')}>
        {m.race.changeGoal}
      </Button>
    </div>
  );
}

export function RacePanel({ prefs, competitions, race, today, onChange }: RacePanelProps) {
  const bannedDraft = useSignal<string | null>(null);
  if (race.goal) return <GoalRace race={race} today={today} />;
  const comp = race.competition;
  const options = [
    { value: AUTO, label: m.race.auto(comp && !prefs.raceId ? comp.name : '') },
    ...sortedCompetitions(competitions).map((c) => ({
      value: c.id,
      label: `${c.name} (${competitionStart(c)})`,
    })),
  ];
  const setCustom = (patch: Partial<CustomRace>) => {
    const next = customRaceSchema.safeParse({ ...prefs.custom, ...patch });
    if (next.success) onChange({ custom: next.data, useCustom: true });
  };
  return (
    <div class="skills-stack">
      <div class="skills-row">
        <div class="skills-grow">
          <Field label={m.race.label} help={m.race.help}>
            {(id) => (
              <Select
                id={id}
                value={prefs.raceId ?? AUTO}
                options={options}
                disabled={prefs.useCustom}
                onChange={(v) => onChange({ raceId: v || null })}
              />
            )}
          </Field>
        </div>
        <Segmented<SkillPrefs['pace']>
          label={m.race.pace}
          value={prefs.pace}
          onChange={(pace) => onChange({ pace })}
          items={(['escape', '1', '2', '3', '4'] as const).map((v) => ({
            value: v,
            label: m.paces[v],
          }))}
        />
      </div>
      <div class="skills-row" data-testid="race-summary">
        <span>{raceSummary(race)}</span>
        <RaceBadges race={race} today={today} />
      </div>
      <Collapsible title={m.race.custom} defaultOpen={prefs.useCustom}>
        <div class="skills-stack">
          <Switch
            checked={prefs.useCustom}
            onChange={(useCustom) => onChange({ useCustom })}
            label={m.race.useCustom}
          />
          <div class="skills-custom">
            <NumberField
              label={m.race.ground}
              value={prefs.custom.ground}
              min={1}
              max={2}
              options={m.grounds}
              onChange={(ground) => setCustom({ ground })}
            />
            <NumberField
              label={m.race.distance}
              value={prefs.custom.distance}
              min={100}
              max={4000}
              onChange={(distance) => setCustom({ distance })}
            />
            <NumberField
              label={m.race.track}
              value={prefs.custom.trackId}
              min={0}
              max={99999}
              onChange={(trackId) => setCustom({ trackId })}
            />
            <NumberField
              label={m.race.turn}
              value={prefs.custom.turn}
              min={0}
              max={3}
              options={m.turns}
              onChange={(turn) => setCustom({ turn })}
            />
            <NumberField
              label={m.race.season}
              value={prefs.custom.season}
              min={0}
              max={4}
              options={m.seasons}
              onChange={(season) => setCustom({ season })}
            />
            <NumberField
              label={m.race.weather}
              value={prefs.custom.weather}
              min={0}
              max={4}
              options={m.weathers}
              onChange={(weather) => setCustom({ weather })}
            />
            <NumberField
              label={m.race.condition}
              value={prefs.custom.condition}
              min={0}
              max={4}
              options={m.conditions}
              onChange={(condition) => setCustom({ condition })}
            />
            <div class="skills-custom__wide">
              <Field label={m.race.bannedList}>
                {(id) => (
                  <textarea
                    id={id}
                    class="uma-input"
                    rows={3}
                    value={bannedDraft.value ?? prefs.custom.banned.join('\n')}
                    onInput={(e) => (bannedDraft.value = (e.target as HTMLTextAreaElement).value)}
                    onBlur={() => {
                      if (bannedDraft.value === null) return;
                      const banned = bannedDraft.value
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      bannedDraft.value = null;
                      setCustom({ banned });
                    }}
                  />
                )}
              </Field>
            </div>
          </div>
        </div>
      </Collapsible>
    </div>
  );
}
