/**
 * 떠 있는 패널(OverlayPlugin의 작은 WebView). T15 육성 도우미 오버레이(`@uma/feature-training/overlay`)를 그대로 그린다.
 * 셸·저장소·캡처 없이 앱이 보낸 OverlaySnapshot만 받는다. 닫기·클릭 통과는 네이티브(버블·패널 창)에 맡긴다.
 */
import { mountTrainingOverlay } from '@uma/feature-training/overlay';
import {
  createWebPlatform,
  type OverlayState,
  type Platform,
  type PlatformOverlay,
} from '@uma/platform';
import { applyColorMode } from '@uma/ui';
import { render } from 'preact';
import './overlay.css';
import { ImportCard } from './ImportCard.tsx';
import { isPanelInbound, parseMessage, type OverlayHost, type PanelOutbound } from './protocol.ts';
import { deliver, subscribePanel } from './subscribe.ts';

declare global {
  interface Window {
    UmaOverlayHost?: OverlayHost;
  }
}

const host = window.UmaOverlayHost;
const send = (m: PanelOutbound) => host?.postMessage(JSON.stringify(m));

let state: OverlayState | null = null;
const expandedCbs = new Set<(on: boolean) => void>();
let expanded = false;
const stateCbs = new Set<(s: OverlayState) => void>();

host?.addEventListener('message', (e) => {
  const m = parseMessage(e.data);
  if (!isPanelInbound(m)) return;
  if (m.type === 'data') deliver(m.page, m.data);
  else {
    applyColorMode(m.dark ? 'dark' : 'light');
    state = { open: m.open, clickThrough: m.clickThrough };
    for (const cb of stateCbs) cb(state);
    expanded = m.expanded;
    for (const cb of expandedCbs) cb(expanded);
  }
});

/**
 * 패널 안에서 쓰는 오버레이 손잡이: 닫기·클릭 통과를 네이티브로 보낸다.
 * 패널의 [닫기]는 패널만 접어 버블로 돌아간다(오버레이 전체 종료가 아님). 실기기에서 패널을 닫으려다
 * 버블까지 사라져 앱에서 다시 띄워야 했다. 버블 숨기기는 캡처 알림의 [버블 숨기기]나 앱에서 한다.
 */
const panelOverlay: PlatformOverlay = {
  open: async () => true,
  async close() {
    send({ type: 'collapse' });
  },
  async setClickThrough(on) {
    send({ type: 'click-through', on });
  },
  onState(cb) {
    stateCbs.add(cb);
    if (state) cb(state);
    return () => void stateCbs.delete(cb);
  },
  publish: () => {},
  setOutlines: async () => false,
  onOutlinesLost: () => () => {},
  setBubbleLine: async () => false,
};

// kind 'android': 오버레이가 안드로이드용 문구(끄기 = 버블 길게 누르기)를 고른다
const platform: Platform = { ...createWebPlatform(), kind: 'android', overlay: panelOverlay };
// [이 이벤트 저장](TRN-10, 못 찾은 이벤트일 때만 보임): 앱에 저장을 맡기고 앱을 앞으로(저장 대화상자는 앱 화면에서 열린다).
// open-app은 네이티브가 패널을 접고 앱 화면을 띄운다
mountTrainingOverlay(document.getElementById('overlay')!, platform, {
  subscribe: subscribePanel,
  onSaveEvent: () => {
    send({ type: 'training-save-event' });
    send({ type: 'open-app' });
  },
  // 라이브 일시 정지 중 [다시 시작](UI/UX #10): 앱이 training.setPaused({ paused: false })로 인식을 잇는다
  onResume: () => send({ type: 'training-resume' }),
  // [AI에게 물어보기](TRN-17): 누른 것만 알린다. 키와 요청은 앱이 맡고, 앱을 앞으로 가져오지 않는다
  onAskAi: () => send({ type: 'training-ask-ai' }),
  // 그 밖의 단추(T19b): 받은 문자열을 그대로 앱에 알린다. 앱을 앞으로 가져오지 않는다
  onAction: (action) => send({ type: 'training-action', action }),
  // 빈 상태의 [앱 열기]: 네이티브가 패널을 접고 앱 화면을 앞으로
  onOpenApp: () => send({ type: 'open-app' }),
});
// 가져오기(실시간 인식) 중이면 상태 카드. 육성 화면을 읽는 중에 펴면 아래에 접어 둔다
render(
  <ImportCard
    subscribe={(cb) => subscribePanel('imports', cb)}
    subscribeTraining={(cb) => subscribePanel('training', cb)}
    subscribeExpanded={(cb) => {
      expandedCbs.add(cb);
      cb(expanded);
      return () => void expandedCbs.delete(cb);
    }}
    onPause={(paused) => send({ type: 'imports-pause', paused })}
    onApply={() => send({ type: 'imports-apply' })}
    onUndo={() => send({ type: 'imports-undo' })}
    onOpenApp={() => send({ type: 'open-app' })}
  />,
  document.getElementById('imports')!,
);
send({ type: 'ready' });
