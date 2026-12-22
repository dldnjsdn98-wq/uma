/**
 * 게임 화면 위 테두리(TRN-12, 안드로이드만). 부르는 쪽(T15)이 인식 좌표를 그대로 넘기도록
 * 마지막으로 받은 캡처 프레임 기준 0~1 좌표를 쓴다. 화면 좌표로 바꾸는 일은 네이티브가 한다.
 */
export interface OverlayOutline {
  /** 캡처 프레임(FrameSource가 준 그림) 기준 0~1 */
  rect: { x: number; y: number; w: number; h: number };
  /** 색: 필수 스킬 / 목표 스킬 */
  tone: 'required' | 'target';
  /** 색만으로 구분하지 않게 함께 그리는 짧은 표시(예: "필수", "목표") */
  label: string;
}

/** 한 번에 그리는 최대 개수(한 화면의 목록 줄보다 넉넉하게) */
export const OUTLINE_MAX = 20;

/** 프레임 밖은 잘라 내고, 그릴 수 없는 값(숫자가 아님·빈 크기·프레임 밖)은 뺀다 */
export function cleanOutlines(outlines: readonly OverlayOutline[]): OverlayOutline[] {
  const out: OverlayOutline[] = [];
  for (const o of outlines) {
    const { x, y, w, h } = o.rect;
    if (![x, y, w, h].every(Number.isFinite)) continue;
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(1, x + w);
    const y1 = Math.min(1, y + h);
    if (x1 <= x0 || y1 <= y0) continue;
    out.push({ rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, tone: o.tone, label: o.label });
    if (out.length === OUTLINE_MAX) break;
  }
  return out;
}
