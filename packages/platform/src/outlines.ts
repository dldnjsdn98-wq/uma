/**
 * 게임 화면 위 테두리와 버블 옆 한 줄(TRN-12, T26, 안드로이드만). 부르는 쪽(T15)이 인식 좌표를 그대로 넘기도록
 * 마지막으로 받은 캡처 프레임 기준 0~1 좌표를 쓴다. 화면 좌표로 바꾸는 일은 네이티브가 한다.
 */
import type { NormRect } from '@uma/schema/capture';

/** 캡처 프레임(FrameSource가 준 그림) 기준 0~1 */
type OutlineRect = { x: number; y: number; w: number; h: number };

export interface OverlayOutline {
  rect: OutlineRect;
  /** 색: 필수 스킬 / 목표 스킬 / 추천(T26) */
  tone: 'required' | 'target' | 'advice';
  /** 색만으로 구분하지 않게 함께 그리는 짧은 표시(예: "필수", "목표") */
  label: string;
  /** 표시 글자를 둘 자리. 없으면 스킬 줄에 맞춘 자리(이름과 필요 Pt 사이) */
  tag?: OutlineRect;
}

/** 한 번에 그리는 최대 개수(한 화면의 목록 줄보다 넉넉하게) */
export const OUTLINE_MAX = 20;

/** 프레임(0~1) 안으로 자른다. 숫자가 아니거나 남는 것이 없으면 null */
function clip(x: number, y: number, w: number, h: number): OutlineRect | null {
  if (![x, y, w, h].every(Number.isFinite)) return null;
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(1, x + w);
  const y1 = Math.min(1, y + h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** 프레임 밖은 잘라 내고, 그릴 수 없는 값(숫자가 아님·빈 크기·프레임 밖)은 뺀다. tag만 그렇지 못하면 tag를 뺀다 */
export function cleanOutlines(outlines: readonly OverlayOutline[]): OverlayOutline[] {
  const out: OverlayOutline[] = [];
  for (const o of outlines) {
    const rect = clip(o.rect.x, o.rect.y, o.rect.w, o.rect.h);
    if (!rect) continue;
    const tag = o.tag && clip(o.tag.x, o.tag.y, o.tag.w, o.tag.h);
    out.push({ rect, tone: o.tone, label: o.label, ...(tag && { tag }) });
    if (out.length === OUTLINE_MAX) break;
  }
  return out;
}

/** 버블 옆 한 줄(T26, 안드로이드만). 문구는 기능 쪽이 정하고, 플랫폼은 받은 글자를 그대로 그린다 */
export interface BubbleLine {
  text: string;
  /**
   * 둘째 줄에 적을 까닭(30~40자). 두 줄까지 줄바꿈한다. 읽는 자리(avoid)를 모르거나, avoid와 soft를 모두 비켜 둘 자리가 없으면
   * 기기가 빼고 text만 보인다
   */
  detail?: string;
  /** 지금 화면에서 읽는 자리(캡처 프레임 기준 0~1). 이 자리와 겹치지 않는 쪽에 둔다 */
  avoid?: readonly NormRect[];
  /** 되도록 피할 자리(게임의 단추 이름 등). avoid를 덮지 않는 쪽 가운데서만 견주고, 덮어도 접지 않는다 */
  soft?: readonly NormRect[];
}

/** 한 줄에 그리는 최대 글자 수 */
export const LINE_MAX = 40;
/** 까닭의 최대 글자 수 */
export const DETAIL_MAX = 60;

/** 앞뒤 빈칸과 넘치는 글자를 자르고, avoid와 soft를 프레임 안으로 맞춘다. 글자가 없으면 null(지우기) */
export function cleanLine(line: BubbleLine | null): BubbleLine | null {
  const text = line?.text.trim().slice(0, LINE_MAX);
  if (!text) return null;
  const inside = (areas: readonly NormRect[] = []) =>
    areas.flatMap(([x, y, w, h]): NormRect[] => {
      const r = clip(x, y, w, h);
      return r ? [[r.x, r.y, r.w, r.h]] : [];
    });
  const soft = inside(line?.soft);
  const detail = line?.detail?.trim().slice(0, DETAIL_MAX);
  return {
    text,
    ...(detail && { detail }),
    avoid: inside(line?.avoid),
    ...(soft.length && { soft }),
  };
}
