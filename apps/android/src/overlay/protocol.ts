/**
 * 앱(메인 WebView) ↔ 떠 있는 패널(overlay.html, 작은 WebView) 메시지.
 * 앱 → 패널: OverlayPlugin.post → 패널의 `uma-overlay` 이벤트.
 * 패널 → 앱: window.UmaOverlayHost.post → OverlayPlugin 'message' 리스너.
 * 2단계(T15 병합 뒤)에 육성 도우미 오버레이 라우트가 쓰는 메시지를 여기에 더한다.
 */
export type PanelInbound =
  /** 패널에 띄울 공용 라우트(2단계: '/training/overlay') */
  | { type: 'route'; route: string }
  /** 한 줄 상태(캡처 중·대기 등) */
  | { type: 'status'; text: string };

export type PanelOutbound = { type: 'ready' } | { type: 'open-setup' };

/** 네이티브가 패널 WebView에 넣는 JS 인터페이스 */
export interface OverlayHost {
  post(json: string): void;
  /** 앱을 앞으로 가져온다 */
  openApp(): void;
  /** 패널을 접어 버블만 남긴다 */
  collapse(): void;
}

export const PANEL_EVENT = 'uma-overlay';

export const isPanelInbound = (v: unknown): v is PanelInbound =>
  !!v &&
  typeof v === 'object' &&
  (((v as PanelInbound).type === 'route' && typeof (v as { route?: unknown }).route === 'string') ||
    ((v as PanelInbound).type === 'status' && typeof (v as { text?: unknown }).text === 'string'));

export const isPanelOutbound = (v: unknown): v is PanelOutbound =>
  !!v &&
  typeof v === 'object' &&
  ((v as PanelOutbound).type === 'ready' || (v as PanelOutbound).type === 'open-setup');
