/**
 * 떠 있는 패널(OverlayPlugin의 작은 WebView). 지금은 공용 라우트를 띄울 자리만 둔다(T19 1단계).
 * 2단계: 'route' 메시지를 받으면 features/training의 오버레이 라우트를 이 자리에 그린다.
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  Badge,
  EmptyState,
  IconButton,
  DEFAULT_THEME_ID,
  getTheme,
  installFonts,
  installTheme,
} from '@uma/ui';
import '@uma/ui/styles.css';
import './overlay.css';
import {
  isPanelInbound,
  parseMessage,
  type OverlayHost,
  type PanelInbound,
  type PanelOutbound,
} from './protocol.ts';
import { M } from './messages.ts';
import { deliver } from './subscribe.ts';

declare global {
  interface Window {
    UmaOverlayHost?: OverlayHost;
  }
}

const host = window.UmaOverlayHost;
const send = (m: PanelOutbound) => host?.postMessage(JSON.stringify(m));

function Panel() {
  const [status, setStatus] = useState<string | null>(null);
  const [route, setRoute] = useState<string | null>(null);

  useEffect(() => {
    const on = (e: { data: string }) => {
      const m = parseMessage(e.data);
      if (!isPanelInbound(m)) return;
      const msg: PanelInbound = m;
      if (msg.type === 'status') setStatus(msg.text);
      else if (msg.type === 'route') setRoute(msg.route);
      else deliver(msg.page, msg.data);
    };
    host?.addEventListener('message', on);
    send({ type: 'ready' });
    return () => host?.removeEventListener('message', on);
  }, []);

  return (
    <div class="android-panel">
      <header class="android-panel__head">
        <strong>{M.title}</strong>
        {status && <Badge>{status}</Badge>}
        <span class="android-panel__actions">
          <IconButton
            icon="settings"
            label={M.setup}
            onClick={() => send({ type: 'open-setup' })}
          />
          <IconButton icon="external" label={M.open} onClick={() => send({ type: 'open-app' })} />
          <IconButton
            icon="chevron-down"
            label={M.collapse}
            onClick={() => send({ type: 'collapse' })}
          />
        </span>
      </header>
      {/* 2단계: 공용 오버레이 라우트(features/training)를 이 자리에 그린다 */}
      <section class="android-panel__slot" data-route={route ?? ''}>
        <EmptyState
          icon="activity"
          title={M.slotEmpty}
          action={<Badge tone="accent">{M.soon}</Badge>}
        />
      </section>
    </div>
  );
}

installTheme(getTheme(DEFAULT_THEME_ID));
installFonts();
render(<Panel />, document.getElementById('overlay')!);
