/**
 * 앱(메인 WebView) ↔ 떠 있는 패널(overlay.html, 작은 WebView) 메시지. 모두 JSON 문자열로 오간다.
 * 패널 ↔ 네이티브: 네이티브가 패널 출처(https://appassets.androidplatform.net)에만 넣는
 *   `window.UmaOverlayHost`(WebViewCompat.addWebMessageListener) — `postMessage(json)` / 'message' 이벤트.
 * 앱 → 패널: OverlayPlugin.post → 네이티브 → 패널 'message'(패널이 먼저 'ready'를 보낸 뒤부터).
 * 패널 → 앱: 'ready'·'open-setup'은 OverlayPlugin 'message' 리스너로, 'open-app'·'collapse'는 네이티브가 처리.
 * 2단계(T15 병합 뒤)에 육성 도우미 오버레이 라우트가 쓰는 메시지를 여기에 더한다.
 */
export type PanelInbound =
  /** 패널에 띄울 공용 라우트(2단계: 육성 도우미 오버레이) */
  | { type: 'route'; route: string }
  /** 한 줄 상태(캡처 중·대기 등) */
  | { type: 'status'; text: string }
  /** page를 보는 패널에 보내는 데이터(Platform.overlay.publish) */
  | { type: 'data'; page: string; data: unknown };

/** 앱으로 넘어가는 패널 메시지 */
export type PanelToApp = { type: 'ready' } | { type: 'open-setup' };
/** 네이티브가 직접 처리하는 패널 메시지 */
export type PanelToNative = { type: 'open-app' } | { type: 'collapse' };
export type PanelOutbound = PanelToApp | PanelToNative;

/** 네이티브가 패널 WebView에 넣는 객체(WebMessageListener) */
export interface OverlayHost {
  postMessage(json: string): void;
  addEventListener(type: 'message', cb: (e: { data: string }) => void): void;
  removeEventListener(type: 'message', cb: (e: { data: string }) => void): void;
}

export const isPanelInbound = (v: unknown): v is PanelInbound =>
  !!v &&
  typeof v === 'object' &&
  (((v as PanelInbound).type === 'route' && typeof (v as { route?: unknown }).route === 'string') ||
    ((v as PanelInbound).type === 'status' && typeof (v as { text?: unknown }).text === 'string') ||
    ((v as PanelInbound).type === 'data' && typeof (v as { page?: unknown }).page === 'string'));

export const isPanelToApp = (v: unknown): v is PanelToApp =>
  !!v &&
  typeof v === 'object' &&
  ((v as PanelToApp).type === 'ready' || (v as PanelToApp).type === 'open-setup');

/** JSON 문자열 → 값(깨졌으면 null) */
export function parseMessage(json: unknown): unknown {
  if (typeof json !== 'string') return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
