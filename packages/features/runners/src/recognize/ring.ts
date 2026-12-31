/**
 * 이름 끝의 등급 기호(○·◎)를 그림으로 가른다. 글자 인식은 둘을 자주 바꿔 읽는데, 둘은 다른 스킬이다.
 * 순수 함수다(ink는 keepNameInk의 결과).
 */
import type { Rect, RgbaImage } from '@uma/vision';

/** keepNameInk에서 이보다 어두우면 글자 */
const DARK = 170;
/** 기호는 거의 동그랗고, 줄 높이의 절반은 넘는다 */
const ASPECT = { min: 0.8, max: 1.25 };
const MIN_HEIGHT = 0.5;
/** 테두리를 12방향으로 나누어 본다. 가는 획은 흐려져 끊기기도 해 9방향이면 고리로 본다(C 모양은 8방향 이하) */
const SECTORS = 12;
const MIN_SECTORS = 9;
/** 반지름 비율: 이 바깥이 테두리, 이 안이 가운데 */
const RIM_FROM = 0.72;
const CORE_TO = 0.6;
/** 가운데에 이만큼 글자가 있으면 ◎, 거의 없으면 ○, 그 사이는 모른다 */
const CORE = { none: 0.06, ring: 0.2 };

export type Ring = '○' | '◎';

/** 줄의 오른쪽 끝 글자가 고리면 어느 기호인지. 고리가 아니면 'none', 고리인데 흐릿해 모르면 null */
export function endRing(ink: RgbaImage, { x, y, width, height }: Rect): Ring | 'none' | null {
  const dark = (px: number, py: number) => ink.data[(py * ink.width + px) * 4]! < DARK;
  const column = (px: number) => {
    for (let py = y; py < y + height; py++) if (dark(px, py)) return true;
    return false;
  };
  let right = x + width - 1;
  while (right > x && !column(right)) right--;
  let left = right;
  while (left > x && column(left - 1)) left--;
  let top = y;
  let bottom = y + height - 1;
  const row = (py: number) => {
    for (let px = left; px <= right; px++) if (dark(px, py)) return true;
    return false;
  };
  while (top < bottom && !row(top)) top++;
  while (bottom > top && !row(bottom)) bottom--;
  const w = right - left + 1;
  const h = bottom - top + 1;
  if (h < height * MIN_HEIGHT || w / h < ASPECT.min || w / h > ASPECT.max) return 'none';

  const rim = new Set<number>();
  let core = 0;
  let coreInk = 0;
  for (let py = top; py <= bottom; py++)
    for (let px = left; px <= right; px++) {
      const dx = ((px - left + 0.5) / w) * 2 - 1;
      const dy = ((py - top + 0.5) / h) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const on = dark(px, py);
      // 고리의 네 모서리는 비어 있다
      if (on && r > 1.2) return 'none';
      if (on && r >= RIM_FROM)
        rim.add(Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS);
      if (r > CORE_TO) continue;
      core++;
      if (on) coreInk++;
    }
  if (rim.size < MIN_SECTORS) return 'none';
  const share = coreInk / core;
  if (share <= CORE.none) return '○';
  return share >= CORE.ring ? '◎' : null;
}
