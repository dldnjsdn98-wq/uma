/** 합성 fixture와 회귀 기준값(tools/golden)이 함께 쓰는 고정 시드 난수. 소비 순서가 결과를 정하므로 호출 순서를 바꾸지 않는다. */

/** mulberry32 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 목록에서 겹치지 않게 n개를 뽑는다(뽑은 순서대로) */
export function pick(r, list, n) {
  const copy = [...list];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
  return out;
}
