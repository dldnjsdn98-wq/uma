/**
 * 적성 글자(색이 든 알파벳) 읽기. 글자 인식 엔진은 이 글꼴을 읽지 못해 색과 모양을 본과 견준다. 순수 함수다.
 * 글자마다 색이 달라 색으로 후보 하나를 정하고, 모양까지 맞아야 읽는다. 하나라도 어긋나면 null이다.
 */
import type { RgbaImage } from '@uma/vision';

const COLS = 8;
const ROWS = 10;
/** 글자: 색이 들었거나(채도), 바탕(흰색)보다 어둡다(회색 G) */
const MIN_SATURATION = 0.18;
const MAX_LUMA = 200;
/** 글자가 칸의 이만큼은 되어야 한다 */
const MIN_INK = 0.1;
/** 글자 가운데 색이 든 부분이 이보다 적으면 회색 글자, 많으면 색 글자, 그 사이는 모른다 */
const GRAY_BELOW = 0.1;
const COLORED_FROM = 0.4;

/**
 * 글자의 본: 색상과 칸마다 글자 비율(16진수 한 자리, 행 우선).
 * A·B·C·F는 폴드(접음·펼침), S·A·D·E·G는 태블릿 실기기 캡처를 평균한 것. S·D·E는 한 칸, G는 두 칸에서 얻었다
 */
const LETTERS: readonly { letter: string; grade: number; hue: number | null; cells: string }[] = [
  {
    letter: 'S',
    grade: 8,
    hue: 42,
    cells: '04befb503ebd9df6affffffaafffffa15fffffd209fffffb9ffadfffeffffffc5ffffff503aeeb40',
  },
  {
    letter: 'A',
    grade: 7,
    hue: 26,
    cells: '005ef90000bffe1001efff5005ffff9009ffffd00dfffff33ffffff68ffffffadff53efebec108eb',
  },
  {
    letter: 'B',
    grade: 6,
    hue: 341,
    cells: '7eeeeb30cdb887d2dfffeae7dffffff7effffff5effffffaffffeffefffffffefffffff9affffe91',
  },
  {
    letter: 'C',
    grade: 5,
    hue: 104,
    cells: '005ded7008fffff85ffffffdbffd7df6eff90130fff70000cffb17d27fffeffc0dfffffb029efe91',
  },
  {
    letter: 'D',
    grade: 4,
    hue: 202,
    cells: 'dffffb20fdffffd1fffffff8fff8bffdfff42ffffff42fffeff57ffdeffffff9efffffe2bffffa20',
  },
  {
    letter: 'E',
    grade: 3,
    hue: 286,
    cells: 'ceeeeee8f634336bfdddddeaffffdfc1fffffff1fffffff1fffebb80fffffffcffffffffcffffffd',
  },
  {
    letter: 'F',
    grade: 2,
    hue: 250,
    cells: '9dccccccc500000cd81bdddddeafa862dffffff8effffff9efffeed4efff1000fffe00009efc0000',
  },
  {
    letter: 'G',
    grade: 1,
    hue: null,
    cells: '005ccc60076000675706c82ab13c4bf5d189cbbcecdadbeebdbbcfde6edbdcdd0cfdadec019effb2',
  },
];
/** 폭 720~1904px, 다시 압축한 사진까지 같은 글자의 차이는 거의 모두 이 안이었다. 넘으면 못 읽은 것으로 둔다 */
const MAX_DIFF = 0.18;
/** 같은 글자의 색상은 본에서 5도 안이었고, 가장 가까운 두 색(S와 A)은 16도 떨어져 있다 */
const MAX_HUE_OFF = 7;

const TEMPLATES = LETTERS.map((l) => ({
  ...l,
  cells: Array.from(l.cells, (c) => parseInt(c, 16) / 15),
}));

interface LetterShape {
  /** 가장 많은 색상(0~359). 회색이면 null */
  hue: number | null;
  /** 칸마다 글자 비율(0~1), 행 우선 */
  cells: readonly number[];
}

function colorOf(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const luma = r * 0.299 + g * 0.587 + b * 0.114;
  if (d === 0) return { hue: 0, saturation: 0, luma };
  const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (h * Math.PI) / 3, saturation: d / max, luma };
}

/** 글자의 색과 모양을 잰다. 글자가 없거나 색을 정할 수 없으면 null */
function letterShape(img: RgbaImage): LetterShape | null {
  const { width, height, data } = img;
  const ink = new Uint8Array(width * height);
  const byRow = new Array<number>(height).fill(0);
  const byCol = new Array<number>(width).fill(0);
  let sin = 0;
  let cos = 0;
  let count = 0;
  let colored = 0;
  for (let i = 0; i < ink.length; i++) {
    const c = colorOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    const vivid = c.saturation >= MIN_SATURATION;
    if (!vivid && c.luma >= MAX_LUMA) continue;
    ink[i] = 1;
    byRow[Math.floor(i / width)]!++;
    byCol[i % width]!++;
    count++;
    if (!vivid) continue;
    colored++;
    sin += Math.sin(c.hue) * c.saturation;
    cos += Math.cos(c.hue) * c.saturation;
  }
  if (count < ink.length * MIN_INK) return null;
  const share = colored / count;
  if (share >= GRAY_BELOW && share < COLORED_FROM) return null;
  // 한두 점짜리 얼룩은 테두리로 치지 않는다
  const edge = (a: readonly number[]) =>
    [a.findIndex((n) => n > 1), a.findLastIndex((n) => n > 1)] as const;
  const [top, bottom] = edge(byRow);
  const [left, right] = edge(byCol);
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
  const hue = share < GRAY_BELOW ? null : ((Math.atan2(sin, cos) * 180) / Math.PI + 360) % 360;
  return { hue, cells };
}

const sameHue = (a: number | null, b: number | null) =>
  a == null || b == null ? a === b : Math.abs(((a - b + 540) % 360) - 180) <= MAX_HUE_OFF;

/** 적성 글자 칸 → 등급(1~8). 색이나 모양이 본과 다르면 null */
export function readGrade(img: RgbaImage): number | null {
  const shape = letterShape(img);
  const found = shape && TEMPLATES.find((t) => sameHue(t.hue, shape.hue));
  if (!found) return null;
  const off = shape.cells.reduce((n, x, i) => n + Math.abs(x - found.cells[i]!), 0) / (COLS * ROWS);
  return off <= MAX_DIFF ? found.grade : null;
}
