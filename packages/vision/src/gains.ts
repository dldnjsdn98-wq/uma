/**
 * 훈련 메뉴의 상승량("+12") 읽기(T21): 스탯 표 위에 뜨는 노랑~주황 글자를 색으로 떼어 전용 글꼴의 본과 견준다.
 * 글자 인식 엔진과 상관없다. 순수 계산(DOM 없음).
 */
import {
  COLS,
  findBlobs,
  heightOf,
  parseGlyphs,
  sampleCells,
  widthOf,
  type Blob,
  type GlyphTemplate,
} from './digits.ts';
import { resizeRgba, type RgbaImage } from './image.ts';

/** 본으로 견줄 때의 숫자 높이(px). 이보다 작으면 최대 3배까지 키운다 */
const TARGET = 62;
/** 글자 크기의 범위(숫자 높이 대비). '+'는 숫자의 0.8배쯤이다 */
const SIZE = [0.6, 1.4] as const;
/** 이보다 홀쭉하면 세로줄이다. 줄어든 1은 0.27까지 가늘어진다: 빼면 +11이 +1이 된다(D497) */
const MIN_ASPECT = 0.2;
/** '+'가 숫자보다 작은 정도: 이보다 크면 '+'가 아니다 */
const PLUS_MAX = 0.92;
/** 이어진 글자 사이의 틈(숫자 높이 대비). 가는 1끼리는 0.7까지 벌어진다 */
const GAP_MAX = 0.9;
/** 앞 숫자의 왼쪽에서 다음 숫자의 왼쪽까지(숫자 높이 대비). 실측 1.14 이하: 더 떨어진 숫자 아닌 조각은 배경이다(D330) */
const ADVANCE_MAX = 1.22;
/** 읽은 숫자와 이만큼(좁은 쪽 폭 대비) 겹치면 그 숫자의 테두리 조각이다 */
const OVERLAP = 0.4;
/**
 * 글꼴은 자리 폭이 같아, 이어진 숫자끼리는 가운데가 숫자 높이의 1.0배 넘게 떨어진다. 읽은 숫자에 이보다 가까운 숫자 아닌 조각은
 * 자릿수가 아니라 옆의 아이콘이나 배경이다(실측 0.6 이하). 추가 스킬 Pt의 야자수가 셋째 자리로 붙어 +20~+27을 못 읽었다(D497)
 */
const PITCH_MIN = 0.8;
/** 왼쪽이 끊긴 뒷자리도 이 안에 있다(끊긴 숫자 1.14 이하, 손과 머리카락 같은 배경 1.37 이상) */
const PITCH_MAX = 1.25;
/** 같은 수의 숫자끼리는 높이가 같다: 이보다(옆 숫자 대비) 작으면 숫자와 닮았어도 조각이다 */
const SMALLER = 0.8;
/** 묶음 뒤 이만큼 안에 글자가 더 있으면 끊어 읽은 것일 수 있다: 11을 1로 내지 않는다 */
const TAIL_MAX = 1.6;
/** 윗변이 '+'의 아랫변보다 이만큼(숫자 높이 대비) 넘게 위에 있어야 같은 줄이다. 아니면 그 아래 스탯 표의 조각이다 */
const LINE_MIN = 0.1;
/** 숫자의 아랫변은 '+'의 아랫변과 이만큼(숫자 높이 대비) 안에서 맞는다(실측 0.06 이하). 더 어긋난 조각은 배경이다 */
const ALIGNED = 0.2;
/** 숫자는 셋까지(훈련 하나로 1000 이상 오르지 않는다) */
const DIGITS_MAX = 3;

