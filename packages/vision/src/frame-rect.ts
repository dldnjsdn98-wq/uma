/** 프레임 좌표 사각형 도우미(패키지 안에서만 쓴다) */
import type { NormRect } from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { normRect } from './screen.ts';

/** 프레임 안의 정수 사각형으로 맞춘다(크기는 1 이상) */
export function clampRect(r: Rect, img: Pick<RgbaImage, 'width' | 'height'>): Rect {
  const x = Math.max(0, Math.min(img.width - 1, Math.round(r.x)));
  const y = Math.max(0, Math.min(img.height - 1, Math.round(r.y)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(img.width - x, Math.round(r.width))),
    height: Math.max(1, Math.min(img.height - y, Math.round(r.height))),
  };
}

/** 정규화 사각형 → 프레임 좌표(정수). area(프레임 좌표)를 주면 그 영역 기준 */
export const frameRect = (
  r: NormRect,
  img: Pick<RgbaImage, 'width' | 'height'>,
  area: Rect = { x: 0, y: 0, width: img.width, height: img.height },
): Rect => clampRect(normRect(r, area), img);
