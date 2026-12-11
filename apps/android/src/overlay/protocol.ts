/**
 * 떠 있는 패널(overlay.html, 작은 WebView) ↔ 네이티브 ↔ 앱 메시지. 모두 JSON 문자열로 오간다.
 * 패널 ↔ 네이티브: 네이티브가 패널 출처(https://appassets.androidplatform.net)에만 넣는
 *   `window.UmaOverlayHost`(WebViewCompat.addWebMessageListener) — `postMessage(json)` / 'message' 이벤트.
 * 앱 → 패널: `platform.overlay.publish` → OverlayPlugin.post → `data`(패널이 'ready'를 보낸 뒤부터 닿는다).
 * 네이티브 → 패널: 상태가 바뀔 때 `state`.
 * 패널 → 네이티브: `close`·`click-through`·`collapse`·`open-app`은 네이티브가 처리하고, `ready`는 앱으로 넘긴다.
 */
import type { OverlayPage, OverlayState } from '@uma/platform';

export type PanelInbound =
  { type: 'data'; page: OverlayPage; data: unknown } | ({ type: 'state' } & OverlayState);

export type PanelOutbound =
  | { type: 'ready' }
  | { type: 'close' }
  | { type: 'click-through'; on: boolean }
  | { type: 'collapse' }
  | { type: 'open-app' };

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
  if (m.type === 'state') return typeof m.open === 'boolean' && typeof m.clickThrough === 'boolean';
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
