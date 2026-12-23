/**
 * '우마무스메 상세 > 계승' 전체 화면 사진에서 본인의 인자만 고르기(D167, 순수).
 *
 * 계승 탭에는 본인, 부모, 조부모의 인자가 위에서부터 이어진다. 한 사람의 목록은 늘 청인자·적인자 줄로 시작하고,
 * 본인의 목록만 초록 '인자' 띠 바로 아래에 있다. 그래서 띠가 보이는 사진의 첫 목록은 본인 것이 확실하다.
 * 스크롤한 사진의 위쪽 줄은 누구 것인지 그 사진만으로는 모른다: 본인의 목록과 줄이 이어질 때만 본인 것으로 본다.
 */
import type { FactorCrop } from '@uma/schema/factors';
import type { Rect, RgbaImage } from '@uma/vision';
import { editDistance, normalizeFactorName } from '@uma/domain/factors';
import type { CardCell, RecognizedRow } from './prepare.ts';

/** 화면 판별기가 찾은 목록 영역 위로 더 자르는 높이(목록 폭 비율). 스크롤하면 띠 자리에도 인자가 온다 */
export const DETAIL_HEAD = 0.11;

/** 판별기가 찾은 목록 영역(사진 좌표) → 자르기(%). 위로 띠 자리까지 넣는다 */
export function detailCrop(list: Rect, width: number, height: number): FactorCrop {
  const top = Math.max(0, list.y - list.width * DETAIL_HEAD);
  return {
    top: (top / height) * 100,
    bottom: Math.max(0, 100 - ((list.y + list.height) / height) * 100),
    left: (list.x / width) * 100,
    right: Math.max(0, 100 - ((list.x + list.width) / width) * 100),
  };
}

/** 한 줄(왼쪽·오른쪽 칸) */
export type Line<T> = [T | null, T | null];

/** 위쪽 초록 '인자' 띠가 있는지: 폭의 70% 이상이 초록인 행이 3개 이상 */
export function hasFactorHeader(img: RgbaImage): boolean {
  const bottom = Math.min(img.height, Math.round(img.width * DETAIL_HEAD));
  let rows = 0;
  for (let y = 0; y < bottom; y++) {
    let n = 0;
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * 4;
      const [r, g, b] = [img.data[p]!, img.data[p + 1]!, img.data[p + 2]!];
      if (g > 170 && g > r + 40 && g > b + 90) n++;
    }
    if (n >= img.width * 0.7) rows++;
  }
  return rows >= 3;
}

/** 두 열의 칸을 높이로 맞춰 줄로 묶는다 */
export function toLines(columns: readonly [readonly CardCell[], readonly CardCell[]]) {
  const lines: { y: number; cells: Line<CardCell> }[] = [];
  columns.forEach((cells, c) => {
    for (const cell of cells) {
      const line = lines.find((l) => l.cells[c] === null && Math.abs(l.y - cell.y) < cell.height);
      if (line) line.cells[c] = cell;
      else lines.push({ y: cell.y, cells: c ? [null, cell] : [cell, null] });
    }
  });
  return lines.sort((a, b) => a.y - b.y).map((l) => l.cells);
}

/** 사진 한 장에서 본인 것일 수 있는 줄 */
export interface DetailPart<T> {
  /** self: 본인이 확실. head: 누군가의 첫 줄부터. tail: 누군가의 중간 줄부터 */
  kind: 'self' | 'head' | 'tail';
  lines: Line<T>[];
  /** 목록의 끝까지 보인다(다음 사람의 첫 줄이 있다) */
  closed: boolean;
}

/** 사람마다 나눠 본인 것일 수 있는 부분만 남긴다. 그 아래에 이어지는 사람은 부모·조부모다 */
export function ownPart(lines: readonly Line<CardCell>[], header: boolean): DetailPart<CardCell> {
  const starts = lines.flatMap(([l, r], i) =>
    l?.color === 'stat' || r?.color === 'aptitude' ? [i] : [],
  );
  const top = starts[0] === 0;
  const end = top ? starts[1] : starts[0];
  return {
    kind: top ? (header ? 'self' : 'head') : 'tail',
    lines: lines.slice(0, end),
    closed: end !== undefined,
  };
}

const sameName = (a: string, b: string) => {
  const [x, y] = [normalizeFactorName(a), normalizeFactorName(b)];
  return editDistance(x, y) <= Math.floor(Math.max(x.length, y.length) * 0.34);
};

/**
 * 겹친 줄이 같은지. 작은 글자는 사진마다 다르게 잘못 읽히므로 이름은 절반(둘 이상)이 같으면 되고,
 * 잘 틀리지 않는 별은 다섯에 하나까지만 달라도 된다.
 */
