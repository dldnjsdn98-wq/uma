/** 게임 화면 실시간 인식(CAP-01·07): 도구 막대, 인식 상태, 임시 보관한 인자, 검토 패널 */
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { diagText } from '@uma/capture';
import type { AndroidGameArea } from '@uma/capture/android';
import { intents } from '@uma/runtime';
import { Badge, Button, EmptyState, HelpIcon, Panel, toast } from '@uma/ui';
import { LiveReviewPanel } from './LiveReviewPanel.tsx';
import { RerollPanel } from './RerollPanel.tsx';
import { reroll } from './reroll-state.ts';
import { LiveToolbar } from './LiveToolbar.tsx';
import {
  clock,
  diagEnabled,
  ended,
  frames,
  lastFrame,
  lastFrameAt,
  lastMs,
  live,
  paused,
  preview,
  removePending,
  screenKind,
  sendPending,
  sendingPending,
  session,
  settings,
} from './live-state.ts';
import { staleNote } from './live-status.ts';
import { m } from './messages.ts';

function Preview() {
  const ref = useRef<HTMLCanvasElement>(null);
  const bmp = preview.value;
  useEffect(() => {
    const c = ref.current;
    if (!c || !bmp) return;
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
  }, [bmp]);
  return (
    <canvas ref={ref} class="import-live__preview" role="img" aria-label={m.live.previewAlt} />
  );
}

function Status() {
  const s = session.value;
  // 개발용 진단: 안드로이드·데스크톱 + 설정 '인식 진단'일 때만(폰 프로필 보정용, live-state가 설정을 따른다)
  const showDiag = diagEnabled.value;
  const kind = screenKind.value;
  if (!s)
    return (
      <Panel class="import-live__status">
        <EmptyState
          icon="activity"
          title={
            ended.value ? (ended.value === 'error' ? m.live.endedError : m.live.ended) : m.live.idle
          }
          action={<HelpIcon>{m.live.idleHelp}</HelpIcon>}
        />
      </Panel>
    );
  return (
    <Panel class="import-live__status">
      <Preview />
      <div class="import-live__state" role="status">
        <strong>{paused.value ? m.live.paused : kind ? m.live.kinds[kind] : m.live.waiting}</strong>
        <span class="uma-stat__hint">{m.live.frames(frames.value, lastMs.value)}</span>
        {showDiag && lastFrame.value && (
          <span class="uma-stat__hint uma-num">
            {[
              diagText(
                lastFrame.value,
                (s.source as { gameArea?: () => AndroidGameArea | null }).gameArea?.(),
              ),
              staleNote(lastFrameAt.value, clock.value),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        {ended.value === 'ended' && s.source.kind === 'video' && (
          <Badge tone="ok">{m.live.videoDone}</Badge>
        )}
      </div>
    </Panel>
  );
}

/** 실패하면 돌려준 문구를 알린다 */
const notifyFailure = async (work: Promise<string | null>) => {
  const text = await work;
  if (text) toast.error(text);
};

function PendingFactors() {
  const list = settings.value.value.pendingFactors;
  const canSend = useMemo(() => intents.has('factors.addIndividual'), [list]);
  if (!list.length) return null;
  return (
    <Panel class="import-live__pending" padded={false}>
      <div class="import-results__bar">
        <strong>{m.live.pending}</strong>
        <HelpIcon>{m.live.pendingHelp}</HelpIcon>
      </div>
      {list.map((p) => {
        const sending = sendingPending.value.has(p.id);
        return (
          <div class="import-results__bar import-live__pending-row" key={p.id}>
            <span>
              {m.live.pendingSet(p.factors.length, p.createdAt.slice(0, 16).replace('T', ' '))}
            </span>
            <Button
              size="sm"
              loading={sending}
              disabled={!canSend}
              onClick={() => void notifyFailure(sendPending(p.id))}
            >
              {m.live.send}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={sending}
              onClick={() => void notifyFailure(removePending(p.id))}
            >
              {m.live.remove}
            </Button>
          </div>
        );
      })}
    </Panel>
  );
}

export function LiveImport() {
  // 재획득 화면만 읽었으면 빈 보유·인자 목록은 보이지 않는다
  const onlyReroll = reroll.value.length > 0 && !live.value.own.size && !live.value.factors.size;
  return (
    <div class="import-photo">
      <LiveToolbar />
      <div class="import-photo__grid">
        <div class="import-live__side">
          <Status />
          <PendingFactors />
        </div>
        <div class="import-live__results">
          <RerollPanel />
          {!onlyReroll && <LiveReviewPanel />}
        </div>
      </div>
    </div>
  );
}
