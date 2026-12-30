/**
 * 목록 카드 줄 맞춤: 대조 중심의 세로 오차를 카드 아래 테두리로 고친다(돌파 마름모를 읽기 전, CAP-04).
 */
import type { Rect } from '@uma/vision';
import type { RecognizerContext } from '../registry.ts';

/** 카드 아래 테두리 찾는 범위(카드 높이 비율, 위아래) */
const EDGE_SEARCH = 0.09;
/** 줄 사이 빈 곳(아래 카드 테두리 → 다음 줄 카드 위 테두리) 기본값(카드 높이 비율, 폴드·태블릿 실측 약 0.15) */
const ROW_GAP = 0.15;

const median = (xs: readonly number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor((v.length - 1) / 2);
  return v.length % 2 ? v[m]! : (v[m]! + v[m + 1]!) / 2;
};

/** 세로 위치가 카드 높이의 35% 안인 카드끼리 한 줄(위에서부터) */
function groupRows(arts: readonly Rect[], th: number): Rect[][] {
  const rows: Rect[][] = [];
  for (const a of [...arts].sort((p, q) => p.y - q.y)) {
    const row = rows[rows.length - 1];
    if (row && a.y - row[row.length - 1]!.y <= th * 0.35) row.push(a);
    else rows.push([a]);
  }
  return rows;
}

/**
 * 줄 하나의 카드 아래 테두리가 기준(base + th)에서 몇 px 벗어났는지(뚜렷하지 않거나 띠가 목록 밖이면 0).
 * 카드 아래 테두리 = 센 가로 경계 + 그 밑 줄 사이 빈 곳(경계가 거의 없는 gap px). 다음 줄 카드의 위 테두리 밑은
 * 그림이라 경계가 많다: 점수 = 경계 − 2 × 밑 빈 곳 평균 경계
 */
async function bottomEdgeShift(
  ctx: RecognizerContext,
  frameId: number,
  row: readonly Rect[],
  base: number,
  th: number,
  gap: number,
  list: Rect,
): Promise<number> {
  const R = Math.max(4, Math.round(th * EDGE_SEARCH));
  const x0 = Math.max(list.x, Math.round(Math.min(...row.map((a) => a.x))));
  const x1 = Math.min(list.x + list.width, Math.round(Math.max(...row.map((a) => a.x + a.width))));
  const y0 = Math.round(base + th - R - 2);
  const y1 = Math.min(list.y + list.height, Math.round(base + th + R + gap + 2));
  if (x1 - x0 <= 4 || y0 < list.y || y1 - y0 <= 2 * R) return 0;
  const strip = await ctx.analyzer.crop(
    frameId,
    { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    4096,
  );
  const lum = (x: number, y: number) => {
    const o = (y * strip.width + x) * 4;
    return strip.data[o]! * 0.299 + strip.data[o + 1]! * 0.587 + strip.data[o + 2]! * 0.114;
  };
  const k = strip.width / (x1 - x0);
  /** 높이 y(프레임)의 가로 경계 세기: 줄 카드들 폭 가운데 80% 평균. 띠 밖이면 null */
  const edge = (y: number): number | null => {
    const yy = Math.round((y - y0) * k);
    if (yy < 1 || yy >= strip.height - 1) return null;
    let sum = 0;
    let n = 0;
    for (const a of row) {
      const xa = Math.max(0, Math.round((a.x + a.width * 0.1 - x0) * k));
      const xb = Math.min(strip.width, Math.round((a.x + a.width * 0.9 - x0) * k));
      for (let x = xa; x < xb; x++) {
        sum += Math.abs(lum(x, yy - 1) - lum(x, yy + 1));
        n++;
      }
    }
    return n ? sum / n : 0;
  };
  const scores: number[] = [];
  /** 밑 빈 곳이 절반 넘게 보이는 후보의 점수(나머지는 0) */
  const verified: number[] = [];
  for (let d = -R; d <= R; d++) {
    const yb = base + th + d;
    let below = 0;
    let n = 0;
    let seen = 0;
    for (let j = 2; j < gap - 1; j++) {
      const e = edge(yb + j);
      below += e ?? 0;
      if (e !== null) seen++;
      n++;
    }
    const score = Math.max(0, (edge(yb) ?? 0) - (2 * below) / Math.max(1, seen));
    scores.push(score);
    verified.push(seen * 2 >= n ? score : 0);
  }
  const top = Math.max(...scores);
  // 띠가 목록 끝에서 잘리면 다음 줄 위 테두리의 밑 그림이 안 보여 빈 곳처럼 점수가 높다: 밑을 확인한 뚜렷한 경계가
  // 있으면 그것을 먼저 고른다(리뷰 1-B4)
  const sure = Math.max(...verified);
  if (sure >= top * 0.5 && sure > 0 && sure >= median(scores) * 1.3)
    return verified.indexOf(sure) - R;
  return top > 0 && top >= median(scores) * 1.3 ? scores.indexOf(top) - R : 0;
}

/**
 * 같은 줄 카드의 그림 사각형 y를 줄 하나로 맞춘다(arts를 고친다).
 * 줄 중앙값 둘레 ±EDGE_SEARCH 안에서 "카드 아래 테두리"를 찾는다: 카드 폭 가운데 80%에 걸친 가로 밝기 경계가 세고,
 * 그 밑 줄 사이 간격(gap px)은 경계가 거의 없는 높이. 경계 하나만 보면 대조 오차로 중앙값이 밀렸을 때 다음 줄 카드의
 * 위 테두리(밑이 그림)를 잡는다.
 * 줄 간격은 이 프레임의 줄 중앙값 간격 − 카드 높이(줄이 하나면 ROW_GAP). 뚜렷하지 않으면(최고값이 중앙값의
 * 1.3배 미만) 줄 중앙값만 쓴다. 대조 중심 하나의 세로 오차(실기기 5~10px)가 6~8px 마름모를 벗어나게 하던 문제(APK 104).
 */
export async function alignRowsToBottomEdge(
  ctx: RecognizerContext,
  frameId: number,
  arts: Rect[],
  th: number,
  list: Rect,
): Promise<void> {
  const rows = groupRows(arts, th);
  const bases = rows.map((row) => median(row.map((a) => a.y)));
  const pitches = bases
    .slice(1)
    .map((b, i) => b - bases[i]!)
    .filter((d) => d > th);
  const gap = Math.round(
    pitches.length ? Math.min(th * 0.4, Math.max(2, median(pitches) - th)) : th * ROW_GAP,
  );
  for (const [r, row] of rows.entries()) {
    const base = bases[r]!;
    const shift = await bottomEdgeShift(ctx, frameId, row, base, th, gap, list);
    for (const a of row) a.y = base + shift;
  }
}
