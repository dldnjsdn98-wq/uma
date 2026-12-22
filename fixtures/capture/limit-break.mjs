/** 서포트 돌파 표시: 그림 아래 마름모 4개(목록·상세 공용) */
import { diamond } from '../shared/pixels.mjs';

const LIT = [250, 200, 50];
const UNLIT = [150, 150, 165];

/** (x, y)에 놓인 w×h 카드 그림 아래에 그린다 */
export function limitBreakMarks(img, x, y, w, h, limitBreak) {
  const r = Math.max(5, Math.round(w * 0.065));
  for (let d = 0; d < 4; d++)
    diamond(img, Math.round(x + (0.2 + d * 0.2) * w), Math.round(y + 1.06 * h), r, d < limitBreak ? LIT : UNLIT);
}
