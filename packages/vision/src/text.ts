/**
 * 글자 영역 도우미(T15 육성 화면): OCR 전 이진화, 영역 서명(바뀌었을 때만 다시 읽기), 막대 채움 비율.
 * 순수 계산(DOM 없음).
 */
import type { RgbaImage } from './image.ts';
import { resampleRegion } from './image.ts';

/**
 * OCR용 이진화: 회색조 → (작으면 확대) → Otsu 문턱 → 배경이 흰색이 되게(많은 쪽 = 배경) 검은 글자로.
 * targetHeight(기본 48px)보다 낮은 영역은 최대 3배까지 키운다. 둘레에 흰 여백 8px.
 */
export function binarizeForOcr(img: RgbaImage, targetHeight = 48): RgbaImage {
  const scale = Math.min(3, Math.max(1, targetHeight / Math.max(1, img.height)));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const src =
    scale > 1.05
      ? resampleRegion(img, 4, { x: 0, y: 0, width: img.width, height: img.height }, w, h)
      : img.data;
  const sw = scale > 1.05 ? w : img.width;
  const sh = scale > 1.05 ? h : img.height;
  const gray = new Uint8Array(sw * sh);
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < sw * sh; i++) {
    const g = Math.round(src[i * 4]! * 0.299 + src[i * 4 + 1]! * 0.587 + src[i * 4 + 2]! * 0.114);
    gray[i] = g;
    hist[g]!++;
  }
  const t = otsu(hist, sw * sh);
  let dark = 0;
  for (let i = 0; i < gray.length; i++) if (gray[i]! <= t) dark++;
  // 많은 쪽이 배경: 어두운 쪽이 적으면 어두운 것이 글자
  const inkIsDark = dark <= gray.length / 2;
  const pad = 8;
  const W = sw + pad * 2;
  const H = sh + pad * 2;
  const out = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const g = gray[y * sw + x]!;
      const ink = inkIsDark ? g <= t : g > t;
      if (!ink) continue;
      const o = ((y + pad) * W + x + pad) * 4;
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
    }
  return { width: W, height: H, data: out };
}

function otsu(hist: readonly number[], total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let at = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]!;
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      at = i;
    }
  }
  return at;
}

/** 영역 서명: 32×6 칸 평균 밝기(0~255). 같은 글자면 거의 같다 */
export function regionSignature(img: RgbaImage, cols = 32, rows = 6): Uint8Array {
  const out = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * img.width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * img.width) / cols));
      const y0 = Math.floor((r * img.height) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * img.height) / rows));
      let s = 0;
      let n = 0;
      const step = Math.max(1, Math.floor((x1 - x0) / 6));
      for (let y = y0; y < Math.min(y1, img.height); y += step)
        for (let x = x0; x < Math.min(x1, img.width); x += step) {
          const o = (y * img.width + x) * 4;
          s += img.data[o]! * 0.299 + img.data[o + 1]! * 0.587 + img.data[o + 2]! * 0.114;
          n++;
        }
      out[r * cols + c] = n ? Math.round(s / n) : 0;
    }
  return out;
}

/** 서명 차이(칸별 절대차 평균, 0~255). 길이가 다르면 255 */
export function signatureDiff(
  a: Uint8Array | null | undefined,
  b: Uint8Array | null | undefined,
): number {
  if (!a || !b || a.length !== b.length || !a.length) return 255;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
  return s / a.length;
}