/** 0~9와 '+'의 본(폭/높이 비, 칸마다 잉크 비율). 태블릿·폴드 실기기 훈련 메뉴 12장의 글자를 평균한 것 */
const GLYPHS = parseGlyphs([
  {
    aspect: 0.669,
    cells:
      '0038c98400028effd7600befffff725fff8afff29ff4009ff6dff0004ff8ffe0003ffcffc0002ffeffd0002ffdeff0003ff89ff3008ff65ffd57dfe20affffff60008beea500',
  },
  {
    aspect: 0.455,
    cells:
      '00004beddb0005effffd26affffffceffffffffc8ffcdfffec16304fffeb00003fffeb00003fffeb00004fffeb00003fffeb00003fffeb00003fffea00003fffea00003dedd8',
  },
  {
    aspect: 0.668,
    cells:
      '0167bc7420138dffe95229ffffffd34ffe98eff75ff7007ffb0272007ffa000004dff400019fff70005effb50004efd500001cfe3000005ffd8888848ffffffffa7eeedcefc8',
  },
  {
    aspect: 0.663,
    cells:
      '02589a962027cefeeb824dfffffee55efb66dff71351008ff7000113dfe3001efffd30001efffe71000456cff60000003ffa2860004ffcdfe836dff95fffffffd2039becb820',
  },
  {
    aspect: 0.721,
    cells:
      '000058ab5100035fff430013dfff440006ffff40002effff4000afd8ff4004ff46ff401dfa06ff409fe107ff40fffdefffdcffffffffff37477bff94000006ff40000005ff40',
  },
  {
    aspect: 0.695,
    cells:
      '7deeeeeee38ffffffff37ffeddddd17ff51111108ff22330009ffbeffb509fffffffe36de8129ffb0000000efd0000000dfe7cd1003ffbaffd78eff61dffffffc00179dc9500',
  },
  {
    aspect: 0.711,
    cells:
      '0259ab8520259effeb622affffffb46ffc67beb39fe2000410dfa1786100ffcdfffd30ffffdbffc2fff3007ee6dfc0003ef99fe1003ef75ffa33bfd309ffffff81017beec610',
  },
  {
    aspect: 0.753,
    cells:
      '8dcddccdcaaffffffffc7eeeeffff7033339ff9000002dfb1000008ff3000003dfa0000006fe3000002bfe1000003ef80000006ff70000008ff3000000aff1000000aed00000',
  },
  {
    aspect: 0.699,
    cells:
      '0128ab841004cffffb613efedbfed48ff813aff37ff2007ff44ffd56dfd107ffffff302cffffff909ff966cff5efd0003ffbefe0002ffdaff922bff63effefffc1038ceec710',
  },
  {
    aspect: 0.693,
    cells:
      '024888830027bfffd7314dffffff918ffb67dfe4bfe1004ff9cfd0000ffcaff4005ffe5fff99ffff07ffffddfd0016850afb0130001ff84ee612bfe33dffffff60029cfdb600',
  },
  {
    aspect: 1.018,
    cells:
      '0005dd40000007ff60000007ff60000007ff50000007ff60008aadffdaa8effffffffeeffffffffebddeffeddb1118ff61100007ff40000007ff40000007ff40000005ee3000',
  },
]);
const PLUS = 10;

/** 본과의 차이가 이 이하여야 글자다. 실기기의 글자는 0.28 이하, 배경 조각은 0.36 이상이었다 */
const MAX_ERROR = 0.31;
/** 차이가 이만큼 안에 있는 본끼리는 서로 다른 칸만 놓고 다시 견준다 */
const CLOSE = 0.12;
/** 그 칸들에서 한쪽에 치우친 정도(0 = 한가운데, 0.5 = 본과 같음). 잘못 고른 것은 0.04 이하였다 */
const MIN_SIDE = 0.12;

/** x가 본 b보다 a에 치우친 정도. 몇 칸만 다른 글자는 전체 평균 차이로는 갈리지 않는다 */
function lean(x: readonly number[], a: readonly number[], b: readonly number[]): number {
  let toward = 0;
  let apart = 0;
  for (let i = 0; i < x.length; i++) {
    const d = a[i]! - b[i]!;
    toward += (x[i]! - (a[i]! + b[i]!) / 2) * d;
    apart += d * d;
  }
  return apart ? toward / apart : 0;
}

/**
 * 5와 6·8·0은 왼쪽 아래(0부터 세어 8~9번째 줄의 왼쪽 세 칸)가 비었는지로 가른다(D177). 화면이 줄어들며 글자 윗줄이 잘리면
 * 칸이 모두 조금씩 밀려 6도 5와 비슷해지지만, 이 자리는 5가 0.14 이하, 나머지가 0.77 이상으로 그대로다
 */
function leftBelow(cells: readonly number[]): number {
  let s = 0;
  for (const row of [8, 9]) for (let c = 0; c < 3; c++) s += cells[row * COLS + c]!;
  return s / 6;
}
const OPEN_MAX = 0.3;
const FILLED_MIN = 0.6;
const FILLED = [0, 6, 8];

