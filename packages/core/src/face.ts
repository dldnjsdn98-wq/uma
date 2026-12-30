/**
 * 훈련 메뉴의 서포트 얼굴을 숫자로 바꾸고 견준다(T29 D1). 게임은 인물마다 같은 얼굴 그림 하나를 쓴다: 누구인지는 모르고,
 * 두 얼굴이 같은 인물인지만 안다. 얼굴을 자르는 자리와 색은 capture가 주고, 견주기는 domain도 쓰므로 여기에 둔다
 */
import { base64ToBytes, bytesToBase64 } from './base64.ts';

/** 자르는 방법이나 담는 모양이 바뀌면 올린다. 판이 다른 서명은 견주지 않는다 */
const VERSION = 1;
/** 한 변의 칸 수와, 얼굴 가운데에서 끝까지의 거리(게임 열 폭 대비) */
const SIZE = 28;
const HALF = 0.064;

/** 서명의 칸 하나: 얼굴 가운데에서의 자리와 크기(게임 열 폭 대비) */
export interface FaceCell {
  x: number;
  y: number;
  size: number;
}
/** 둥근 얼굴 안쪽에서 유형 표시(왼쪽 위), `!`(오른쪽 위), 게이지(아래)를 뺀 칸들 */
const GRID: readonly (FaceCell & { col: number; row: number })[] = Array.from(
  { length: SIZE * SIZE },
  (_, i) => {
    const [col, row] = [i % SIZE, Math.floor(i / SIZE)];
    const size = (2 * HALF) / SIZE;
    return { col, row, size, x: (col + 0.5) * size - HALF, y: (row + 0.5) * size - HALF };
  },
).filter(
  ({ x, y }) =>
    Math.hypot(x, y) < 0.06 &&
    !(x < -0.028 && y < -0.026) &&
    !(x > 0.03 && y < -0.033) &&
    y < 0.042,
);
export const FACE_CELLS: readonly FaceCell[] = GRID;
/** 격자의 자리 → 칸 번호. 없는 칸은 -1 */
const INDEX = new Int16Array(SIZE * SIZE).fill(-1);
GRID.forEach(({ col, row }, i) => (INDEX[row * SIZE + col] = i));
const isTop = (i: number) => GRID[i]!.row < SIZE / 2;
const TOP = GRID.filter((_, i) => isTop(i)).length;

/** 가려진 칸의 첫 바이트. 밝기는 0~250이다 */
const HIDDEN = 255;
/**
 * 견줄 수 있는 칸이 전체에서도 위쪽 절반에서도 이만큼은 있어야 한다. 태블릿 실측에서 왼쪽·오른쪽·위 절반만으로도 갈렸지만, 아래
 * 절반(교복)만으로는 다른 인물이 같은 인물보다 가까운 때가 있었다
 */
const MIN_SEEN = 0.6;
/** 얼굴 자리가 어긋났을 때 옮겨 보는 칸 수. 두 칸이면 폭 720 화면에서 6px까지 맞는다 */
const SHIFT = 2;
/** 한 칸의 색 차이는 이만큼까지만 센다: 비치는 배경과 반짝임이 전체를 흔들지 않게 */
const MAX_DIFF = 60;

type Rgb = readonly [number, number, number];

/** sRGB → CIE L*a*b*(D65) */
function toLab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;
  }) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const enough = (all: number, top: number) => all >= GRID.length * MIN_SEEN && top >= TOP * MIN_SEEN;

/** `FACE_CELLS` 순서의 색(0~255, 가려졌으면 null)을 서명으로. 가려진 칸이 많아 견줄 수 없으면 null */
export function encodeFace(colors: readonly (Rgb | null)[]): string | null {
  const bytes = new Uint8Array(GRID.length * 3);
  let all = 0;
  let top = 0;
  GRID.forEach((_, i) => {
    const color = colors[i];
    if (!color) {
      bytes[i * 3] = HIDDEN;
      return;
    }
    all++;
    if (isTop(i)) top++;
    const [l, a, b] = toLab(color);
    bytes.set([Math.round(l * 2.5), Math.round(a) + 128, Math.round(b) + 128], i * 3);
  });
  return enough(all, top) ? `${VERSION}:${bytesToBase64(bytes)}` : null;
}

function decode(face: string): Uint8Array | null {
  const prefix = `${VERSION}:`;
  if (!face.startsWith(prefix)) return null;
  try {
    const bytes = base64ToBytes(face.slice(prefix.length));
    return bytes.length === GRID.length * 3 ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * 두 서명의 색 차이(0 = 같은 그림). 조금씩 옮겨 보아 가장 가까운 값이다. 판이 다르거나, 모양이 깨졌거나, 함께 보이는 칸이
 * 모자라면 null
 */
export function faceDistance(a: string, b: string): number | null {
  const [p, q] = [decode(a), decode(b)];
  if (!p || !q) return null;
  let best: number | null = null;
  for (let dy = -SHIFT; dy <= SHIFT; dy++)
    for (let dx = -SHIFT; dx <= SHIFT; dx++) {
      let sum = 0;
      let all = 0;
      let top = 0;
      for (let i = 0; i < GRID.length; i++) {
        const col = GRID[i]!.col + dx;
        const row = GRID[i]!.row + dy;
        if (col < 0 || row < 0 || col >= SIZE || row >= SIZE) continue;
        const j = INDEX[row * SIZE + col]!;
        if (j < 0 || p[i * 3] === HIDDEN || q[j * 3] === HIDDEN) continue;
        all++;
        if (isTop(i)) top++;
        const d =
          Math.abs(p[i * 3]! - q[j * 3]!) / 2.5 +
          Math.abs(p[i * 3 + 1]! - q[j * 3 + 1]!) +
          Math.abs(p[i * 3 + 2]! - q[j * 3 + 2]!);
        sum += Math.min(d, MAX_DIFF);
      }
      if (enough(all, top) && (best === null || sum / all < best)) best = sum / all;
    }
  return best;
}

/**
 * 태블릿 실측(폭 720): 같은 인물은 바로 맞으면 15.0 이하, 6px까지 어긋나면 18.6 이하. 다른 인물은 20.0 이상이다(33명. 가장
 * 가까운 짝은 골드 시티와 나리타 탑 로드). 틀리게 같다고 하지 않게 그 아래에서 자른다. 더 어긋나면 같은 인물도 26까지 가므로
 * '다름'도 어긋난 근거로는 쓰지 않는다
 */
const SAME = 17;
const DIFFERENT = 24;

/** 같은 인물의 얼굴인지. 그 사이거나 견줄 수 없으면 null(모름) */
export function sameFace(a: string, b: string): boolean | null {
  const d = faceDistance(a, b);
  return d === null ? null : d <= SAME ? true : d >= DIFFERENT ? false : null;
}
