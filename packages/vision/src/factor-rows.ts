/**
 * 인자를 한 줄에 하나씩 보여 주는 목록(재획득 `인자선택`, FAC-11): 이름은 왼쪽, 별은 오른쪽.
 * 줄 찾기와, 목록이 어디까지 왔는지(스크롤 막대)·몇 쪽인지(쪽 점) 읽기. 글자는 읽지 않는다. 순수 계산이다.
 * 치수는 줄 카드 폭 비율이다(폴드 접은 화면 1080×2520 실측: 카드 984×96, 줄 간격 120).
 */
import { factorColor, isGold, type FactorCardHit } from './factor.ts';
import type { Rect, RgbaImage } from './image.ts';

const ROW_HEIGHT = 96 / 984;
/** 별 세 개의 가운데(카드 왼쪽에서) */
const STAR_X = [799 / 984, 845 / 984, 890 / 984] as const;
/** 별 하나에서 색을 보는 상자(별 모양 안쪽) */
const STAR_BOX = 18 / 984;
/** 상자에서 금색(빈 별이면 회색)이 이만큼은 되어야 그 별로 본다 */
const STAR_PART = 0.7;
/** 이름 칸: 구슬 오른쪽부터 별 앞까지 */
const NAME_X = [52 / 984, 752 / 984] as const;
const NAME_HEIGHT = 56 / 984;

/** 흰 이름 글씨의 최소 밝기. 720 폭에서 획이 1~2px이라 225로는 획이 끊긴다. 바탕의 가장 어두운 채널은 150 아래다 */
const WHITE_MIN = 180;

type Rgb = readonly [number, number, number];
const pixel = (img: RgbaImage, x: number, y: number): Rgb => {
  const o = (y * img.width + x) * 4;
  return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
};

/** 상자 안 픽셀 중 조건에 맞는 비율 */
function fraction(img: RgbaImage, r: Rect, test: (c: Rgb) => boolean): number {
  let n = 0;
  let hit = 0;
  for (let y = Math.max(0, r.y); y < Math.min(img.height, r.y + r.height); y++)
    for (let x = Math.max(0, r.x); x < Math.min(img.width, r.x + r.width); x++) {
      n++;
      if (test(pixel(img, x, y))) hit++;
    }
  return n ? hit / n : 0;
}

/** 빈 별 안쪽: 옅은 회색 */
const isEmptyStar = ([r, g, b]: Rgb) =>
  Math.max(r, g, b) - Math.min(r, g, b) < 24 && Math.min(r, g, b) > 195 && Math.max(r, g, b) < 246;

/** 별 수. 한 칸이라도 금색인지 빈 별인지 분명하지 않으면(반짝임·터치 자국) null */
function rowStars(img: RgbaImage, card: Rect): 1 | 2 | 3 | null {
  const size = Math.max(3, Math.round(card.width * STAR_BOX));
  const filled: boolean[] = [];
  for (const cx of STAR_X) {
    const box: Rect = {
      x: Math.round(card.x + card.width * cx - size / 2),
      y: Math.round(card.y + card.height / 2 - size / 2),
      width: size,
      height: size,
    };
    if (fraction(img, box, (c) => isGold(...c)) >= STAR_PART) filled.push(true);
    else if (fraction(img, box, isEmptyStar) >= STAR_PART) filled.push(false);
    else return null;
  }
  const n = filled.filter(Boolean).length;
  // 별은 왼쪽부터 찬다
  if (n < 1 || filled.slice(0, n).includes(false)) return null;
  return n as 1 | 2 | 3;
}

/** 이름 옆 배지(적성의 `지정`)가 시작하는 x. 없으면 null */
function badgeLeft(img: RgbaImage, name: Rect): number | null {
  const y = Math.round(name.y + name.height / 2);
  const need = Math.max(3, Math.round(name.width * 0.012));
  let run = 0;
  for (let x = name.x; x < name.x + name.width; x++) {
    const [r, g, b] = pixel(img, x, y);
    run = r > 200 && g < 70 && b > 80 && b < 170 ? run + 1 : 0;
    if (run >= need) return x - run + 1;
  }
  return null;
}

/** 온전히 보이는 줄만 찾는다(목록 위아래에서 잘린 줄은 뺀다). band는 줄 카드 전체, center.y는 카드 가운데 */
export function findFactorRows(img: RgbaImage, list: Rect): FactorCardHit[] {
  const height = list.width * ROW_HEIGHT;
  // 카드 왼쪽 끝과 구슬 사이: 글자도 별도 없고, 줄 사이에서는 흰 바탕이 보인다
  const x0 = Math.round(list.x + list.width * 0.005);
  const x1 = Math.max(x0 + 2, Math.round(list.x + list.width * 0.013));
  const white = (y: number) => {
    let min = 255;
    for (let x = x0; x < x1; x++) min = Math.min(min, ...pixel(img, x, y));
    return min >= 243;
  };
  const out: FactorCardHit[] = [];
  const end = Math.min(img.height, list.y + list.height);
  let from = -1;
  for (let y = Math.max(0, list.y); y < end; y++) {
    if (!white(y)) {
      if (from < 0) from = y;
      continue;
    }
    if (from < 0) continue;
    const size = y - from;
    const middle = (from + y) / 2;
    from = -1;
    if (Math.abs(size - height) > height * 0.08) continue;
    const card: Rect = {
      x: list.x,
      y: Math.round(middle - height / 2),
      width: list.width,
      height: Math.round(height),
    };
    const nameH = Math.round(list.width * NAME_HEIGHT);
    const nameX = Math.round(list.x + list.width * NAME_X[0]);
    const name: Rect = {
      x: nameX,
      y: Math.round(middle - nameH / 2),
      width: Math.round(list.x + list.width * NAME_X[1]) - nameX,
      height: nameH,
    };
    const badge = badgeLeft(img, name);
    if (badge !== null) name.width = Math.max(1, badge - name.x - Math.round(list.width * 0.006));
    const bx = Math.round(list.x + list.width * 0.6);
    const by = Math.round(middle);
    const sum = [0, 0, 0];
    for (let yy = by - 2; yy <= by + 2; yy++)
      for (let xx = bx - 2; xx <= bx + 2; xx++)
        pixel(img, xx, yy).forEach((v, i) => (sum[i]! += v / 25));
    const background: [number, number, number] = [sum[0]!, sum[1]!, sum[2]!];
    out.push({
      column: 0,
      name,
      band: card,
      center: { x: card.x + card.width / 2, y: middle },
      stars: rowStars(img, card),
      color: factorColor(background),
      whiteText: Math.max(...background) - Math.min(...background) > 65,
      whiteMin: WHITE_MIN,
      background,
    });
  }
  return out;
}

