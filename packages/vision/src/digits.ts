/**
 * 육성 화면 숫자 읽기(T15 HUD): 이진화한 칸에서 숫자 덩어리만 골라 게임 숫자 글꼴의 본과 모양으로 견준다.
 * 글자 인식 엔진과 상관없이 같은 결과가 나온다. 본과 충분히 닮지 않으면 sure가 false이고, 그때는 image(테두리·점선·
 * 작은 글자를 지운 숫자만의 그림)를 글자 인식에 넘긴다. 순수 계산(DOM 없음).
 */
import type { RgbaImage } from './image.ts';

/** 본의 칸 수(가로 × 세로) */
export const COLS = 10;
const ROWS = 14;
/** binarizeForOcr가 둘레에 두는 흰 여백 */
const PAD = 8;
/** 숫자 높이는 칸 높이의 이만큼 이상 */
const MIN_HEIGHT = 0.35;
/** 이보다 홀쭉하면 세로 줄(칸 테두리). 숫자 1은 0.6쯤이다 */
const MIN_ASPECT = 0.2;
/** 가장 큰 숫자의 이만큼은 되어야 같은 줄의 숫자('턴' 같은 작은 글자를 뺀다) */
const SAME_SIZE = 0.85;
/** 숫자 하나의 보통 폭(높이 대비)과, 이보다 넓으면 두 숫자가 붙은 것 */
const DIGIT_ASPECT = 0.66;
const MERGED_ASPECT = 0.95;
/**
 * 본과의 차이가 MAX_ERROR 이하이고 두 번째 후보와 MIN_MARGIN 이상 벌어져야 확실하다. 실기기 프레임(태블릿·폴드, 원본·
 * 압축·폭 540)에서 맞는 본과의 차이는 0.2 이하, 두 번째와의 간격은 0.07 이상이었다.
 */
const MAX_ERROR = 0.2;
const MIN_MARGIN = 0.07;
/** 아주 작은 숫자(목표 칸, 높이 12px)의 기준: 둥근 숫자끼리 붙어 갈라 읽으면 맞는 본과도 0.24까지 벌어진다(D331) */
const SMALL_LIMITS = { error: 0.25, margin: 0.06 };

/** 0~9의 본: 폭/높이 비와 칸마다 잉크 비율(16진수 한 자리, 행 우선). 실기기 프레임의 숫자를 평균한 것 */
const DIGITS: readonly { aspect: number; cells: string }[] = [
  {
    aspect: 0.669,
    cells:
      '005aee94000bffffff816ff954aff5bfd1002cf9ffb0001bfbffa0000afeff900009ffffa00009ffffb0000affffc0001bfeefd1002cf99ff934aff72effffffc1029effe910',
  },
  {
    aspect: 0.62,
    cells:
      '8efffa10005defff40000338ff50000005ff50000006ff50000005ff50000007ff50000007ff50000008ff50000008ff50000008ff7000345cffa443effffffffdbffffffffb',
  },
  {
    aspect: 0.616,
    cells:
      '158cfe96009fffffffb1377314bfe70000004ffb0000005efb000001bfe500000aff800001affc10000affb100019ffb200019ffd10000affe522221fffffffffebffffffffd',
  },
  {
    aspect: 0.612,
    cells:
      '268dfea710bfffffffc3266115bff70000002ffa0000006ff700477affc303effffd1001789effc30000007ff90000002fff0000004ffd577667dff8efffffff9159abda9200',
  },
  {
    aspect: 0.76,
    cells:
      '000004ef6000000bff8000008fff800003efff90001dfaef90007fe4df9004ff51df901cfb01df90aff733efc1effeddfffcdffffffffd244444efb2000001dfa0000000af70',
  },
  {
    aspect: 0.628,
    cells:
      '5deeeeffc38ffeeeeea28ff81111008ff70000008ff80000007ffeaa93103bddffff91013356dfe80000003fff0000001eff0000006ffe587668eff7ffffffff9059adca9300',
  },
  {
    aspect: 0.674,
    cells:
      '0049dfe96018ffffffc14ffc6136109fe3000000bfb1010000efd7ccb610ffffffffd3ffd6348ffaffa0000cffefa0000bffbfd2001dfe8ff9327ffb1effffffe303aeffec20',
  },
  {
    aspect: 0.623,
    cells:
      'dddffffffdceeeeeefff2333336ffe0000009fe6000003dfb0000006ff8000000efe0000008ff7000003ffb000000bff6000003efd2000019ff4000003eff1000003de300000',
  },
  {
    aspect: 0.679,
    cells:
      '018bffb8101dffffffd18fe7228ef8cfc0002df98fd5006ef81dfe89ffd101cffffc100affffff90aff8029ff7ffb0001bfeffb0000bffcfe7668efc5dffffffd4039aeea930',
  },
  {
    aspect: 0.641,
    cells:
      '028cffa7104effffffc2bff7138ff8ffb0000cfdff90000bfeffb0000bffbff8569eff3dfffffffe0179999dfd0000001dfb0000018ff613566bffa12bfffffa2007cdba4200',
  },
];
/** 글자 하나의 본 */
export interface GlyphTemplate {
  aspect: number;
  cells: number[];
}
export const parseGlyphs = (
  glyphs: readonly { aspect: number; cells: string }[],
): GlyphTemplate[] =>
  glyphs.map((d) => ({
    aspect: d.aspect,
    cells: Array.from(d.cells, (c) => parseInt(c, 16) / 15),
  }));