/** 글자 a로 볼 까닭이 b보다 뚜렷한지 */
function beats(cells: readonly number[], a: number, b: number): boolean {
  if (a === 5 && FILLED.includes(b)) return leftBelow(cells) <= OPEN_MAX;
  if (b === 5 && FILLED.includes(a)) return leftBelow(cells) >= FILLED_MIN;
  return lean(cells, GLYPHS[a]!.cells, GLYPHS[b]!.cells) >= MIN_SIDE;
}

/** 가장 닮은 글자의 번호. 확실하지 않으면 null */
export function matchGain(cells: readonly number[], aspect: number): number | null {
  const error = (t: GlyphTemplate) =>
    t.cells.reduce((s, v, i) => s + Math.abs(v - cells[i]!), 0) / cells.length +
    Math.abs(t.aspect - aspect) / 2;
  const errors = GLYPHS.map(error);
  const best = Math.min(...errors);
  if (best > MAX_ERROR) return null;
  const close = GLYPHS.flatMap((_, i) => (errors[i]! <= best + CLOSE ? [i] : []));
  const won = close.find((i) => close.every((o) => o === i || beats(cells, i, o)));
  return won !== undefined && errors[won]! <= MAX_ERROR ? won : null;
}

export interface Gain {
  /** 글자 묶음의 가로 가운데(이미지 안 px) */
  x: number;
  /** 못 읽었으면 null. 스탯이 상한이면 화면에 뜨는 `+0`은 0이다(D496) */
  value: number | null;
}

/** 한 색으로 읽은 것. slots: '+' 뒤의 자리들(가운데 x와 읽은 숫자) */
interface Found extends Gain {
  slots: { x: number; char: number | null }[];
}

/** 옅은 글자에서 초록이 빨강보다 셀 수 있는 정도. 야자수 잎(128,224,32)의 초록은 들지 않는다 */
const PALE_GREEN = 12;
/**
 * 글자의 몸통으로 볼 색: 보통은 위가 노랑, 아래가 주황이다. 못 읽은 숫자가 있을 때만 다음 것으로 다시 읽는다. 1200을 넘은
 * 스탯과 합숙의 글자는 윗부분이 흰 테두리만큼 옅고 초록이 빨강보다 조금 세기도 해서(실측 249,250,204) 글자가 위아래로
 * 끊긴다(D334, D498). 옅은 색까지 넣으면 테두리도 남지만 진한 테두리가 사이를 가른다
 */
const INKS: readonly ((r: number, g: number, b: number) => boolean)[] = [
  (r, g, b) => r - b >= 70 && r - g >= 8,
  (r, g, b) => r - b >= 70 && g - r <= PALE_GREEN,
  (r, g, b) => r - b >= 50 && g - r <= PALE_GREEN,
  (r, g, b) => r - b >= 36 && g - r <= PALE_GREEN,
];

/** 상승량 글자의 몸통 색만 검게 남긴다. 진한 테두리는 빠진다 */
function gainInk(img: RgbaImage, isBody: (typeof INKS)[0]): RgbaImage {
  const data = new Uint8ClampedArray(img.data.length).fill(255);
  for (let i = 0; i < data.length; i += 4) {
    const r = img.data[i]!;
    const g = img.data[i + 1]!;
    const b = img.data[i + 2]!;
    if (r >= 225 && g >= 95 && isBody(r, g, b)) data[i] = data[i + 1] = data[i + 2] = 0;
  }
  return { width: img.width, height: img.height, data };
}

/** 글자의 진한 테두리: 이 이하의 초록 값(실측 40~125). 그 바깥의 흰 테두리와 노란 바닥은 모두 이보다 밝다 */
const EDGE_GREEN = 125;
/** 테두리를 찾는 폭(숫자 높이 대비)과, 양옆에 테두리가 있어야 하는 줄의 비율. 글자는 0.43 이상, 바닥 조각은 0.02 이하 */
const EDGE_REACH = 0.1;
const EDGE_MIN = 0.2;

/**
 * 진한 테두리를 두른 덩어리인지. 노란 나무 바닥은 글자와 색이 같아, 글자의 흰 테두리에 잘린 조각이 숫자 사이에 끼어
 * 상승량을 통째로 못 읽게 했다(D204)
 */