/** 서명 칸별 절대차의 최댓값(0~255). 글자 한 자만 바뀌어도 커진다. 길이가 다르면 255 */
export function signatureMaxDiff(
  a: Uint8Array | null | undefined,
  b: Uint8Array | null | undefined,
): number {
  if (!a || !b || a.length !== b.length || !a.length) return 255;
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

/**
 * 채도 높은 바탕(띠·단추) 위 흰 글씨용 이진화: 밝고(가장 어두운 채널 ≥ minValue) 무채색에 가까운
 * (최대−최소 ≤ maxSaturation) 픽셀을 잉크로. 높이 targetHeight로 부드럽게 키우고 여백 8px.
 * 실기기 이벤트 제목(연두·분홍 띠)·기분 단추(크림색 글자)에서 Otsu는 띠와 배경 장면을 가르고,
 * 흰색만(>225) 보면 안티에일리어싱 글자가 조각난다.
 */
export function binarizeWhitish(
  img: RgbaImage,
  minValue = 170,
  maxSaturation = 60,
  targetHeight = 48,
): RgbaImage {
  const scale = Math.min(3, Math.max(1, targetHeight / Math.max(1, img.height)));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const src =
    scale > 1.05
      ? resampleRegion(img, 4, { x: 0, y: 0, width: img.width, height: img.height }, w, h)
      : img.data;
  const sw = scale > 1.05 ? w : img.width;
  const sh = scale > 1.05 ? h : img.height;
  const pad = 8;
  const W = sw + pad * 2;
  const out = new Uint8ClampedArray(W * (sh + pad * 2) * 4).fill(255);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      const r = src[i]!;
      const g = src[i + 1]!;
      const b = src[i + 2]!;
      const lo = Math.min(r, g, b);
      if (lo < minValue || Math.max(r, g, b) - lo > maxSaturation) continue;
      const o = ((y + pad) * W + x + pad) * 4;
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
    }
  return { width: W, height: sh + pad * 2, data: out };
}

/** 연두 띠 바탕 픽셀인가(메인 시나리오 이벤트의 제목 띠 rgb(115~150, 209~229, 26~52)) */
const isGreenBand = (r: number, g: number, b: number) => g >= 150 && g > r && g - b >= 90;
/** 연두 띠로 보는 바탕의 최소 비율. 띠 오른쪽 밖의 풀밭만으로는 넘지 않는다 */
const GREEN_BAND_MIN = 0.35;
/** 연두 바탕 위 흰 글자의 농도: 가장 어두운 채널(파랑)이 이 값이면 바탕, 뒤의 값이면 글자 */
const GREEN_INK = [110, 235] as const;

/**
 * 연두 띠 위 흰 글자를 흰 바탕의 검은 글자로(D165). 연두는 파랑 채널이 거의 0이라 획 가장자리가 조금만 섞여도 채도가
 * 커져 `binarizeWhitish`에서는 획이 끊긴다. 파랑 채널로 농도를 재어 가장자리를 회색으로 남긴다. 띠 오른쪽 밖의 배경과
 * 왼쪽 끝에 걸친 그림은 지운다. 연두 띠가 아니면 null. 여백은 `binarizeForOcr`와 같다
 */
export function inkOnGreenBand(img: RgbaImage, targetHeight = 72): RgbaImage | null {
  let band = 0;
  for (let i = 0; i < img.data.length; i += 4)
    if (isGreenBand(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!)) band++;
  if (band < img.width * img.height * GREEN_BAND_MIN) return null;
  const scale = Math.min(3, Math.max(1, targetHeight / Math.max(1, img.height)));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const src =
    w === img.width
      ? img.data
      : resampleRegion(img, 4, { x: 0, y: 0, width: img.width, height: img.height }, w, h);
  const [paper, ink] = GREEN_INK;
  const alpha = new Float32Array(w * h);
  let end = 0;
  /** 왼쪽 끝부터 이어진, 글자가 있는 열의 수 */
  let edge = 0;
  for (let x = 0; x < w; x++) {
    let inBand = 0;
    let marks = 0;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      const [r, g, b] = [src[i]!, src[i + 1]!, src[i + 2]!];
      if (isGreenBand(r, g, b)) inBand++;
      const a = Math.min(1, Math.max(0, (Math.min(r, g, b) - paper) / (ink - paper)));
      alpha[y * w + x] = a;
      if (a > 0.2) marks++;
    }
    if (inBand >= h * 0.9) end = x + 1;
    if (marks && edge === x) edge = x + 1;
  }
  // 왼쪽 끝에 닿은 것은 띠 앞의 그림이다(글자는 떨어져 있다). 글자 하나보다 넓으면 글자로 보고 둔다
  const start = edge < h * 0.6 ? edge : 0;
  const pad = 8;
  const W = w + pad * 2;
  const out = new Uint8ClampedArray(W * (h + pad * 2) * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = start; x < end; x++) {
      const v = 255 * (1 - alpha[y * w + x]!);
      out.fill(v, ((y + pad) * W + x + pad) * 4, ((y + pad) * W + x + pad) * 4 + 3);
    }
  return { width: W, height: h + pad * 2, data: out };
}

