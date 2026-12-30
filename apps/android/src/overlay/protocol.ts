/**
 * 떠 있는 패널(overlay.html, 작은 WebView) ↔ 네이티브 ↔ 앱 메시지. 모두 JSON 문자열로 오간다.
 * 패널 ↔ 네이티브: 네이티브가 패널 출처(https://appassets.androidplatform.net)에만 넣는
 *   `window.UmaOverlayHost`(WebViewCompat.addWebMessageListener) — `postMessage(json)` / 'message' 이벤트.
 * 앱 → 패널: `platform.overlay.publish` → OverlayPlugin.post → `data`(패널이 'ready'를 보낸 뒤부터 닿는다).
 * 네이티브 → 패널: 상태나 밝기가 바뀔 때와 패널이 `ready`를 보냈을 때 `state`.
 * 패널 → 네이티브: `close`·`click-through`·`collapse`·`open-app`은 네이티브가 처리하고, `ready`·`imports-pause`·`training-save-event`·`training-resume`·`training-ask-ai`·`training-action`·`imports-apply`·`imports-undo`는 앱으로 넘긴다.
 * 내용(page): 'training' = 육성 도우미 오버레이, 'imports' = 가져오기 카드(LiveStatus, 저장·되돌리기 결과 OwnOutcome, 육성 화면을 읽는 중이면 training).
 */
import type { OverlayPage, OverlayState } from '@uma/platform';

export type PanelInbound =
  | { type: 'data'; page: OverlayPage; data: unknown }
  /** dark: 네이티브가 정한 지금 밝기. 패널 WebView의 prefers-color-scheme은 앱을 켤 때 값으로 남는다(D342) */
  | ({
      type: 'state';
      dark: boolean;
      /** 패널이 펼쳐져 있는지 */ expanded: boolean;
    } & OverlayState);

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
  /** 그 밖의 육성 패널 단추(T19b): onAction이 준 문자열 그대로. 앱이 training.overlayAction({ type: action })으로 */
  | { type: 'training-action'; action: string }
  /** 가져오기 카드의 [본인 인자 저장](T19b): 앱이 imports.applyFactors로. 카드에 보인 본인 인자만 저장한다 */
  | { type: 'imports-apply' }
  /** 버블에서 저장한 것 [되돌리기](T19b): 앱이 imports.undoApplyFactors로 */
  | { type: 'imports-undo' };

/** 버블에서 본인 인자를 저장하거나 되돌린 결과(T19b). 앱이 LiveStatus에 붙여 가져오기 카드로 보낸다 */
export interface OwnOutcome {
  /** 할 때마다 바뀐다: 카드가 답이 온 것을 안다 */
  id: number;
  did: 'apply' | 'undo';
  /** false = 하나도 하지 못함(오류) */
  ok: boolean;
  /** 저장한 인자 수, 되돌린 개체 수 */
  count: number;
  /** 저장: 누를 때 확실하지 않아 뺀 줄 수 */
  skipped: number;
  /** 저장: 여러 본인 중 일부만 저장함. 다시 누르면 나머지를 저장한다 */
  partial: boolean;
  /** 저장: 앞에 저장한 인자를 사용자가 고쳐 새 줄을 더하지 못함. 앱에서 넣는다 */
  edited: boolean;
  /** 되돌리기: 고쳤거나 쓰고 있어 그대로 둔 개체 수 */
  kept: number;
  /** 끝난 뒤 저장할 수 있는 인자 수(LiveStatus.own.ready) */
  left: number;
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
    return [m.open, m.clickThrough, m.dark, m.expanded].every((x) => typeof x === 'boolean');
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
