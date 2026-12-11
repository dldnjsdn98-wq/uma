/**
 * 프레임 간 추적(CAP-03·05): 스크롤 이동량 추정, 목록 좌표 위치 추적(중복 제거), 다수결.
 * 순수 계산이다.
 */
import { resampleRegion, type GrayImage, type Rect, type RgbaImage } from './image.ts';

/** 목록 영역을 폭 width의 회색조로 줄인다(스크롤 추정용 표본) */
export function scrollSample(
  img: RgbaImage,
  r: Rect,
  width = 240,
): GrayImage & { scale: number; scaleY: number } {
  const scale = Math.min(1, width / r.width);
  const w = Math.max(8, Math.round(r.width * scale));
  const h = Math.max(8, Math.round(r.height * scale));
  const rgba = resampleRegion(img, 4, r, w, h);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    data[i] = Math.round(rgba[o]! * 0.299 + rgba[o + 1]! * 0.587 + rgba[o + 2]! * 0.114);
  }
  return { width: w, height: h, data, scale, scaleY: h / r.height };
}

export interface ScrollEstimate {
  /** 내용이 위로 움직인 양(표본 픽셀). 양수 = 아래로 스크롤. cur[y] ≈ prev[y + dy] */
  dy: number;
  /** 평균 밝기 차(낮을수록 잘 맞음) */
  error: number;
  /** 믿을 만한가(평평하거나 반복 무늬로 모호하면 false) */
  ok: boolean;
}

/**
 * 두 표본의 세로 이동량을 찾는다. 수평 기울기가 큰(글자·테두리) 픽셀만 비교해 평평한 배경의 거짓 일치를 줄인다.
 * maxShift는 표본 높이 비율(기본 0.7). 겹침은 높이의 30% 이상이어야 한다.
 */
export function estimateScroll(prev: GrayImage, cur: GrayImage, maxShift = 0.7): ScrollEstimate {
  if (prev.width !== cur.width || prev.height !== cur.height)
    return { dy: 0, error: 255, ok: false };
  const { width: w, height: h } = prev;
  const pd = prev.data;
  const cd = cur.data;
  // 비교할 픽셀: 현재 표본의 에지
  const pts: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 1; x < w - 1; x += 2) {
      const i = y * w + x;
      if (Math.abs(cd[i + 1]! - cd[i - 1]!) >= 18) pts.push(i);
    }
  }
  if (pts.length < 40) return { dy: 0, error: 0, ok: false };
  const limit = Math.floor(h * Math.min(0.7, maxShift));
  const scores: { dy: number; error: number }[] = [];
  for (let dy = -limit; dy <= limit; dy++) {
    let err = 0;
    let n = 0;
    for (const i of pts) {
      const y = (i / w) | 0;
      const py = y + dy;
      if (py < 0 || py >= h) continue;
      err += Math.abs(pd[i + dy * w]! - cd[i]!);
      n++;
    }
    if (n < pts.length * 0.3) continue;
    scores.push({ dy, error: err / n });
  }
  if (!scores.length) return { dy: 0, error: 255, ok: false };
  let best = scores[0]!;
  for (const s of scores) if (s.error < best.error) best = s;
  // 다른 자리(4px 넘게 떨어진)에서도 비슷하게 맞으면 모호
  let second = Infinity;
  for (const s of scores) if (Math.abs(s.dy - best.dy) > 4) second = Math.min(second, s.error);
  const ok =
    best.error <= 22 &&
    (second === Infinity || second - best.error >= Math.max(3, best.error * 0.35));
  // 소수 자리: 표본 1px가 프레임 몇 px라 정수만 쓰면 스크롤마다 오차가 쌓인다(실기기에서 돌파 칸이 마름모를 벗어남).
  // 오차가 절댓값 합(V자)이라 포물선보다 등각 직선 맞춤이 치우침이 적다
  const at = (d: number) => scores.find((s) => s.dy === d)?.error;
  const l = at(best.dy - 1);
  const r = at(best.dy + 1);
  let frac = 0;
  // 거의 완전히 맞으면(같은 그림·정수 이동) 정수 그대로
  if (l !== undefined && r !== undefined && best.error > 0.5) {
    const den = Math.max(l, r) - best.error;
    if (den > 1e-9) frac = Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / den));
  }
  return { dy: best.dy + frac, error: best.error, ok };
}

export interface TrackPoint {
  x: number;
  y: number;
}

export interface Track<T> {
  key: string;
  x: number;
  y: number;
  /** 몇 번 봤는지 */
  seen: number;
  data: T;
}

export interface Tracker<T> {
  /** 가장 가까운 기존 자리(반경 안)를 돌려주거나 새로 만든다 */
  assign(p: TrackPoint, create: () => T): { track: Track<T>; isNew: boolean };
  /** 반경 안 기존 자리(없으면 null) */
  find(p: TrackPoint): Track<T> | null;
  all(): Track<T>[];
  clear(): void;
}

/**
 * 목록 좌표(스크롤을 더한 내용 좌표) 위치 추적. 같은 카드는 같은 key를 받는다.
 * 새로 본 위치는 평균을 내 조금씩 보정한다(스크롤 추정 오차 흡수).
 */
export function createTracker<T>(radius: number, prefix = 't'): Tracker<T> {
  let tracks: Track<T>[] = [];
  let next = 0;
  const find = (p: TrackPoint) => {
    let best: Track<T> | null = null;
    let bd = radius;
    for (const t of tracks) {
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d <= bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  };
  return {
    find,
    assign(p, create) {
      const hit = find(p);
      if (hit) {
        hit.x = (hit.x * hit.seen + p.x) / (hit.seen + 1);
        hit.y = (hit.y * hit.seen + p.y) / (hit.seen + 1);
        hit.seen++;
        return { track: hit, isNew: false };
      }
      const track: Track<T> = {
        key: `${prefix}${next++}`,
        x: p.x,
        y: p.y,
        seen: 1,
        data: create(),
      };
      tracks.push(track);
      return { track, isNew: true };
    },
    all: () => tracks.slice(),
    clear() {
      tracks = [];
    },
  };
}

export interface VoteResult<T> {
  /** 최다 득표 값(표가 없으면 null) */
  value: T | null;
  votes: number;
  /** null이 아닌 표 수 */
  total: number;
  /** 2표 이상인데 과반이 없으면 true(프레임마다 다르게 읽힘) */
  conflict: boolean;
  /** 값별 득표(많은 순) */
  tally: { value: T; votes: number }[];
}

/** 다수결. null(못 읽음)은 세지 않는다. 동점이면 먼저 나온 값. */
export function majorityVote<T>(
  reads: readonly (T | null | undefined)[],
  key: (v: T) => string = String,
): VoteResult<T> {
  const map = new Map<string, { value: T; votes: number; first: number }>();
  let total = 0;
  reads.forEach((v, i) => {
    if (v == null) return;
    total++;
    const k = key(v);
    const e = map.get(k);
    if (e) e.votes++;
    else map.set(k, { value: v, votes: 1, first: i });
  });
  const tally = [...map.values()].sort((a, b) => b.votes - a.votes || a.first - b.first);
  const top = tally[0];
  return {
    value: top?.value ?? null,
    votes: top?.votes ?? 0,
    total,
    conflict: total >= 2 && !!top && top.votes * 2 <= total,
    tally: tally.map(({ value, votes }) => ({ value, votes })),
  };
}
