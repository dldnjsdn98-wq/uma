import { usePlatform } from '@uma/runtime';
import { Badge, Button, HelpIcon, IconButton, Switch } from '@uma/ui';
import { m } from './messages.ts';
import { overlayState, setClickThrough } from './overlay-state.ts';
import {
  closeSession,
  ended,
  endSession,
  frames,
  live,
  liveDiag,
  pauseLive,
  paused,
  rolledFrom,
  state,
  undoRollover,
} from './state.ts';

/** 인식 상태 줄: 연결·일시 정지·진단, 새 육성 되돌리기, 클릭 통과, 육성 끝내기 */
export function LiveBar({ onVideo }: { onVideo?: () => void }) {
  const on = !!live.value;
  const platform = usePlatform();
  return (
    <div class="training-bar">
      <Badge
        tone={on ? (paused.value ? 'warn' : 'ok') : 'neutral'}
        icon={on ? (paused.value ? 'warning' : 'success') : 'info'}
      >
        {on ? (paused.value ? m.live.paused : m.live.on) : m.live.off}
      </Badge>
      {on && <span class="uma-muted">{frames.value}</span>}
      {/* 개발 중 기능: 판정 진단 한 줄(원본 → 게임 영역 · 화면 종류 · 프로필 · 후보 탐침) */}
      {on && liveDiag.value && (
        <span class="uma-muted uma-num training-bar__diag">{liveDiag.value}</span>
      )}
      <HelpIcon label={m.live.privacy}>{m.live.privacy}</HelpIcon>
      {ended.value && (
        <Badge tone="warn" icon="warning">
          {m.live.ended}
        </Badge>
      )}
      {rolledFrom.value && (
        <span class="training-bar__switch" role="status">
          <Badge tone="accent" icon="info">
            {m.live.newRun}
          </Badge>
          <Button size="sm" variant="ghost" onClick={() => void undoRollover()}>
            {m.live.undoNewRun}
          </Button>
        </span>
      )}
      <span class="training-spacer" />
      {on && (
        <Button size="sm" variant="ghost" onClick={() => pauseLive(!paused.value)}>
          {paused.value ? m.resume : m.pause}
        </Button>
      )}
      {!on && onVideo && (
        <Button size="sm" variant="ghost" icon="upload" onClick={onVideo}>
          {m.video}
        </Button>
      )}
      {overlayState.value.open && (
        <span class="training-bar__switch">
          <Switch
            checked={overlayState.value.clickThrough}
            onChange={(v) => void setClickThrough(v)}
            label={m.clickThrough}
          />
          <HelpIcon label={m.clickThrough}>{m.clickThroughHelp(platform.kind)}</HelpIcon>
        </span>
      )}
      {!state.value.ended && (
        <Button size="sm" variant="ghost" icon="check" onClick={endSession}>
          {m.end}
        </Button>
      )}
      <IconButton icon="close" label={m.records.close} onClick={() => void closeSession()} />
    </div>
  );
}
