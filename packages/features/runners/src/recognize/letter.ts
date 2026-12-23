/**
 * 적성 글자(색이 든 알파벳) 읽기. 글자 인식 엔진은 이 글꼴을 읽지 못해 색과 모양을 본과 견준다. 순수 함수다.
 * 실제 화면에서 받은 글자(A·B·C·F)만 본이 있다. 색과 모양이 함께 맞지 않으면 추측하지 않고 null이다.
 */
import type { RgbaImage } from '@uma/vision';

const COLS = 8;
const ROWS = 10;
/** 바탕(흰색)과 가르는 채도 */
const MIN_SATURATION = 0.18;
/** 칸이 거의 비었으면 글자가 아니다(칸 넓이 대비) */
const MIN_INK = 0.05;

export interface LetterShape {
  /** 가장 많은 색상(0~359) */
  hue: number;
  /** 칸마다 글자 비율(0~1), 행 우선 */
  cells: readonly number[];
}

function hueOf(r: number, g: number, b: number): { hue: number; saturation: number } {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return { hue: 0, saturation: 0 };
  const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (h * 60 + 360) % 360, saturation: d / max };
}

/**
 * 글자의 본: 색상과 칸마다 글자 비율(16진수 한 자리, 행 우선). 폴드 실기기 캡처 4장(접음·펼침)을 평균한 것.
 * 다른 글자(S·D·E·G)는 실제 화면을 받으면 여기에 더한다
 */
const LETTERS: readonly { grade: number; hue: number; cells: string }[] = [
  // A
  {
    grade: 7,
    hue: 26,
    cells: '006ee90000cffe2002efff6006ffffa00affffd11efffff35ffffff7affffffbeff74efeaeb108ea',
  },
  // B
  {
    grade: 6,
    hue: 341,
    cells: '4bccc8308cba98b2cfffebe6dffffff7dffffff6effffffbefffeffeeffffffeeffffff98eefed81',
  },
  // C
  {
    grade: 5,
    hue: 104,
    cells: '005ced7007effff85ffffffdbffe9df8effa0251fff80000dffc15b28fffeffc2dfffffc02adfea2',
  },
  // F
  {
    grade: 2,
    hue: 249,
    cells: '4899899963111119862abbbd9cae9883affffff7bffffff9cfffecc4bffe2000cffe00007efa0000',
  },
];
/** F에 아래 획을 더한 모양. E의 본이 없어, 이쪽에 더 가까우면 F로 읽지 않는다 */
const LIKE_E = '4899899963111119862abbbd9cae9883affffff7bffffff9cfffecc4bfffccccdfffffff7effffff';
/**
 * 본과의 차이가 이보다 크면 읽지 않는다. 같은 글자는 칸 폭 120px 이상에서 0.18 이하,
 * 다른 글자의 본과는 0.18 이상 벌어졌다(색상이 달라 섞이지는 않는다)
 */
const MAX_DIFF = 0.18;
/** 같은 글자의 색상은 본에서 6도 안이었다 */
const MAX_HUE_OFF = 12;

const decode = (cells: string) => Array.from(cells, (c) => parseInt(c, 16) / 15);
const TEMPLATES = LETTERS.map((l) => ({ ...l, cells: decode(l.cells) }));
const NOT_F = decode(LIKE_E);
const F_GRADE = 2;

const diff = (a: readonly number[], b: readonly number[]) =>
  a.reduce((n, x, i) => n + Math.abs(x - b[i]!), 0) / a.length;
const hueOff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** 적성 글자 칸 → 등급(1~8). 색이나 모양이 본과 다르면 null */
export function readGrade(img: RgbaImage): number | null {
  const shape = letterShape(img);
  if (!shape) return null;
  const found = TEMPLATES.find((t) => hueOff(t.hue, shape.hue) <= MAX_HUE_OFF);
  if (!found) return null;
  const off = diff(shape.cells, found.cells);
  if (off > MAX_DIFF) return null;
  return found.grade === F_GRADE && diff(shape.cells, NOT_F) <= off ? null : found.grade;
}

/** 색이 든 부분을 글자로 보고 모양을 잰다. 글자가 없으면 null */
export function letterShape(img: RgbaImage): LetterShape | null {
  const { width, height, data } = img;
  const ink = new Uint8Array(width * height);
  const byRow = new Array<number>(height).fill(0);
  const byCol = new Array<number>(width).fill(0);
  let sin = 0;
  let cos = 0;
  let count = 0;
  for (let i = 0; i < ink.length; i++) {
    const { hue, saturation } = hueOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    if (saturation < MIN_SATURATION) continue;
    ink[i] = 1;
    byRow[Math.floor(i / width)]!++;
    byCol[i % width]!++;
    sin += Math.sin((hue * Math.PI) / 180) * saturation;
    cos += Math.cos((hue * Math.PI) / 180) * saturation;
    count++;
  }
  if (count < ink.length * MIN_INK) return null;
  // 한두 점짜리 얼룩은 테두리로 치지 않는다
  const edge = (a: readonly number[]) => [a.findIndex((n) => n > 1), a.findLastIndex((n) => n > 1)];
  const [top, bottom] = edge(byRow) as [number, number];
  const [left, right] = edge(byCol) as [number, number];
  const w = right - left + 1;
  const h = bottom - top + 1;
  if (left < 0 || top < 0 || w < COLS / 2 || h < ROWS / 2) return null;
  const cells: number[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const y0 = top + Math.floor((r * h) / ROWS);
      const y1 = Math.max(y0 + 1, top + Math.floor(((r + 1) * h) / ROWS));
      const x0 = left + Math.floor((c * w) / COLS);
      const x1 = Math.max(x0 + 1, left + Math.floor(((c + 1) * w) / COLS));
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += ink[y * width + x]!;
      cells.push(n / ((y1 - y0) * (x1 - x0)));
    }
  return {
    hue: Math.round((Math.atan2(sin, cos) * 180) / Math.PI + 360) % 360,
    cells,
  };
}
