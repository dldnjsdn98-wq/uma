import { useSignal } from '@preact/signals';
import { useId, useState } from 'preact/hooks';
import type { Competition } from '@uma/schema/data';
import { Badge, Button, Collapsible, Field, Segmented, Select, Switch } from '@uma/ui';
import { CustomRaceForm } from './CustomRaceForm.tsx';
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
function raceSummary(race: ActiveRace): string {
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

/** 대회 요약 줄의 배지(예상·종료·디버프 금지) */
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
    </>
  );
}

/**
 * 판정에 쓰는 코스 조건과 배지 한 줄. 금지 스킬 이름은 떠 있는 설명 대신 줄 아래에 적는다
 * (D63: 이 줄에서는 폰 폭에 따라 설명 상자가 화면 밖으로 잘린다)
 */
function RaceSummary({ race, today }: { race: ActiveRace; today: string }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const { banned } = race.context.rules;
  return (
    <div class="skills-row" data-testid="race-summary">
      <span>{raceSummary(race)}</span>
      <RaceBadges race={race} today={today} />
      {banned.length > 0 && (
        <>
          <Button
            size="sm"
            iconEnd={open ? 'chevron-up' : 'chevron-down'}
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
          >
            {m.race.banned(banned.length)}
          </Button>
          <p id={listId} class="skills-line" hidden={!open}>
            {banned.join(', ')}
          </p>
        </>
      )}
    </div>
  );
}

/** 대회 메모(일정의 근거 등) */
function RaceNote({ race }: { race: ActiveRace }) {
  const note = race.competition?.note;
  return note ? <p class="skills-line uma-muted">{note}</p> : null;
}

export function RacePanel({ prefs, competitions, race, today, onChange }: RacePanelProps) {
  const bannedDraft = useSignal<string | null>(null);
  // 현재 목표(T06)가 있으면 목표의 대회·각질로 판정한다. 목표 이름·각질과 바꾸기는 상단 목표 칩에
  // 있으므로 요약 줄만 보인다(UIUX #15: 중복 줄 정리)
  if (race.goal)
    return (
      <div class="skills-race">
        <RaceSummary race={race} today={today} />
        <RaceNote race={race} />
      </div>
    );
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
  // 고르는 칸은 접어 두고 지금 고른 대회와 각질만 한 줄로 보인다(T30: 첫 화면은 목록의 자리다)
  // 이름이 같은 대회가 해마다 있어 고르는 칸의 글(날짜 포함)을 그대로 쓴다
  const picked = options.find((o) => o.value === (prefs.raceId ?? AUTO));
  const chosen = prefs.useCustom ? m.race.custom : picked?.label;
  return (
    <div class="skills-race">
      <Collapsible look="row" plain title={chosen ?? m.race.label} value={m.paces[prefs.pace]}>
        <div class="skills-stack">
          <RaceNote race={race} />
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
          <Collapsible title={m.race.custom} defaultOpen={prefs.useCustom}>
            <div class="skills-stack">
              <Switch
                checked={prefs.useCustom}
                onChange={(useCustom) => onChange({ useCustom })}
                label={m.race.useCustom}
              />
              <CustomRaceForm
                custom={prefs.custom}
                bannedDraft={bannedDraft}
                onChange={setCustom}
              />
            </div>
          </Collapsible>
        </div>
      </Collapsible>
      <RaceSummary race={race} today={today} />
    </div>
  );
}