const TEMPLATES = parseGlyphs(DIGITS);

/** 덩어리의 자리(끝 포함) */
export interface Blob {
  id: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const widthOf = (b: Blob) => b.right - b.left + 1;
export const heightOf = (b: Blob) => b.bottom - b.top + 1;

export interface DigitRead {
  /** 모양으로 읽은 숫자. 숫자로 보이는 덩어리가 없으면 '' */
  text: string;
  /** 모든 숫자가 본과 충분히 닮았는지 */
  sure: boolean;
  /** 숫자만 남긴 그림(검은 글자·흰 바탕, 넉넉한 여백). 숫자가 없으면 null */
  image: RgbaImage | null;
}

/** 이어진 검은 픽셀(8방향)을 덩어리로 묶는다. label은 픽셀마다 덩어리 번호(0 = 바탕) */
export function findBlobs(bin: RgbaImage): { blobs: Blob[]; label: Int32Array } {
  const { width, height, data } = bin;
  const label = new Int32Array(width * height);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  const visit = (i: number, id: number) => {
    if (label[i] || data[i * 4]! >= 128) return;
    label[i] = id;
    stack.push(i);
  };
  for (let i = 0; i < label.length; i++) {
    const id = blobs.length + 1;
    visit(i, id);
    if (!stack.length) continue;
    const b: Blob = { id, left: width, right: 0, top: height, bottom: 0 };
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % width;
      const y = (p - x) / width;
      b.left = Math.min(b.left, x);
      b.right = Math.max(b.right, x);
      b.top = Math.min(b.top, y);
      b.bottom = Math.max(b.bottom, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++)
          visit(v * width + u, id);
    }
    blobs.push(b);
  }
  return { blobs, label };
}

/** 칸 가장자리에 닿지 않은 덩어리인지 */
const isInner = (b: Blob, width: number, height: number) =>
  b.left > PAD && b.top > PAD && b.right < width - PAD - 1 && b.bottom < height - PAD - 1;

/** 숫자로 볼 덩어리(왼쪽부터). 칸 가장자리에서 잘린 조각·테두리·작은 글자는 뺀다 */
function digitBlobs(blobs: readonly Blob[], width: number, height: number): Blob[] {
  const inner = blobs.filter(
    (b) =>
      isInner(b, width, height) &&
      heightOf(b) >= (height - 2 * PAD) * MIN_HEIGHT &&
      widthOf(b) >= heightOf(b) * MIN_ASPECT,
  );
  const tallest = Math.max(0, ...inner.map(heightOf));
  return inner.filter((b) => heightOf(b) >= tallest * SAME_SIZE).sort((a, b) => a.left - b.left);
}

/** 흐려서 붙은 숫자를 잉크가 가장 적은 열에서 나눈다 */
function splitMerged(b: Blob, inkAt: (x: number, y: number) => boolean): Blob[] {
  const w = widthOf(b);
  const h = heightOf(b);
  const n = Math.round(w / (h * DIGIT_ASPECT));
  if (n < 2 || w <= h * MERGED_ASPECT) return [b];
  const ink = (x: number) => {
    let s = 0;
    for (let y = b.top; y <= b.bottom; y++) if (inkAt(x, y)) s++;
    return s;
  };
  const out: Blob[] = [];
  let left = b.left;
  for (let k = 1; k < n; k++) {
    const centre = b.left + (w * k) / n;
    let cut = Math.round(centre);
    let least = Infinity;
    for (let x = Math.round(centre - h * 0.16); x <= centre + h * 0.16; x++) {
      // 잉크가 같으면 가운데에 가까운 열
      const cost = ink(x) + Math.abs(x - centre) * 0.05;
      if (cost < least) {
        least = cost;
        cut = x;
      }
    }
    out.push({ ...b, left, right: cut - 1 });
    left = cut + 1;
  }
  return [...out, { ...b, left }];
}