/**
 * 쪽 점(한 줄로 늘어선 작은 원, 지금 쪽만 연두색)을 읽는다. img는 점 줄만 자른 그림.
 * 점 색이 바뀌는 중이거나 간격이 고르지 않으면 null이다(넘기는 중인 화면을 멈춘 화면으로 보지 않게)
 */
export function readPageDots(img: RgbaImage): { index: number; count: number } | null {
  type Dot = { from: number; to: number };
  /** 바탕(흰색)이 아닌 연두 또는 갈색 */
  const kindAt = (x: number, y: number): 'green' | 'brown' | null => {
    const [r, g, b] = pixel(img, x, y);
    if (g > 190 && g > r + 30 && b < 130) return 'green';
    return r < 175 && r > g + 25 && g > b ? 'brown' : null;
  };
  const dots: Dot[] = [];
  let cur: Dot | null = null;
  for (let x = 0; x < img.width; x++) {
    let n = 0;
    for (let y = 0; y < img.height; y++) if (kindAt(x, y)) n++;
    if (n >= 2) {
      cur ??= { from: x, to: x };
      cur.to = x;
    } else if (cur) {
      dots.push(cur);
      cur = null;
    }
  }
  if (cur) dots.push(cur);
  if (dots.length < 2) return null;
  const width = (d: Dot) => d.to - d.from + 1;
  const mid = (d: Dot) => (d.from + d.to) / 2;
  const step = (mid(dots[dots.length - 1]!) - mid(dots[0]!)) / (dots.length - 1);
  if (dots.some((d, i) => i > 0 && Math.abs(mid(d) - mid(dots[i - 1]!) - step) > step * 0.2))
    return null;
  // 가장자리는 바탕과 섞이고 녹화 영상에서는 색이 번진다: 점 안쪽만 본다. 색이 바뀌는 점은 안쪽에 두 색이 섞여 있다
  const middleY = (() => {
    let sum = 0;
    let n = 0;
    for (const d of dots)
      for (let y = 0; y < img.height; y++)
        if (kindAt(Math.round(mid(d)), y)) {
          sum += y;
          n++;
        }
    return n ? sum / n : img.height / 2;
  })();
  let index = -1;
  for (const [i, d] of dots.entries()) {
    const half = width(d) * 0.3;
    let green = 0;
    let brown = 0;
    let total = 0;
    for (let y = Math.ceil(middleY - half); y <= middleY + half; y++)
      for (let x = Math.ceil(mid(d) - half); x <= mid(d) + half; x++) {
        const k = kindAt(x, Math.min(img.height - 1, Math.max(0, y)));
        total++;
        if (k === 'green') green++;
        else if (k === 'brown') brown++;
      }
    if (green >= total * 0.9) {
      if (index >= 0) return null;
      index = i;
    } else if (brown < total * 0.9) return null;
  }
  if (index < 0) return null;
  // 지금 쪽의 점은 다른 점보다 크다. 크기가 같으면 아직 바뀌는 중이다
  const others = dots.filter((_, i) => i !== index).map(width);
  if (width(dots[index]!) <= Math.max(...others)) return null;
  return { index, count: dots.length };
}

/**
 * 세로 스크롤 막대의 손잡이 자리: top은 막대 위에서 손잡이 위까지, size는 손잡이 길이(둘 다 막대 길이 비율).
 * 막대가 없으면 꽉 찬 것으로 본다. img는 막대만 자른 그림. 손잡이가 하나로 뚜렷하지 않으면 null
 */
export function readScrollThumb(img: RgbaImage): { top: number; size: number } | null {
  let first = -1;
  let last = -1;
  let from = -1;
  let to = -1;
  let dark = 0;
  for (let y = 0; y < img.height; y++) {
    let s = 0;
    for (let x = 0; x < img.width; x++) s += Math.max(...pixel(img, x, y));
    s /= img.width;
    if (s > 243) continue;
    if (first < 0) first = y;
    last = y;
    if (s < 175) {
      if (from < 0) from = y;
      to = y;
      dark++;
    }
  }
  // 막대가 아예 없다: 스크롤할 것이 없는 짧은 목록
  if (first < 0) return { top: 0, size: 1 };
  const length = last - first + 1;
  const size = to - from + 1;
  if (from < 0 || length < img.height * 0.9 || dark < size * 0.95) return null;
  return { top: (from - first) / length, size: size / length };
}
