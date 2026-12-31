/**
 * 저장할 수 있는 값(객체·배열·원시값)이 같은 내용인지. 저장소를 거치면 새 객체가 되고 키 순서가 바뀌거나
 * undefined 칸이 빠질 수 있어, 순서와 undefined 칸은 따지지 않는다.
 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameValue(x[k], y[k]));
}