/** 덩어리를 본과 같은 칸으로 줄인 잉크 비율(0~1) */
export function sampleCells(b: Blob, inkAt: (x: number, y: number) => boolean): number[] {
  const w = widthOf(b);
  const h = heightOf(b);
  const SUB = 4;
  const cells: number[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      let s = 0;
      for (let v = 0; v < SUB; v++)
        for (let u = 0; u < SUB; u++) {
          const x = b.left + Math.floor(((c + (u + 0.5) / SUB) * w) / COLS);
          const y = b.top + Math.floor(((r + (v + 0.5) / SUB) * h) / ROWS);
          if (inkAt(x, y)) s++;
        }
      cells.push(s / (SUB * SUB));
    }
  return cells;
}

/** 가장 닮은 본의 번호와 확실한지 */
export function matchGlyph(
  templates: readonly GlyphTemplate[],
  cells: readonly number[],
  aspect: number,
  limits = { error: MAX_ERROR, margin: MIN_MARGIN },
): { digit: number; sure: boolean } {
  const scored = templates
    .map((t, digit) => {
      const diff = t.cells.reduce((s, v, i) => s + Math.abs(v - cells[i]!), 0) / cells.length;
      return { digit, error: diff + Math.abs(t.aspect - aspect) / 2 };
    })
    .sort((a, b) => a.error - b.error);
  const [first, second] = scored as [(typeof scored)[0], (typeof scored)[0]];
  return {
    digit: first.digit,
    sure: first.error <= limits.error && second.error - first.error >= limits.margin,
  };
}

/** 고른 덩어리만 옮긴 그림. 엔진이 글자를 놓치지 않게 둘레에 숫자 높이의 절반쯤 여백을 둔다 */
function digitsImage(blobs: readonly Blob[], label: Int32Array, width: number): RgbaImage {
  const left = Math.min(...blobs.map((b) => b.left));
  const right = Math.max(...blobs.map((b) => b.right));
  const top = Math.min(...blobs.map((b) => b.top));
  const bottom = Math.max(...blobs.map((b) => b.bottom));
  const pad = Math.max(PAD, Math.round((bottom - top + 1) / 2));
  const ids = new Set(blobs.map((b) => b.id));
  const W = right - left + 1 + pad * 2;
  const H = bottom - top + 1 + pad * 2;
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      if (!ids.has(label[y * width + x]!)) continue;
      const o = ((y - top + pad) * W + x - left + pad) * 4;
      data[o] = data[o + 1] = data[o + 2] = 0;
    }
  return { width: W, height: H, data };
}

/** '/'나 '%'의 빗금: 왼쪽 위와 오른쪽 아래가 비었다. 그런 숫자는 없다. 동그라미 둘은 작아서 이미 빠져 있다 */
function isSlash(cells: readonly number[]): boolean {
  let s = 0;
  for (let k = 0; k < COLS; k++) {
    const [row, last] = k < COLS / 2 ? [0, 1] : [ROWS - 2, ROWS - 1];
    s += cells[row! * COLS + k]! + cells[last! * COLS + k]!;
  }
  return s / (COLS * 2) <= 0.05;
}

/** '%'의 본(태블릿 캡처의 평균)과, 숫자 높이 대비 폭: 보통 메뉴와 섬 합숙(D203) */
const PERCENT = parseGlyphs([
  {
    aspect: 1.05,
    cells:
      '1ce70097008ffe11ea00ceaf46f500ea4f4be300db5f9fb000afffef50004ffdff7a900463fffff60005fffdfc000afbf48f002dc5f48f005f72fced009e20cff7008a003981',
  },
])[0]!;
const PERCENT_WIDTHS = [0.83, 1.05] as const;
/** 붙어 보일 때 앞 숫자와의 사이(숫자 높이 대비) */
const PERCENT_GAP = 0.06;

