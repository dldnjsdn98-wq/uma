/**
 * ORB(256비트) 기술자 전수 비교(순수 JS). 가장 가까운 것과 두 번째 거리를 정확히 구한다(어림 없음).
 * OpenCV.js BFMatcher(knn 2)와 고르는 짝이 같고, WASM에 SIMD가 없어 이쪽이 더 빠르다.
 */

/** 기술자를 32비트 단어로 묶은 것(행마다 8단어) */
export type PackedDescriptors = Int32Array;

/** 앞에서부터 count행을 복사해 묶는다(원본이 WASM 메모리여도 뒤에 안전하게 쓸 수 있다) */
export function packDescriptors(bytes: Uint8Array, count: number): PackedDescriptors {
  return new Int32Array(bytes.slice(0, count * 32).buffer);
}

/** 지정한 행만 순서대로 모은다 */
export function pickRows(packed: PackedDescriptors, rows: readonly number[]): PackedDescriptors {
  const out = new Int32Array(rows.length * 8);
  rows.forEach((r, i) => out.set(packed.subarray(r * 8, r * 8 + 8), i * 8));
  return out;
}

/** 4비트 칸마다 켜진 비트 수(0~4) */
export const nibbles = (v: number): number => {
  const pairs = v - ((v >>> 1) & 0x55555555);
  return (pairs & 0x33333333) + ((pairs >>> 2) & 0x33333333);
};
/** 4비트 칸을 8비트 칸으로 옮길 때 쓰는 아래 칸 */
export const LOW = 0x0f0f0f0f;

/**
 * query 행마다 train에서 가장 가까운 행을 찾아, 두 번째보다 뚜렷이 가까우면(Lowe ratio) found를 부른다.
 * 안쪽 고리는 사진 한 장에 수억 번 돈다: 갈래를 줄이려고 중간에 그만두지 않고 8단어를 한꺼번에 센다.
 */
export function ratioMatches(
  query: PackedDescriptors,
  train: PackedDescriptors,
  ratio: number,
  found: (queryRow: number, trainRow: number) => void,
): void {
  // 두 번째가 있어야 비교할 수 있다
  if (train.length < 16) return;
  for (let q = 0; q < query.length; q += 8) {
    const q0 = query[q]!;
    const q1 = query[q + 1]!;
    const q2 = query[q + 2]!;
    const q3 = query[q + 3]!;
    const q4 = query[q + 4]!;
    const q5 = query[q + 5]!;
    const q6 = query[q + 6]!;
    const q7 = query[q + 7]!;
    let first = 257;
    let second = 257;
    let at = 0;
    for (let t = 0; t < train.length; t += 8) {
      // 4비트 칸은 15까지라 세 단어씩 더한 뒤 8비트 칸으로 옮긴다
      const a = nibbles(q0 ^ train[t]!) + nibbles(q1 ^ train[t + 1]!) + nibbles(q2 ^ train[t + 2]!);
      const b =
        nibbles(q3 ^ train[t + 3]!) + nibbles(q4 ^ train[t + 4]!) + nibbles(q5 ^ train[t + 5]!);
      const c = nibbles(q6 ^ train[t + 6]!) + nibbles(q7 ^ train[t + 7]!);
      const bytes =
        (a & LOW) +
        ((a >>> 4) & LOW) +
        (b & LOW) +
        ((b >>> 4) & LOW) +
        (c & LOW) +
        ((c >>> 4) & LOW);
      const halves = (bytes & 0xffff) + (bytes >>> 16);
      const d = (halves & 0xff) + (halves >>> 8);
      if (d < second) {
        if (d < first) {
          second = first;
          first = d;
          at = t;
        } else second = d;
      }
    }
    if (first < ratio * second) found(q >> 3, at >> 3);
  }
}
