/**
 * 데스크톱 오버레이 창 → 앱 창 동작(TRN-10 [이 이벤트 저장]). 같은 출처 BroadcastChannel을 training 기능 안에서만 쓴다
 * (Platform 계약은 바꾸지 않음, 2026-12-15 총괄 승인). 안드로이드 버블은 T19가 PanelOutbound → intent로 잇는다.
 * 동작 이름만 보낸다(화면·글자 없음).
 */
const ACTIONS = ['save-event', 'resume', 'ask-ai', 'reconnect'] as const;
/**
 * save-event: [이 이벤트 저장](TRN-10), resume: 일시 정지 중 [다시 시작](UI 점검 #10),
 * ask-ai: [AI에게 물어보기](TRN-17). 요청은 앱 창에서만 나간다. reconnect: [다시 연결](T15b)
 */
export interface OverlayAction {
  type: (typeof ACTIONS)[number];
}

const OVERLAY_ACTIONS_CHANNEL = 'uma-training-actions';

const isAction = (v: unknown): v is OverlayAction => {
  const t = !!v && typeof v === 'object' ? (v as { type?: unknown }).type : null;
  return (ACTIONS as readonly unknown[]).includes(t);
};

/** 오버레이 창에서: 보낼 수 없으면(BroadcastChannel 없음) false */
export function postOverlayAction(a: OverlayAction): boolean {
  if (typeof BroadcastChannel === 'undefined') return false;
  const ch = new BroadcastChannel(OVERLAY_ACTIONS_CHANNEL);
  ch.postMessage(a);
  ch.close();
  return true;
}

/** 앱 창에서: 받기. 돌려준 함수로 끊는다 */
export function listenOverlayActions(cb: (a: OverlayAction) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(OVERLAY_ACTIONS_CHANNEL);
  ch.onmessage = (e: MessageEvent) => {
    if (isAction(e.data)) cb(e.data);
  };
  return () => ch.close();
}