/**
 * 맨 끝의 '%'가 시작하는 열. 없으면 null. 흐리면 빗금과 동그라미뿐 아니라 앞의 숫자까지 한 덩어리로 붙으므로(1/4픽셀만
 * 밀려도 그렇다, D330) 덩어리가 아니라 자리와 모양으로 찾는다
 */
function percentStart(bin: RgbaImage, blobs: readonly Blob[], height: number): number | null {
  const inner = blobs.filter(
    (b) => isInner(b, bin.width, bin.height) && heightOf(b) >= height * 0.3,
  );
  const right = Math.max(...inner.map((b) => b.right));
  const top = Math.min(...inner.map((b) => b.top));
  const bottom = Math.max(...inner.map((b) => b.bottom));
  const inkAt = (x: number, y: number) => bin.data[(y * bin.width + x) * 4]! < 128;
  let best = { error: MAX_ERROR, left: null as number | null };
  for (const w of PERCENT_WIDTHS) {
    const left = Math.round(right + 1 - w * height);
    if (left <= PAD) continue;
    const rowHasInk = (y: number) => {
      for (let x = left; x <= right; x++) if (inkAt(x, y)) return true;
      return false;
    };
    const box: Blob = { id: 0, left, right, top, bottom };
    while (box.top < box.bottom && !rowHasInk(box.top)) box.top++;
    while (box.bottom > box.top && !rowHasInk(box.bottom)) box.bottom--;
    const cells = sampleCells(box, inkAt);
    const diff =
      PERCENT.cells.reduce((s, v, i) => s + Math.abs(v - cells[i]!), 0) / cells.length +
      Math.abs(PERCENT.aspect - widthOf(box) / heightOf(box)) / 2;
    if (diff < best.error) best = { error: diff, left };
  }
  return best.left;
}

/** from 열부터 오른쪽을 지운 그림 */
function erasedFrom(bin: RgbaImage, from: number): RgbaImage {
  const data = new Uint8ClampedArray(bin.data);
  for (let y = 0; y < bin.height; y++)
    data.fill(255, (y * bin.width + from) * 4, (y + 1) * bin.width * 4);
  return { ...bin, data };
}

/**
 * `binarizeForOcr`의 결과(검은 글자·흰 바탕)에서 숫자를 읽는다. 숫자가 칸 끝에 닿지 않게 넉넉히 자른 칸이어야 한다.
 * percent: 뒤에 '%'가 붙는 칸이다. 숫자만큼 크거나(섬 합숙) 숫자에 붙은 '%'를 숫자로 보지 않는다.
 * slash: 앞에 '/'가 붙는 칸이다. 맨 앞이 '/'가 아니면 앞자리를 잃은 것일 수 있어 읽지 않는다.
 * small: 아주 작은 숫자라 기준을 늦춘다. 자릿수와 폭을 따로 확인하는 칸에만 쓴다
 */
export function readDigits(
  bin: RgbaImage,
  { percent = false, slash = false, small = false } = {},
): DigitRead {
  let { blobs, label } = findBlobs(bin);
  let kept = digitBlobs(blobs, bin.width, bin.height);
  if (percent && kept.length) {
    const height = Math.max(...kept.map(heightOf));
    const at = percentStart(bin, blobs, height);
    if (at !== null) {
      ({ blobs, label } = findBlobs(erasedFrom(bin, Math.round(at - PERCENT_GAP * height))));
      kept = digitBlobs(blobs, bin.width, bin.height);
    }
  }
  const slashAt = (b: Blob | undefined) =>
    !!b && isSlash(sampleCells(b, (x, y) => label[y * bin.width + x] === b.id));
  if (percent && slashAt(kept.at(-1))) kept.pop();
  if (slash) kept = slashAt(kept[0]) ? kept.slice(1) : [];
  if (!kept.length) return { text: '', sure: false, image: null };
  let text = '';
  let sure = true;
  for (const blob of kept) {
    const inkAt = (x: number, y: number) => label[y * bin.width + x] === blob.id;
    for (const b of splitMerged(blob, inkAt)) {
      const m = matchGlyph(
        TEMPLATES,
        sampleCells(b, inkAt),
        widthOf(b) / heightOf(b),
        small ? SMALL_LIMITS : undefined,
      );
      text += m.digit;
      sure &&= m.sure;
    }
  }
  return { text, sure, image: digitsImage(kept, label, bin.width) };
}
