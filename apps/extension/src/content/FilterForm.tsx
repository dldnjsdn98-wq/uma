import { useEffect, useState } from 'preact/hooks';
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
import {
  BLUE_FACTORS,
  DEFAULT_SETTINGS,
  LIMITS,
  RED_FACTORS,
  type ColorCondition,
  type FilterSettings,
} from '../engine/index.ts';
import { msg } from './messages.ts';
import type { SettingsPatch } from './useFriendFilter.ts';

const toCount = (v: string, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
};

function NumberField(props: {
  label: string;
  help?: string;
  value: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <Field label={props.label} help={props.help}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={props.max}
          class="ext-num"
          value={String(props.value)}
          onChange={(v) => props.onChange(toCount(v, props.max))}
        />
      )}
    </Field>
  );
}

function ColorRow(props: {
  label: string;
  names: readonly string[];
  value: ColorCondition;
  /** 바꾼 쪽(종류 또는 별)만 넘긴다 */
  onChange: (c: Partial<ColorCondition>) => void;
}) {
  const options = [
    { value: '', label: msg.anyKind },
    ...props.names.map((n) => ({ value: n, label: n })),
  ];
  return (
    <div class="ext-row">
      <Field label={props.label}>
        {(id) => (
          <Select
            id={id}
            value={props.value.name}
            options={options}
            onChange={(name) => props.onChange({ name })}
          />
        )}
      </Field>
      <NumberField
        label={msg.colorStars}
        help={msg.colorHelp}
        value={props.value.minStars}
        max={LIMITS.colorStars}
        onChange={(minStars) => props.onChange({ minStars })}
      />
    </div>
  );
}

const hasColor = ({ blue, red }: FilterSettings) =>
  !!(blue.name || blue.minStars || red.name || red.minStars);

/** 조건 입력. 값은 갖지 않고 바뀐 항목만 update로 넘긴다. */
export function FilterForm({
  settings,
  loaded,
  cutoff,
  failed,
  update,
  onSearch,
}: {
  settings: FilterSettings;
  /** 저장된 조건을 불러왔는지 */
  loaded: boolean;
  /** 최근 2개월의 시작일(도움말 표시용) */
  cutoff: string;
  /** 읽지 못한 게시물 수 */
  failed: number;
  update: (patch: SettingsPatch) => void;
  onSearch: () => void;
}) {
  const [colorOpen, setColorOpen] = useState(false);
  // 불러온 조건에 청·적인자가 있으면 한 번 펼친다. 그 뒤에는 조건을 지워도 저절로 닫지 않는다
  useEffect(() => {
    if (loaded && hasColor(settings)) setColorOpen(true);
  }, [loaded]);

  return (
    <section class="ext-filters">
      <Field label={msg.scope} help={msg.scopeHelp}>
        {() => (
          <Segmented
            label={msg.scope}
            value={settings.scope}
            onChange={(scope) => update({ scope })}
            items={[
              { value: 'main', label: msg.scopeMain },
              { value: 'total', label: msg.scopeTotal },
            ]}
          />
        )}
      </Field>
      <div class="ext-row">
        <NumberField
          label={msg.minWhite}
          help={msg.minWhiteHelp}
          value={settings.minWhite}
          max={LIMITS.count}
          onChange={(minWhite) => update({ minWhite })}
        />
        <NumberField
          label={msg.minSkills}
          help={msg.minSkillsHelp}
          value={settings.minSkills}
          max={LIMITS.count}
          onChange={(minSkills) => update({ minSkills })}
        />
      </div>
      <div class="ext-row">
        <NumberField
          label={msg.minG1}
          help={msg.minG1Help}
          value={settings.minG1}
          max={LIMITS.count}
          onChange={(minG1) => update({ minG1 })}
        />
        <Field label={msg.g1Scope}>
          {() => (
            <Segmented
              label={msg.g1Scope}
              value={settings.g1Scope}
              onChange={(g1Scope) => update({ g1Scope })}
              items={[
                { value: 'main', label: msg.g1Main },
                { value: 'each', label: msg.g1Each },
              ]}
            />
          )}
        </Field>
      </div>
      <div class="ext-inline">
        <Switch
          checked={settings.recent}
          onChange={(recent) => update({ recent })}
          label={msg.recent}
        />
        <HelpIcon label={`${msg.recent} 도움말`}>{msg.recentHelp(cutoff)}</HelpIcon>
      </div>
      <Collapsible title={msg.colorSection} open={colorOpen} onOpenChange={setColorOpen}>
        <div class="ext-color">
          <ColorRow
            label={msg.blue}
            names={BLUE_FACTORS}
            value={settings.blue}
            onChange={(blue) => update({ blue })}
          />
          <ColorRow
            label={msg.red}
            names={RED_FACTORS}
            value={settings.red}
            onChange={(red) => update({ red })}
          />
        </div>
      </Collapsible>
      <div class="ext-inline">
        <Button size="sm" variant="ghost" onClick={() => update(structuredClone(DEFAULT_SETTINGS))}>
          {msg.reset}
        </Button>
        <Button size="sm" variant="ghost" icon="search" onClick={onSearch}>
          {msg.toSearch}
        </Button>
        {failed > 0 && (
          <Badge tone="warn" icon="warning">
            {msg.failed(failed)}
          </Badge>
        )}
      </div>
    </section>
  );
}