/** 결과 창에서 오른 값을 적는 주황 글자(rgb(255, 110, 50) 안팎)인가 */
const isResultOrange = (r: number, g: number, b: number) =>
  r >= 225 && g >= 70 && g <= 165 && b <= 110 && r - g >= 80 && g - b >= 15;
/** 결과 창으로 보는 주황 글자의 최소 비율. 실기기의 결과 창은 0.011 이상, 대화 창은 0이었다 */
const RESULT_ORANGE_MIN = 0.003;
/** 말풍선 안쪽의 밝기(가장 어두운 채널). 반투명이라 뒤의 장면이 조금 비친다 */
const BUBBLE_MIN = 185;
/** 말풍선의 가장자리로 보려면 이만큼(그림 폭 대비) 밝은 픽셀이 이어져야 한다 */
const BUBBLE_RUN = 0.03;

/**
 * 이벤트 결과 창("「X」의 힌트 Lv이 2 올랐다")의 글자만 흰 바탕에 남긴다(D186). 결과 창에는 주황 글자가 있고 대화 창에는
 * 없다: 주황 글자가 없으면 null. 밝기로 나누면(`binarizeForOcr`) 뒤의 장면이 어두울 때 주황 글자가 바탕으로 넘어가
 * 사라지므로, 갈색과 주황이 모두 어두운 파랑 채널로 잰다. 말풍선 밖과 주황 글자 줄의 위아래는 지운다
 */
export function resultInk(img: RgbaImage): RgbaImage | null {
  const { data, width, height } = img;
  let orange = 0;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4)
      if (isResultOrange(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    orange += n;
    if (n < 3) continue;
    top = Math.min(top, y);
    bottom = y;
  }
  if (orange < width * height * RESULT_ORANGE_MIN) return null;
  // 주황 글자가 없는 줄에는 오른 값이 없다. 갈색 글자가 조금 더 크므로 위아래로 여유를 둔다
  const slack = Math.round(width * 0.015);
  const need = Math.max(4, Math.round(width * BUBBLE_RUN));
  /** 한쪽 끝에서 들어가며 말풍선이 시작되는 자리. 없으면 -1 */
  const edge = (y: number, from: number, step: 1 | -1) => {
    let run = 0;
    for (let x = from; x >= 0 && x < width; x += step) {
      const i = (y * width + x) * 4;
      run = Math.min(data[i]!, data[i + 1]!, data[i + 2]!) >= BUBBLE_MIN ? run + 1 : 0;
      if (run >= need) return x - step * (need - 1);
    }
    return -1;
  };
  const out = new Uint8ClampedArray(data.length).fill(255);
  for (let y = Math.max(0, top - slack); y <= Math.min(height - 1, bottom + slack); y++) {
    const left = edge(y, 0, 1);
    if (left < 0) continue;
    const right = edge(y, width - 1, -1);
    for (let x = left; x <= right; x++) {
      const i = (y * width + x) * 4;
      const v = Math.min(255, Math.max(0, ((data[i + 2]! - 80) / 110) * 255));
      out[i] = out[i + 1] = out[i + 2] = v;
    }
  }
  return { width, height, data: out };
}

/**
 * 이진화된 그림(검정 글자·흰 바탕)에서 긴 가로 검정 줄(테두리·밑줄)을 지운다: 한 행에서 폭의 minFraction 이상 이어진
 * 검정 구간을 흰색으로. 글자 획은 그보다 짧다(T15 체력 글자: 막대 아래 테두리가 글자를 가로지른다)
 */