function sameLines(a: readonly Line<RecognizedRow>[], b: readonly Line<RecognizedRow>[]) {
  const n = { cells: 0, names: 0, stars: 0 };
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    for (const c of [0, 1] as const) {
      const [x, y] = [a[i]![c], b[i]![c]];
      if (!x || !y) continue;
      n.cells++;
      if (x.raw && y.raw && sameName(x.name, y.name)) n.names++;
      if (x.stars !== null && y.stars !== null && x.stars !== y.stars) n.stars++;
    }
  return n.names >= Math.max(2, n.cells / 2) && n.stars <= n.cells / 5;
}

/** 첫 줄부터 견준 별이 모두 같으면(열 칸 이상) 이름을 많이 잘못 읽었어도 같은 사람이다 */
function sameStars(a: readonly Line<RecognizedRow>[], b: readonly Line<RecognizedRow>[]) {
  let cells = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    for (const c of [0, 1] as const) {
      const [x, y] = [a[i]![c]?.stars, b[i]![c]?.stars];
      if (!x || !y) continue;
      if (x !== y) return false;
      cells++;
    }
  return cells >= 10;
}

/** 두 번 읽은 칸은 신뢰도가 높은 쪽을 쓰고, 별은 읽힌 쪽을 쓴다 */
function better(a: RecognizedRow | null, b: RecognizedRow | null): RecognizedRow | null {
  if (!a || !b) return a ?? b;
  const [top, rest] = (b.confidence ?? 0) > (a.confidence ?? 0) ? [b, a] : [a, b];
  return top.stars === null && rest.stars !== null ? { ...top, stars: rest.stars } : top;
}

type Part = DetailPart<RecognizedRow> & { image: number };

/** self에 part를 이어 붙인다. 이어지지 않으면 null */
function join(self: Part, part: Part): Part | null {
  const last = part.kind === 'tail' ? self.lines.length - 1 : 0;
  for (let at = 0; at <= last; at++) {
    const end = at + part.lines.length;
    // 목록이 끝난 자리는 두 사진에서 같아야 한다
    if (self.closed && end > self.lines.length) continue;
    if (part.closed && end < self.lines.length) continue;
    const same =
      sameLines(self.lines.slice(at), part.lines) ||
      (part.kind !== 'tail' && sameStars(self.lines, part.lines));
    if (!same) continue;
    const lines = Array.from({ length: Math.max(end, self.lines.length) }, (_, i) => {
      const [a, b] = [self.lines[i], part.lines[i - at]];
      return [
        better(a?.[0] ?? null, b?.[0] ?? null),
        better(a?.[1] ?? null, b?.[1] ?? null),
      ] as Line<RecognizedRow>;
    });
    return { ...self, lines, closed: self.closed || part.closed };
  }
  return null;
}

export interface UnsurePart {
  image: number;
  rows: RecognizedRow[];
}

/** 줄 순서대로 편다. 여러 사진을 이었으면 화면에 이은 순서로 보이게 줄 번호를 다시 매긴다 */
const rowsOf = (p: Part): RecognizedRow[] =>
  p.lines.flatMap((l, row) =>
    l.flatMap((r, column) => (r ? [{ ...r, position: { image: p.image, column, row } }] : [])),
  );

/**
 * 사진들을 맞춰 본인의 줄과 누구 것인지 모르는 줄로 나눈다. 부모 것이 확실하면 버린다.
 * '인자' 띠가 보이는 사진이 서로 다른 사람의 것이면 첫 사람만 본인으로 보고 나머지는 묻는다.
 */
export function resolveParts(parts: readonly Part[]): {
  rows: RecognizedRow[];
  unsure: UnsurePart[];
} {
  const people: Part[] = [];
  /** 이미 아는 사람의 목록에 잇는다. 이어지지 않으면 false */
  const attach = (p: Part) =>
    people.some((person, i) => {
      const joined = join(person, p);
      if (joined) people[i] = joined;
      return joined !== null;
    });
  for (const p of parts) if (p.kind === 'self' && !attach(p)) people.push(p);
  let rest = parts.filter((p) => p.kind !== 'self' && p.lines.length > 0);
  // 사진 순서와 상관없이 더 이을 것이 없을 때까지
  for (let before = -1; before !== rest.length;) {
    before = rest.length;
    rest = rest.filter((p) => !attach(p));
  }
  // 본인의 첫 줄을 아는데 다른 첫 줄이거나, 본인의 목록이 끝난 것을 아는데 이어지지 않으면 부모·조부모다
  const parent = (p: Part) =>
    people.length > 0 && (p.kind === 'head' || people.every((s) => s.closed));
  const [own, ...others] = people;
  return {
    rows: own ? rowsOf(own) : [],
    unsure: [...others, ...rest.filter((p) => !parent(p))]
      .sort((a, b) => a.image - b.image)
      .map((p) => ({ image: p.image, rows: rowsOf(p) })),
  };
}
