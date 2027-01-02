/**
 * 두 열의 칸을 줄로 묶기(순수, D500). 한 줄의 두 칸은 세로로 조금 어긋나게 잡힐 수 있어, 가까운 것끼리만 묶으면 위아래 줄의
 * 칸과 엇갈린다. 두 열의 위아래 순서를 지키는 짝만 본다
 */

/**
 * 왼쪽 칸과 오른쪽 칸의 짝을 `worth − gap`의 합이 가장 크게 고른다. left와 right는 위에서부터이고, gap이 null이면 짝이 될 수
 * 없다. worth가 gap보다 훨씬 크면 짝이 많은 것이 먼저고, 그 가운데 차이의 합이 가장 작은 것이다.
 * lone은 왼쪽 칸(left의 i번째)을 짝 없이 둘 때 빼는 값이다: 오른쪽이 비는 것은 한 사람의 끝줄뿐이라, 그 밖의 줄을 비우지 않게 한다
 */
export function pairColumns<T>(
  left: readonly T[],
  right: readonly T[],
  gap: (l: T, r: T) => number | null,
  worth: number,
  lone: (i: number) => number = () => 0,
): [T, T][] {
  /** best[i][j] = left의 i번째, right의 j번째부터 아래로 얻을 수 있는 가장 큰 합 */
  const best = Array.from({ length: left.length + 1 }, () =>
    new Array<number>(right.length + 1).fill(0),
  );
  const paired = (i: number, j: number): number => {
    const g = gap(left[i]!, right[j]!);
    return g === null ? -Infinity : worth - g + best[i + 1]![j + 1]!;
  };
  for (let i = left.length - 1; i >= 0; i--) {
    best[i]![right.length] = best[i + 1]![right.length]! - lone(i);
    for (let j = right.length - 1; j >= 0; j--)
      best[i]![j] = Math.max(best[i + 1]![j]! - lone(i), best[i]![j + 1]!, paired(i, j));
  }
  const out: [T, T][] = [];
  for (let i = 0, j = 0; i < left.length && j < right.length;) {
    if (best[i]![j] === paired(i, j)) out.push([left[i++]!, right[j++]!]);
    else if (best[i]![j] === best[i + 1]![j]! - lone(i)) i++;
    else j++;
  }
  return out;
}