export function stripHorizontalLines(img: RgbaImage, minFraction = 0.12): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  const minRun = Math.max(2, Math.round(img.width * minFraction));
  for (let y = 0; y < img.height; y++) {
    let x = 0;
    while (x < img.width) {
      if (data[(y * img.width + x) * 4]! >= 128) {
        x++;
        continue;
      }
      let e = x;
      while (e < img.width && data[(y * img.width + e) * 4]! < 128) e++;
      if (e - x >= minRun)
        for (let k = x; k < e; k++) {
          const o = (y * img.width + k) * 4;
          data[o] = data[o + 1] = data[o + 2] = 255;
        }
      x = e;
    }
  }
  return { width: img.width, height: img.height, data };
}

/**
 * 가로 막대 채움 비율 0~100(체력 막대): 세로 가운데 줄에서 채도(최대−최소)가 minSaturation 이상이고
 * 밝기(최대 채널)가 minValue 이상인 열의 비율. 채워진 부분은 밝은 색, 빈 부분은 회색이나 어두운 색이라고 본다.
 * 막대가 안 보이면(그런 열이 전혀 없음) 0.
 */
export function barFill(img: RgbaImage, minSaturation = 50, minValue = 180): number {
  const filled = filledColumns(img, minSaturation, minValue);
  return Math.round((filled / Math.max(1, img.width)) * 100);
}

function filledColumns(img: RgbaImage, minSaturation = 50, minValue = 180): number {
  const y0 = Math.floor(img.height * 0.3);
  const y1 = Math.max(y0 + 1, Math.ceil(img.height * 0.7));
  let filled = 0;
  for (let x = 0; x < img.width; x++) {
    let sat = 0;
    let val = 0;
    for (let y = y0; y < y1; y++) {
      const o = (y * img.width + x) * 4;
      const r = img.data[o]!;
      const g = img.data[o + 1]!;
      const b = img.data[o + 2]!;
      const max = Math.max(r, g, b);
      sat += max - Math.min(r, g, b);
      val += max;
    }
    // 채워진 칸은 밝고 채도가 높다(실기기: 줄어든 칸은 어두운 갈색으로 남아 채도만으로는 채워진 것처럼 보인다)
    if (sat / (y1 - y0) >= minSaturation && val / (y1 - y0) >= minValue) filled++;
  }
  return filled;
}

/** 막대 안쪽의 자리(이미지 안 열)와 채움 비율 */
export interface BarSpan {
  x: number;
  width: number;
  /** 0~100 */
  fill: number;
}

/**
 * 테두리 있는 가로 막대(육성 체력)의 안쪽을 찾아 채움 비율을 잰다. 최대 체력이 늘면 막대가 오른쪽으로 길어져, 칸을 고정해
 * 두면 빈 끝이 잘려 가득 찬 것으로 읽힌다(실기기: 98/108 → 100). 막대보다 양옆으로 넉넉히 자른 그림을 넣는다.
 * 테두리는 안쪽에서부터 흰 줄 · 얇은 어두운 줄 · 흰 바탕이다. 양 끝이 이 모양으로 보이지 않으면 null
 */
export function measureBar(img: RgbaImage): BarSpan | null {
  const y0 = Math.floor(img.height * 0.35);
  const y1 = Math.max(y0 + 1, Math.ceil(img.height * 0.6));
  const white: boolean[] = [];
  for (let x = 0; x < img.width; x++) {
    let lo = 0;
    for (let y = y0; y < y1; y++) {
      const o = (y * img.width + x) * 4;
      lo += Math.min(img.data[o]!, img.data[o + 1]!, img.data[o + 2]!);
    }
    // 채운 색은 채도가 높고 빈 부분은 회색·갈색이라 가장 어두운 채널이 낮다
    white.push(lo / (y1 - y0) >= 170);
  }
  const runs: { white: boolean; x: number; width: number }[] = [];
  white.forEach((w, x) => {
    const last = runs.at(-1);
    if (last?.white === w) last.width++;
    else runs.push({ white: w, x, width: 1 });
  });
  const at = runs.findIndex((r) => !r.white && r.width >= img.height * 3);
  const thin = (r: (typeof runs)[0] | undefined) => !!r && r.width <= img.height * 0.3;
  const framed = (side: 1 | -1) =>
    thin(runs[at + side]) && thin(runs[at + side * 2]) && !!runs[at + side * 3];
  if (at < 0 || !framed(-1) || !framed(1)) return null;
  const { x, width } = runs[at]!;
  const inner = new Uint8ClampedArray(width * img.height * 4);
  for (let y = 0; y < img.height; y++) {
    const o = (y * img.width + x) * 4;
    inner.set(img.data.subarray(o, o + width * 4), y * width * 4);
  }
  const filled = filledColumns({ width, height: img.height, data: inner });
  if (filled >= width - 1) return { x, width, fill: 100 };
  // 게임은 막대 길이를 둥근 끝이 덮는 자리까지 쳐서 채운다: 그만큼 더해야 숫자와 맞는다(태블릿·폴드 12장에서 ±1)
  const hidden = img.height * 0.2;
  return { x, width, fill: Math.round((filled / (width + hidden)) * 100) };
}

