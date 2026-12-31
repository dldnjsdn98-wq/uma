/**
 * ORB(256비트) 기술자용 LSH 색인(순수 JS). 표마다 정해 둔 비트 몇 개로 버킷을 나누고,
 * 질의는 같은 버킷의 후보만 정확한 해밍 거리로 비교한다. 전수 비교(BF)보다 수백 배 적게 계산한다.
 * 비트 위치는 고정 난수(결정적)라 같은 입력이면 같은 결과다.
 */
import { LOW, nibbles } from './exact-knn.ts';

const POP = new Uint8Array(256);
for (let i = 0; i < 256; i++) POP[i] = (i & 1) + POP[i >> 1]!;

export function hamming(a: Uint8Array, ai: number, b: Uint8Array, bi: number): number {
  let d = 0;
  for (let k = 0; k < 32; k++) d += POP[a[ai + k]! ^ b[bi + k]!]!;
  return d;
}

export interface LshIndex {
  /** 질의 기술자(q의 qi바이트부터 32바이트)의 가까운 이웃 k개(거리 순): [행, 거리, …] */
  knn(q: Uint8Array, qi: number, k: number): { row: number; dist: number }[];
  readonly rows: number;
}

/**
 * 앞에서부터 rows행을 32비트 단어(행마다 8개)로 본다. 시작 위치가 4바이트로 맞으면 복사하지 않고(템플릿 전체는 약 8MB),
 * 맞지 않으면 복사한다. 뒤에 남는 바이트는 보지 않는다
 */
const wordsOf = (bytes: Uint8Array, rows: number): Int32Array =>
  bytes.byteOffset % 4 === 0
    ? new Int32Array(bytes.buffer, bytes.byteOffset, rows * 8)
    : new Int32Array(bytes.slice(0, rows * 32).buffer);

export interface LshOptions {
  tables?: number;
  bits?: number;
  seed?: number;
}

export function createLshIndex(data: Uint8Array, rows: number, o: LshOptions = {}): LshIndex {
  const tables = o.tables ?? 16;
  const bits = o.bits ?? 14;
  let s = (o.seed ?? 12345) >>> 0;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const positions: Uint16Array[] = [];
  for (let t = 0; t < tables; t++) {
    const set = new Set<number>();
    while (set.size < bits) set.add(Math.floor(rnd() * 256));
    positions.push(Uint16Array.from([...set]));
  }
  const keyOf = (d: Uint8Array, off: number, pos: Uint16Array) => {
    let key = 0;
    for (let i = 0; i < pos.length; i++) {
      const p = pos[i]!;
      key = (key << 1) | ((d[off + (p >> 3)]! >> (p & 7)) & 1);
    }
    return key;
  };
  const size = 1 << bits;
  const offsets: Uint32Array[] = [];
  const items: Uint32Array[] = [];
  for (let t = 0; t < tables; t++) {
    const pos = positions[t]!;
    const keys = new Uint32Array(rows);
    const count = new Uint32Array(size + 1);
    for (let r = 0; r < rows; r++) {
      const k = keyOf(data, r * 32, pos);
      keys[r] = k;
      count[k + 1]!++;
    }
    for (let i = 0; i < size; i++) count[i + 1]! += count[i]!;
    const fillAt = count.slice(0, size);
    const list = new Uint32Array(rows);
    for (let r = 0; r < rows; r++) list[fillAt[keys[r]!]!++] = r;
    offsets.push(count);
    items.push(list);
  }
  const words = wordsOf(data, rows);
  const query = new Int32Array(8);
  const queryBytes = new Uint8Array(query.buffer);
  const stamp = new Uint32Array(rows);
  let epoch = 0;
  return {
    rows,
    knn(q, qi, k) {
      epoch++;
      for (let i = 0; i < 32; i++) queryBytes[i] = q[qi + i]!;
      const q0 = query[0]!;
      const q1 = query[1]!;
      const q2 = query[2]!;
      const q3 = query[3]!;
      const q4 = query[4]!;
      const q5 = query[5]!;
      const q6 = query[6]!;
      const q7 = query[7]!;
      const best: { row: number; dist: number }[] = [];
      for (let t = 0; t < tables; t++) {
        const key = keyOf(q, qi, positions[t]!);
        const off = offsets[t]!;
        const list = items[t]!;
        for (let i = off[key]!; i < off[key + 1]!; i++) {
          const r = list[i]!;
          if (stamp[r] === epoch) continue;
          stamp[r] = epoch;
          // hamming과 같은 값. 특징점마다 수백 번 세는 안쪽 고리라 바이트 32번 대신 8단어를 한꺼번에 센다(exact-knn과 같은 방식)
          const w = r * 8;
          const a =
            nibbles(q0 ^ words[w]!) + nibbles(q1 ^ words[w + 1]!) + nibbles(q2 ^ words[w + 2]!);
          const b =
            nibbles(q3 ^ words[w + 3]!) + nibbles(q4 ^ words[w + 4]!) + nibbles(q5 ^ words[w + 5]!);
          const c = nibbles(q6 ^ words[w + 6]!) + nibbles(q7 ^ words[w + 7]!);
          const bytes =
            (a & LOW) +
            ((a >>> 4) & LOW) +
            (b & LOW) +
            ((b >>> 4) & LOW) +
            (c & LOW) +
            ((c >>> 4) & LOW);
          const halves = (bytes & 0xffff) + (bytes >>> 16);
          const dist = (halves & 0xff) + (halves >>> 8);
          if (best.length < k || dist < best[best.length - 1]!.dist) {
            let j = best.length < k ? best.length : k - 1;
            if (best.length < k) best.push({ row: r, dist });
            while (j > 0 && best[j - 1]!.dist > dist) {
              best[j] = best[j - 1]!;
              j--;
            }
            best[j] = { row: r, dist };
          }
        }
      }
      return best;
    },
  };
}
