import { liveFound } from '@uma/feature-import/selectors';
import { useState } from 'preact/hooks';
import { usePlatform } from '@uma/runtime';
import { Badge, Button, HelpIcon, IconButton, Switch, toast } from '@uma/ui';
import { AdviceSettings } from './advice/AdviceSettings.tsx';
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
  activeId,
  pauseLive,
  reopenSession,
  paused,
  rolledFrom,
  saveScreen,
  startingNext,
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
      {ended.value && !liveFound.value.running && (
        <Badge tone="warn" icon="warning">
          {m.live.ended}
        </Badge>
      )}
      {on && state.value.ended && (
        <span class="training-bar__switch" role="status">
          <span class="uma-muted">{m.live.nextRun}</span>
          <Button
            size="sm"
            variant="ghost"
            loading={startingNext.value}
            onClick={() => void startNextRun()}
          >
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
      <AdviceSettings />
      {on && (
        <Button size="sm" variant="ghost" onClick={() => pauseLive(!paused.value)}>
          {paused.value ? m.resume : m.pause}
        </Button>
      )}
      {on && live.value?.source.kind !== 'video' && <SaveScreen />}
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
        <Button size="sm" variant="ghost" icon="check" onClick={end}>
          {m.end}
        </Button>
      )}
      {/* 끝낸 기록은 언제든 되살린다: 잘못 눌렀거나 기록에서 다시 열었을 때(D340) */}
      {state.value.ended && (
        <Button size="sm" variant="ghost" onClick={reopenSession}>
          {m.reopen}
        </Button>
      )}
      <IconButton icon="close" label={m.records.close} onClick={() => void closeSession()} />
    </div>
  );
}

/** 잘못 누르기 쉬운 자리라 바로 되돌릴 수 있게 한다(D340) */
function end() {
  const id = activeId.value;
  endSession();
  toast.success(m.endDone, {
    action: {
      label: m.endUndo,
      // 그사이 다른 기록을 열었으면 그것을 건드리지 않는다
      onClick: () => activeId.value === id && reopenSession(),
    },
  });
}

/**
 * 인식 상태. 첫 프레임을 다 읽을 때까지(글자 인식을 불러오느라 10초쯤 걸릴 수 있다) '준비 중'으로 알린다(D36)
 */
function LiveBadge() {
  const badge = !live.value
    ? ({
        tone: 'neutral',
        icon: 'info',
        // 화면은 가져오기가 읽고 있다(D484)
        text: liveFound.value.running ? m.live.importing : m.live.off,
      } as const)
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

/** 지금 화면 한 장을 보관함에 넣는다(누를 때만) */
function SaveScreen() {
  const [saving, setSaving] = useState(false);
  const text = m.live.snapshot;
  const save = async () => {
    setSaving(true);
    const r = await saveScreen();
    setSaving(false);
    if (r.status === 'saved') toast.success(text.saved(Math.round(r.ageMs / 1000), r.exact));
    else if (r.status === 'failed') toast.error(text.failed);
    else toast.show(text[r.status], { tone: 'warning' });
  };
  return (
    <IconButton
      size="sm"
      icon="image"
      label={text.action}
      disabled={saving}
      onClick={() => void save()}
    />
  );
}