function isEdged(img: RgbaImage, label: Int32Array, b: Blob, unit: number): boolean {
  const reach = Math.max(1, Math.round(unit * EDGE_REACH));
  let edged = 0;
  for (let y = b.top; y <= b.bottom; y++)
    for (const step of [1, -1]) {
      let x = step > 0 ? b.left : b.right;
      while (label[y * img.width + x] !== b.id && x >= b.left && x <= b.right) x += step;
      for (let q = 1; q <= reach; q++) {
        const out = x - step * q;
        if (out < 0 || out >= img.width) break;
        if (img.data[(y * img.width + out) * 4 + 1]! > EDGE_GREEN) continue;
        edged++;
        break;
      }
    }
  return edged >= heightOf(b) * 2 * EDGE_MIN;
}

/**
 * 한 줄에 뜬 상승량들(왼쪽부터). '+'로 시작하는 묶음만 상승량이고, 숫자를 하나라도 확실히 못 읽으면 value가 null이다.
 * '+' 없이 숫자만 또렷하면(앞이 가려지거나 아직 덜 나타남) 그것도 null로 낸다: 없는 것(0)과 구별한다.
 * digitHeight는 이미지 안에서 숫자 하나의 높이(px)
 */
export function readGains(img: RgbaImage, digitHeight: number): Gain[] {
  const k = Math.min(3, Math.max(1, TARGET / digitHeight));
  const big =
    k > 1.05 ? resizeRgba(img, Math.round(img.width * k), Math.round(img.height * k)) : img;
  const scale = big.width / img.width;
  const [first, ...rest] = INKS;
  let found = gainsIn(big, scale, digitHeight, first!);
  for (const ink of rest) {
    if (found.every((g) => g.value !== null)) break;
    const again = gainsIn(big, scale, digitHeight, ink);
    found = found.map((g) => {
      if (g.value !== null) return g;
      const near = again.filter((p) => Math.abs(p.x - g.x) < digitHeight);
      const only = near.length === 1 ? near[0]! : null;
      return only && only.value !== null && keeps(g, only, digitHeight) ? only : g;
    });
  }
  return found.map(({ x, value }) => ({ x, value }));
}

/** 다시 읽은 것이 앞에 본 자리를 하나도 잃거나 바꾸지 않았는지: 뒷자리가 테두리와 붙어 사라지면 +11이 +1이 된다(D497) */
const keeps = (before: Found, now: Found, digitHeight: number): boolean =>
  before.slots.every((s) =>
    now.slots.some(
      (n) => Math.abs(n.x - s.x) < digitHeight / 2 && (s.char === null || s.char === n.char),
    ),
  );

