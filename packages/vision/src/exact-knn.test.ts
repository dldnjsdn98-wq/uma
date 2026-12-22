import { describe, expect, it } from 'vitest';
import { packDescriptors, pickRows, ratioMatches } from './exact-knn.ts';
import { hamming } from './lsh.ts';

/** 결정적 난수 기술자 n개(32바이트씩) */
function descriptors(n: number, seed: number): Uint8Array {
  let s = seed;
  return Uint8Array.from({ length: n * 32 }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  });
}

/** 바이트로 하나씩 세는 기준 구현 */
function naive(q: Uint8Array, t: Uint8Array, ratio: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < q.length / 32; i++) {
    const d = Array.from({ length: t.length / 32 }, (_, j) => hamming(q, i * 32, t, j * 32));
    const [first, second] = [...d].sort((a, b) => a - b);
    if (first! < ratio * second!) out.push([i, d.indexOf(first!)]);
  }
  return out;
}

const run = (q: Uint8Array, t: Uint8Array, ratio: number) => {
  const out: [number, number][] = [];
  ratioMatches(
    packDescriptors(q, q.length / 32),
    packDescriptors(t, t.length / 32),
    ratio,
    (a, b) => out.push([a, b]),
  );
  return out;
};

describe('ratioMatches', () => {
  it('바이트로 하나씩 센 결과와 같은 짝을 고른다', () => {
    const train = descriptors(300, 7);
    const query = descriptors(80, 11);
    // 절반은 train의 한 행을 조금씩 바꾼 것(가까운 짝이 생긴다)
    for (let i = 0; i < 40; i++) {
      query.set(train.subarray(i * 5 * 32, i * 5 * 32 + 32), i * 32);
      for (let k = 0; k < i % 12; k++) query[i * 32 + k * 2]! ^= 0b10110;
    }
    const got = run(query, train, 0.72);
    expect(got).toEqual(naive(query, train, 0.72));
    expect(got.length).toBeGreaterThanOrEqual(40);
    // 느슨한 기준에서도 같다
    expect(run(query, train, 0.95)).toEqual(naive(query, train, 0.95));
  });

  it('거리 0과 256(모두 다름)을 정확히 센다', () => {
    const zeros = new Uint8Array(32);
    const pair = new Uint8Array(64).fill(0xff, 32);
    expect(run(zeros, pair, 0.01)).toEqual([[0, 0]]);
    // 똑같이 가까운 둘이 있으면 고르지 않는다
    expect(run(zeros, new Uint8Array(64), 0.72)).toEqual([]);
  });

  it('비교할 두 번째가 없으면 아무것도 고르지 않는다', () => {
    expect(run(new Uint8Array(32), new Uint8Array(32), 0.72)).toEqual([]);
    expect(run(new Uint8Array(32), new Uint8Array(0), 0.72)).toEqual([]);
  });
});

describe('pickRows', () => {
  it('지정한 행만 순서대로 모은다', () => {
    const d = descriptors(5, 3);
    const all = packDescriptors(d, 5);
    expect([...pickRows(all, [3, 1])]).toEqual([...all.subarray(24, 32), ...all.subarray(8, 16)]);
  });
});