/** 영역 평균색(RGB) */
export function meanColor(img: RgbaImage): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  const n = img.width * img.height;
  for (let i = 0; i < n; i++) {
    r += img.data[i * 4]!;
    g += img.data[i * 4 + 1]!;
    b += img.data[i * 4 + 2]!;
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}

export interface Band {
  /** 위쪽 행(이미지 안) */
  y: number;
  height: number;
}

/** 이어진 true 행을 띠로 묶는다. 두 줄 이하 끊김(글자 획·테두리)은 잇고, minHeight보다 낮은 띠는 버린다 */
function joinRows(rows: readonly boolean[], minHeight: number): Band[] {
  const out: Band[] = [];
  let start = -1;
  let gap = 0;
  for (let y = 0; y <= rows.length; y++) {
    if (rows[y]) {
      if (start < 0) start = y;
      gap = 0;
    } else if (start >= 0) {
      gap++;
      if (gap > 2 || y === rows.length) {
        const end = y - gap + 1;
        if (end - start >= minHeight) out.push({ y: start, height: end - start });
        start = -1;
        gap = 0;
      }
    }
  }
  return out;
}

/**
 * 밝은 가로 띠 찾기(T15 이벤트 선택지 단추·대화창): 행마다 가운데 폭(left~right 비율)에서 밝고(최솟값 ≥ minBright)
 * 채도가 낮은(최대−최소 ≤ maxSat) 픽셀 비율이 minFraction 이상이면 밝은 행. 이어진 밝은 행 묶음을 띠로 낸다.
 * 글자 줄이 섞여도 바탕이 밝으면 비율이 유지된다. 기기마다 위치가 달라도 색으로 찾는다.
 */
export function findLightBands(
  img: RgbaImage,
  opts: {
    minBright?: number;
    maxSat?: number;
    minFraction?: number;
    left?: number;
    right?: number;
    /** 이보다 낮은 띠는 버린다(행 수) */
    minHeight?: number;
  } = {},
): Band[] {
  const minBright = opts.minBright ?? 200;
  const maxSat = opts.maxSat ?? 60;
  const minFraction = opts.minFraction ?? 0.6;
  const x0 = Math.max(0, Math.floor(img.width * (opts.left ?? 0.15)));
  const x1 = Math.min(img.width, Math.ceil(img.width * (opts.right ?? 0.85)));
  const step = Math.max(1, Math.floor((x1 - x0) / 120));
  const light: boolean[] = [];
  for (let y = 0; y < img.height; y++) {
    let n = 0;
    let ok = 0;
    for (let x = x0; x < x1; x += step) {
      const o = (y * img.width + x) * 4;
      const r = img.data[o]!;
      const g = img.data[o + 1]!;
      const b = img.data[o + 2]!;
      const lo = Math.min(r, g, b);
      const hi = Math.max(r, g, b);
      if (lo >= minBright - 40 && hi >= minBright && hi - lo <= maxSat) ok++;
      n++;
    }
    light.push(n > 0 && ok / n >= minFraction);
  }
  return joinRows(light, opts.minHeight ?? 4);
}
