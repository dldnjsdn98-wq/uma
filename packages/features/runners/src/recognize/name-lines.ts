/** 목록 그림에서 스킬 이름 줄을 고른다: 게임의 갈색 글자만 남기고, 조각난 글자를 잇는다. 순수 함수다 */
import type { OcrLine, Rect, RgbaImage } from '@uma/vision';

/** 글자색: 어두운 갈색. 아이콘·별·바탕은 이 색이 아니다 */
const MAX_LUMA = 175;
const MIN_WARMTH = 15;
/** 이보다 어두우면 까맣게, 밝으면 하얗게 편다 */
const BLACK = 85;
const CONTRAST = 2.2;

/** 갈색 글자만 남긴 흑백 그림. 글자 가장자리의 흐림은 남겨 모양을 지킨다 */
export function keepNameInk(img: RgbaImage): RgbaImage {
  const data = new Uint8ClampedArray(img.data.length).fill(255);
  for (let i = 0; i < data.length; i += 4) {
    const r = img.data[i]!;
    const g = img.data[i + 1]!;
    const b = img.data[i + 2]!;
    const luma = r * 0.299 + g * 0.587 + b * 0.114;
    if (luma >= MAX_LUMA || r < g || r - b <= MIN_WARMTH) continue;
    data[i] = data[i + 1] = data[i + 2] = (luma - BLACK) * CONTRAST;
  }
  return { width: img.width, height: img.height, data };
}

export interface NameLine {
  text: string;
  /** 조각 가운데 가장 낮은 확신도 */
  confidence: number;
  rect: Rect;
}

/** 이름과 상관없는 부스러기: 한글·영문자가 하나도 없는 조각 */
const isJunk = (text: string) => !/[가-힣A-Za-z]/.test(text);

/**
 * 같은 높이에서 글자 한두 개 간격으로 떨어진 조각을 한 이름으로 잇는다. 옆 열은 멀리 있어 이어지지 않는다
 */
export function joinPieces(lines: readonly OcrLine[]): NameLine[] {
  const pieces = lines
    .filter((l) => l.text.trim() && !isJunk(l.text))
    .map((l) => ({ ...l, cy: (l.bbox.y0 + l.bbox.y1) / 2, h: l.bbox.y1 - l.bbox.y0 }))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);
  const groups: (typeof pieces)[] = [];
  for (const p of pieces) {
    const home = groups.find((g) => {
      const last = g.at(-1)!;
      const h = Math.max(last.h, p.h);
      return Math.abs(last.cy - p.cy) < h / 2 && p.bbox.x0 - last.bbox.x1 < h * 1.2;
    });
    if (home) home.push(p);
    else groups.push([p]);
  }
  return groups
    .map((g) => {
      const x = Math.min(...g.map((p) => p.bbox.x0));
      const y = Math.min(...g.map((p) => p.bbox.y0));
      return {
        text: g.map((p) => p.text.trim()).join(' '),
        confidence: Math.min(...g.map((p) => p.confidence)),
        rect: {
          x,
          y,
          width: Math.max(...g.map((p) => p.bbox.x1)) - x,
          height: Math.max(...g.map((p) => p.bbox.y1)) - y,
        },
      };
    })
    .sort((a, b) => a.rect.y - b.rect.y);
}
