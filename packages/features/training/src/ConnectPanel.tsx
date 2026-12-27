import { usePlatform } from '@uma/runtime';
import { Button, EmptyState, HelpIcon } from '@uma/ui';
import { AutoOverlaySwitch } from './AutoOverlaySwitch.tsx';
import { showWindowTip } from './auto-overlay.ts';
import { ConnectButtons, type ConnectActions } from './ConnectButtons.tsx';
import { m } from './messages.ts';

/**
 * 연결 전 화면(B4): 할 일 하나([게임 화면 연결])를 앞세우고, 손으로 하는 길은 옆에 작게 둔다.
 * 화면을 읽을 수 없는 곳(platform.capture 없음)에서는 직접 시작이 주요 단추다
 */
export function ConnectPanel({
  title,
  connect,
  onVideo,
  onManual,
}: {
  title: string;
  connect: ConnectActions;
  onVideo: () => void;
  /** [직접 시작]: 덱을 정하고 손으로 적는다(이미 시작했으면 생략) */
  onManual?: () => void;
}) {
  const canCapture = !!usePlatform().capture;
  return (
    <EmptyState
      icon="screen"
      title={title}
      action={
        <div class="training-stack">
          <div class="training-bar training-connect">
            {canCapture && <ConnectButtons {...connect} />}
            {onManual && (
              <Button variant={canCapture ? 'secondary' : 'primary'} icon="plus" onClick={onManual}>
                {m.startManual}
              </Button>
            )}
            <Button variant="ghost" icon="upload" onClick={onVideo}>
              {m.video}
            </Button>
            <HelpIcon label={m.live.privacy}>{m.live.privacy}</HelpIcon>
          </div>
          {canCapture && showWindowTip() && <span class="uma-muted">{m.windowTip}</span>}
          {/* 시작한 육성이 있으면 상태 줄(LiveBar)에 있다 */}
          {canCapture && onManual && <AutoOverlaySwitch />}
        </div>
      }
    />
  );
}
