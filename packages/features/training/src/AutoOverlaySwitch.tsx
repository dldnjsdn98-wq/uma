import { HelpIcon, Switch } from '@uma/ui';
import { autoOverlayOn, canAutoOverlay, setAutoOverlay } from './auto-overlay.ts';
import { m } from './messages.ts';

/** 설정 [연결하면 오버레이로 보기](T15b). 앱 창을 띄우고 내릴 수 없는 곳에서는 보이지 않는다 */
export function AutoOverlaySwitch() {
  if (!canAutoOverlay()) return null;
  return (
    <span class="training-bar__switch">
      <Switch
        checked={autoOverlayOn.value}
        onChange={(v) => void setAutoOverlay(v)}
        label={m.autoOverlay}
      />
      <HelpIcon label={m.autoOverlay}>{m.autoOverlayHelp}</HelpIcon>
    </span>
  );
}
