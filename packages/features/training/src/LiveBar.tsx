import { usePlatform } from '@uma/runtime';
import { Badge, Button, HelpIcon, IconButton, Switch } from '@uma/ui';
import { adviceOn, setAdviceOn } from './advice/advice-state.ts';
import { stalled } from './frame-watch.ts';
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
  startNextRun,
  state,
  undoRollover,
} from './state.ts';

/** 인식 상태 줄: 연결·일시 정지·진단, 새 육성 되돌리기, 클릭 통과, 육성 끝내기 */
export function LiveBar({ onVideo }: { onVideo?: () => void }) {
  const on = !!live.value;
  const platform = usePlatform();
  return (
    <div class="training-bar">
      <LiveBadge />
      {/* 설정 '인식 진단': 판정 진단 한 줄(원본 → 게임 영역 · 화면 종류 · 프로필 · 후보 탐침) */}
      {on && liveDiag.value && (
        <span class="uma-muted uma-num training-bar__diag">{liveDiag.value}</span>
      )}
      <HelpIcon label={m.live.privacy}>{m.live.privacy}</HelpIcon>
      {ended.value && (
        <Badge tone="warn" icon="warning">
          {m.live.ended}
        </Badge>
      )}
      {on && state.value.ended && (
        <span class="training-bar__switch" role="status">
          <span class="uma-muted">{m.live.nextRun}</span>
          <Button size="sm" variant="ghost" onClick={() => void startNextRun()}>
            {m.live.startNext}
          </Button>
        </span>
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
      <Switch
        checked={adviceOn.value}
        onChange={(v) => void setAdviceOn(v)}
        label={m.advice.toggle}
      />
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

/**
 * 인식 상태. 첫 프레임을 다 읽을 때까지(글자 인식을 불러오느라 10초쯤 걸릴 수 있다) '준비 중'으로 알린다(D36)
 */
function LiveBadge() {
  const badge = !live.value
    ? ({ tone: 'neutral', icon: 'info', text: m.live.off } as const)
    : paused.value
      ? ({ tone: 'warn', icon: 'warning', text: m.live.paused } as const)
      : stalled.value
        ? ({ tone: 'warn', icon: 'warning', text: m.live.stalled } as const)
        : frames.value === 0
          ? ({ tone: 'neutral', icon: 'info', text: m.live.preparing } as const)
          : ({ tone: 'ok', icon: 'success', text: m.live.on } as const);
  return (
    <>
      <Badge tone={badge.tone} icon={badge.icon}>
        {badge.text}
      </Badge>
      {live.value && frames.value > 0 && <span class="uma-muted">{frames.value}</span>}
    </>
  );
}
