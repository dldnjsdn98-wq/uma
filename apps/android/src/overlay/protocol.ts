/**
 * 떠 있는 패널(overlay.html, 작은 WebView) ↔ 네이티브 ↔ 앱 메시지. 모두 JSON 문자열로 오간다.
 * 패널 ↔ 네이티브: 네이티브가 패널 출처(https://appassets.androidplatform.net)에만 넣는
 *   `window.UmaOverlayHost`(WebViewCompat.addWebMessageListener) — `postMessage(json)` / 'message' 이벤트.
 * 앱 → 패널: `platform.overlay.publish` → OverlayPlugin.post → `data`(패널이 'ready'를 보낸 뒤부터 닿는다).
 * 네이티브 → 패널: 상태나 밝기가 바뀔 때와 패널이 `ready`를 보냈을 때 `state`.
 * 패널 → 네이티브: `close`·`click-through`·`collapse`·`open-app`은 네이티브가 처리하고, `ready`·`imports-pause`·`training-save-event`·`training-resume`·`training-ask-ai`·`imports-apply`는 앱으로 넘긴다.
 * 내용(page): 'training' = 육성 도우미 오버레이, 'imports' = 가져오기 카드(LiveStatus, 저장 결과 AppliedOwn).
 */
import type { OverlayPage, OverlayState } from '@uma/platform';

export type PanelInbound =
  | { type: 'data'; page: OverlayPage; data: unknown }
  /** dark: 네이티브가 정한 지금 밝기. 패널 WebView의 prefers-color-scheme은 앱을 켤 때 값으로 남는다(D342) */
  | ({ type: 'state'; dark: boolean } & OverlayState);

export type PanelOutbound =
  | { type: 'ready' }
  | { type: 'close' }
  | { type: 'click-through'; on: boolean }
  | { type: 'collapse' }
  | { type: 'open-app' }
  /** 가져오기 카드의 [일시정지]/[다시 시작](앱이 imports.setPaused로) */
  | { type: 'imports-pause'; paused: boolean }
  /** 육성 패널의 [이 이벤트 저장](TRN-10): 앱이 training.saveUnknownEvent로 저장 대화상자를 연다 */
  | { type: 'training-save-event' }
  /** 육성 패널의 [다시 시작](라이브 일시 정지 중): 앱이 training.setPaused({ paused: false })로 */
  | { type: 'training-resume' }
  /** 육성 패널의 [AI에게 물어보기](TRN-17): 앱이 training.askAi로 묻고, 답은 'training' 내용으로 온다 */
  | { type: 'training-ask-ai' }
  /** 가져오기 카드의 [본인 인자 저장](T19b): 앱이 imports.applyFactors로. 카드에 보인 본인 인자만 저장한다 */
  | { type: 'imports-apply' };

/** 가져오기 카드에 보내는 값: LiveStatus + 버블에서 저장한 결과(T19b) */
export interface AppliedOwn {
  /** 저장할 때마다 바뀐다: 카드가 답이 온 것을 안다 */
  id: number;
  /** 저장한 인자 수. null = 하나도 저장하지 못함(오류) */
  saved: number | null;
  /** 누를 때 확실하지 않아 뺀 줄 수 */
  skipped: number;
  /** 여러 본인 중 일부만 저장함: 다시 누르면 나머지를 저장한다 */
  partial: boolean;
}

/** 네이티브가 패널 WebView에 넣는 객체(WebMessageListener) */
export interface OverlayHost {
  postMessage(json: string): void;
  addEventListener(type: 'message', cb: (e: { data: string }) => void): void;
  removeEventListener(type: 'message', cb: (e: { data: string }) => void): void;
}

export const isPanelInbound = (v: unknown): v is PanelInbound => {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  if (m.type === 'data') return typeof m.page === 'string';
  if (m.type === 'state')
    return [m.open, m.clickThrough, m.dark].every((x) => typeof x === 'boolean');
  return false;
};

/** JSON 문자열 → 값(깨졌으면 null) */
export function parseMessage(json: unknown): unknown {
  if (typeof json !== 'string') return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
