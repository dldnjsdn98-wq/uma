/**
 * 육성 오버레이 값(OverlaySnapshot) 중 버블이 보는 부분만: 이벤트 화면인지.
 * 데이터에서 찾은 이벤트(event)뿐 아니라 못 찾은 이벤트(unknownEvent, TRN-10 [이 이벤트 저장] 대상)도 이벤트다 —
 * 그래야 배지 "!"·알림 방식(자동 펼침/진동)이 같게 동작해 저장 단추를 볼 수 있다.
 */
export const eventOnScreen = (data: unknown): boolean | null => {
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return null;
  const d = data as { event?: unknown; unknownEvent?: unknown };
  return d.event != null || d.unknownEvent != null;
};
