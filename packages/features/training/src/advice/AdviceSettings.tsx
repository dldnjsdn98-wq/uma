import { ADVICE_GROUPS } from '@uma/domain/training-advice';
import { Button, Checkbox, IconButton, Popover, Switch } from '@uma/ui';
import { usePlatform } from '@uma/runtime';
import { openAiSettings } from '../ask/ask-state.ts';
import { inheritReady, setUmaPlan, umaPlan } from '../inherit/inherit-state.ts';
import { m } from '../messages.ts';
import {
  adviceChoosable,
  adviceOff,
  adviceOn,
  setAdviceGroup,
  setAdviceOn,
} from './advice-state.ts';
import { onScreenOn, setOnScreenOn } from './on-screen-state.ts';

/** [추천 보기]와 종류 고르기(TRN-13). 앱·오버레이·버블이 같은 설정을 따른다 */
export function AdviceSettings() {
  const { ai, kind } = usePlatform();
  return (
    <span class="training-bar__switch">
      <Switch
        checked={adviceOn.value}
        onChange={(v) => void setAdviceOn(v)}
        label={m.advice.toggle}
      />
      <Popover
        align="end"
        label={m.advice.choose}
        trigger={<IconButton icon="sliders" label={m.advice.choose} />}
      >
        {(close) => (
          <div class="training-advice-groups">
            {ADVICE_GROUPS.map((g) => (
              <Checkbox
                key={g}
                checked={!adviceOff.value.has(g)}
                disabled={!adviceChoosable.value}
                onChange={(v) => void setAdviceGroup(g, v)}
                label={m.advice.groups[g]}
              />
            ))}
            {kind === 'android' && (
              <Switch
                checked={onScreenOn.value}
                disabled={!adviceChoosable.value}
                onChange={(v) => void setOnScreenOn(v)}
                label={m.onScreen.setting}
              />
            )}
            {inheritReady && (
              <Switch
                checked={umaPlan.value}
                disabled={!adviceChoosable.value}
                onChange={(v) => void setUmaPlan(v)}
                label={m.inherit.setting}
              />
            )}
            {ai && (
              <Button
                size="sm"
                icon="settings"
                onClick={() => {
                  close();
                  openAiSettings();
                }}
              >
                {m.ask.open}
              </Button>
            )}
          </div>
        )}
      </Popover>
    </span>
  );
}
