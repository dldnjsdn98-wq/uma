/** 1차원 구간 집합(목록 좌표에서 이미 대조한 범위) */
export type Range = readonly [number, number];

/** 겹치거나 맞닿은 구간을 합친다 */
export function addRange(set: readonly Range[], r: Range): Range[] {
  if (r[1] <= r[0]) return [...set];
  const all = [...set, r].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [lo, hi] of all) {
    const last = out[out.length - 1];
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

/** 두 구간이 겹친 부분(없으면 null) */
export function intersect(a: Range, b: Range): Range | null {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return hi > lo ? [lo, hi] : null;
}

/** r에서 set이 덮지 않은 부분 */
export function subtractRanges(r: Range, set: readonly Range[]): Range[] {
  let parts: Range[] = r[1] > r[0] ? [r] : [];
  for (const [lo, hi] of set) {
    const next: Range[] = [];
    for (const [a, b] of parts) {
      if (hi <= a || lo >= b) next.push([a, b]);
      else {
        if (lo > a) next.push([a, lo]);
        if (hi < b) next.push([hi, b]);
      }
    }
    parts = next;
  }
  return parts;
}
