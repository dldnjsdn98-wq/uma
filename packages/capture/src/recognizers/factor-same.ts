/**
 * 스크롤로 설명된 목록이 정말 같은 목록인지, 앞에서 본 카드와 이름 그림을 견줘 확인하기(순수, D492).
 * 칸의 모양과 간격은 누구의 목록이든 같아, 패널에 가려 두세 줄만 보이면 다른 사람의 목록도 스크롤로 설명된다
 */
import type { RgbaPixels } from '@uma/schema/capture';

/** 그림이 이만큼도 달라지지 않았으면 멈춰 있는 화면이라 견줄 것이 없다(`FrameInfo.scroll.error`) */
export const STILL = 3;
/** 썸네일(`cropThumb`)에서 이름이 놓인 가로 자리와, 이름 폭에 대한 썸네일의 폭 */
export const THUMB = { left: 0.12, width: 1.2 };
/** 같은 이름의 상관은 0.87 이상, 다른 이름은 98%가 0.78 이하였다(공개 캡처 204칸) */
const SAME_NAME = 0.82;
/** 자른 자리가 어긋나는 만큼 */
const SLIP = 2;
/** 어긋나 본 자리. 대개 제자리에서 맞으므로 가까운 것부터 본다 */
const SLIPS = [-2, -1, 0, 1, 2]
  .flatMap((dy) => [-2, -1, 0, 1, 2].map((dx) => ({ dx, dy })))
  .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));

const gray = (p: RgbaPixels): Float64Array =>
  Float64Array.from({ length: p.width * p.height }, (_, i) => {
    const [r, g, b] = [p.data[i * 4]!, p.data[i * 4 + 1]!, p.data[i * 4 + 2]!];
    return r * 0.299 + g * 0.587 + b * 0.114;
  });

/** 두 썸네일의 이름이 같은 그림인지. ratio = 이름 칸의 세로/가로 */
export function sameName(a: RgbaPixels, b: RgbaPixels, ratio: number): boolean {
  const unit = a.width / THUMB.width;
  const x0 = Math.round(unit * THUMB.left);
  const x1 = Math.round(x0 + unit) - SLIP;
  const y1 = Math.min(a.height, b.height, Math.round(unit * ratio)) - SLIP;
  const [pa, pb] = [gray(a), gray(b)];
  const match = (dx: number, dy: number): number => {
    let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
    for (let y = SLIP; y < y1; y++)
      for (let x = x0 + SLIP; x < x1; x++) {
        const u = pa[y * a.width + x]!;
        const v = pb[(y + dy) * b.width + x + dx]!;
        n++;
        sa += u;
        sb += v;
        saa += u * u;
        sbb += v * v;
        sab += u * v;
      }
    const spread = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
    return spread > 0 ? (sab - (sa * sb) / n) / Math.sqrt(spread) : 0;
  };
  return SLIPS.some(({ dx, dy }) => match(dx, dy) >= SAME_NAME);
}