/** 한 색으로 읽는다. big은 scale배로 키운 그림이고, 결과의 x와 digitHeight는 키우기 전의 px */
function gainsIn(
  big: RgbaImage,
  scale: number,
  digitHeight: number,
  ink: (typeof INKS)[0],
): Found[] {
  const unit = digitHeight * scale;
  const { blobs, label } = findBlobs(gainInk(big, ink));
  const all = blobs
    .filter((b) => {
      const h = heightOf(b);
      const w = widthOf(b);
      if (h < unit * SIZE[0] || h > unit * SIZE[1] || w < h * MIN_ASPECT || w > h * 1.4)
        return false;
      return isEdged(big, label, b, unit);
    })
    .sort((a, b) => a.left - b.left)
    .map((b) => {
      const inkAt = (x: number, y: number) => label[y * big.width + x] === b.id;
      const char = matchGain(sampleCells(b, inkAt), widthOf(b) / heightOf(b));
      return { b, char, plus: char === PLUS && heightOf(b) <= unit * PLUS_MAX };
    });
  const isDigit = (g: (typeof all)[0]) => g.char !== null && g.char !== PLUS;
  /** 두 덩어리의 가운데 사이(px) */
  const apart = (a: Blob, b: Blob) => Math.abs(a.left + a.right - b.left - b.right) / 2;
  // 글자끼리는 겹치지 않는다: 읽은 숫자와 가로로 겹친 조각은 그 숫자를 두른 테두리다(좁은 1에서 생긴다, D371).
  // 겹치지 않아도 다음 자리보다 가까우면 옆의 그림이다
  const digits = all.filter(isDigit);
  const glyphs = all.filter(
    (g) =>
      g.plus ||
      !digits.some(
        ({ b: d }) =>
          (g.char === null || heightOf(g.b) < heightOf(d) * SMALLER) &&
          (Math.min(g.b.right, d.right) - Math.max(g.b.left, d.left) >=
            Math.min(widthOf(g.b), widthOf(d)) * OVERLAP ||
            apart(g.b, d) < heightOf(d) * PITCH_MIN),
      ),
  );
  const out: Found[] = [];
  const centre = (from: Blob, to: Blob) => (from.left + to.right + 1) / 2 / scale;
  const slot = (g: (typeof all)[0]) => ({ x: centre(g.b, g.b), char: g.char });
  const inLine = (g: (typeof all)[0], plus: (typeof all)[0]) =>
    Math.abs(g.b.bottom - plus.b.bottom) <= unit * ALIGNED;
  for (let i = 0; i < glyphs.length; i++) {
    const first = glyphs[i]!;
    if (!first.plus) {
      if (isDigit(first))
        out.push({ x: centre(first.b, first.b), value: null, slots: [slot(first)] });
      continue;
    }
    const run: typeof glyphs = [];
    let last = first;
    let cut = false;
    let end = i;
    for (let k = i + 1; k < glyphs.length; k++) {
      const g = glyphs[k]!;
      // 표 머리글이 붉은 달에는 그 안의 아이콘 테두리가 글자 색으로 잡혀 '+'와 숫자 사이에 끼어든다(D163)
      if (g.b.top > first.b.bottom - unit * LINE_MIN) continue;
      const gap = (g.b.left - last.b.right) / unit;
      if (g.plus || gap > TAIL_MAX) break;
      // 떨어진 조각은 배경이지만, 줄과 높이, 자리 간격이 숫자와 같으면 왼쪽이 끊긴 뒷자리일 수 있다: +27을 +2로 내지 않는다
      const far = run.length > 0 && (g.b.left - last.b.left) / unit > ADVANCE_MAX;
      const alike =
        inLine(g, first) &&
        heightOf(g.b) >= heightOf(last.b) * SMALLER &&
        apart(g.b, last.b) <= heightOf(last.b) * PITCH_MAX;
      if (g.char === null && far && !alike) break;
      const joined = gap <= GAP_MAX && Math.abs(g.b.bottom - first.b.bottom) <= unit * 0.4;
      // 떨어져 있어도 숫자가 틀림없으면 이 수의 뒷자리일 수 있다. 숫자가 아니면 배경 조각이다
      if (!joined && !isDigit(g)) break;
      if (!joined) cut = true;
      run.push(g);
      last = g;
      end = k;
    }
    // +0은 있지만 0으로 시작하는 두 자리 수는 없다
    const sure =
      !cut &&
      run.length > 0 &&
      run.length <= DIGITS_MAX &&
      run.every(isDigit) &&
      (run.length === 1 || run[0]!.char !== 0);
    out.push({
      x: centre(first.b, (run.at(-1) ?? first).b),
      value: sure ? Number(run.map((g) => g.char).join('')) : null,
      slots: run.filter((g) => isDigit(g) || inLine(g, first)).map(slot),
    });
    i = end;
  }
  return out;
}

/**
 * 상승량과 같은 글꼴의 흰 숫자 하나(무인도 `우정 n명`). 색 있는 테두리를 두른 흰 몸통만 남겨 같은 본과 견준다.
 * minHeight~maxHeight(이미지 안 px)인 덩어리가 하나뿐이고 본과 또렷이 닮았을 때만 낸다
 */
export function readWhiteDigit(
  img: RgbaImage,
  minHeight: number,
  maxHeight: number,
): number | null {
  const k = Math.min(3, Math.max(1, TARGET / maxHeight));
  const big =
    k > 1.05 ? resizeRgba(img, Math.round(img.width * k), Math.round(img.height * k)) : img;
  const scale = big.width / img.width;
  const data = new Uint8ClampedArray(big.data.length).fill(255);
  for (let i = 0; i < data.length; i += 4)
    if (Math.min(big.data[i]!, big.data[i + 1]!, big.data[i + 2]!) >= 215)
      data[i] = data[i + 1] = data[i + 2] = 0;
  const { blobs, label } = findBlobs({ width: big.width, height: big.height, data });
  const found = blobs.filter((b) => {
    const h = heightOf(b);
    const inside = b.left > 0 && b.top > 0 && b.right < big.width - 1 && b.bottom < big.height - 1;
    return inside && h >= minHeight * scale && h <= maxHeight * scale;
  });
  if (found.length !== 1) return null;
  const b = found[0]!;
  const inkAt = (x: number, y: number) => label[y * big.width + x] === b.id;
  const char = matchGain(sampleCells(b, inkAt), widthOf(b) / heightOf(b));
  return char === PLUS ? null : char;
}
