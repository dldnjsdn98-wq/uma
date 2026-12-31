/** 윗세대 적인자 배치: 증조·현조 칸에 어떤 적인자를 둘지 열거한다(카드는 upper-generations.ts가 고른다) */
import type { AptitudeKey, RedFactor } from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import type { Needs, PlannedFactor } from './targets.ts';

/** 적인자 목록에서 그 종류의 별 합 */
export const starsOf = (
  fs: readonly (RedFactor | PlannedFactor | null | undefined)[],
  type: string,
) => fs.reduce((n, f) => n + (f && f.type === type ? f.stars : 0), 0);

/**
 * 현조 4칸 적인자 배치를 열거한다(제너레이터, 먼저 나오는 배치가 우선).
 *
 * 네 칸은 세 묶음의 요구를 함께 채워야 한다: 네 칸 전체 + 이미 정해진 증조 인자 → 조부모 목표,
 * 앞 두 칸 → 증조 1, 뒤 두 칸 → 증조 2. 잠긴 칸은 그 값만, 나머지는 쓸모 있는 종류의 3★ 중에서 고른다.
 * 앞 칸부터 하나씩 정하고, 아직 안 정한 칸은 '그 칸이 낼 수 있는 최대 별'로 보아 묶음 요구를 못 채우면 그 갈래를 버린다.
 */
export function* foundationFactorAssignments(
  globalNeed: Needs,
  childNeeds: readonly Needs[],
  fixedSources: readonly RedFactor[],
  indices: readonly number[],
  locks: Locks,
  output: AptitudeKey,
  {
    shouldStop = () => false,
    allowedTypes = () => null,
  }: {
    shouldStop?: () => boolean;
    allowedTypes?: (i: number) => readonly AptitudeKey[] | null;
  } = {},
): Generator<RedFactor[]> {
  const groups = [
    { at: [0, 1, 2, 3], need: globalNeed, base: fixedSources },
    { at: [0, 1], need: childNeeds[0] ?? {}, base: [] as readonly RedFactor[] },
    { at: [2, 3], need: childNeeds[1] ?? {}, base: [] as readonly RedFactor[] },
  ];
  // 보정할 수 없는 요구(null)가 있으면 어떤 배치도 안 된다
  if (groups.some((g) => Object.values(g.need).includes(null))) return;

  // 고를 종류의 순서가 곧 배치 우선순위다: 증조 요구 → 조부모 요구 → 남길 적인자 → 잔디
  const wanted = (n: Needs) => (Object.keys(n) as AptitudeKey[]).filter((t) => (n[t] ?? 0) > 0);
  const typeOrder = [
    ...new Set<AptitudeKey>([...childNeeds.flatMap(wanted), ...wanted(globalNeed), output, 'turf']),
  ];
  const choices: RedFactor[][] = indices.map((i) => {
    const locked = locks[i]?.factor;
    if (locked) return [{ ...locked }];
    const only = allowedTypes(i);
    return typeOrder.filter((t) => !only || only.includes(t)).map((type) => ({ type, stars: 3 }));
  });
  // 칸마다 종류별 최대 별(아직 안 정한 칸의 낙관값)
  const ceiling = choices.map((list) => {
    const best = new Map<AptitudeKey, number>();
    for (const f of list) best.set(f.type, Math.max(best.get(f.type) ?? 0, f.stars));
    return best;
  });
  const picked: (RedFactor | null)[] = [null, null, null, null];
  const starsAt = (pos: number, type: AptitudeKey) => {
    const f = picked[pos];
    if (f) return f.type === type ? f.stars : 0;
    return ceiling[pos]?.get(type) ?? 0;
  };
  const reachable = () =>
    groups.every((g) =>
      (Object.entries(g.need) as [AptitudeKey, number][]).every(
        ([type, want]) =>
          starsOf(g.base, type) + g.at.reduce((n, pos) => n + starsAt(pos, type), 0) >= want,
      ),
    );
  function* extend(pos: number): Generator<RedFactor[]> {
    if (shouldStop() || !reachable()) return;
    if (pos === 4) {
      yield picked.map((f) => ({ ...f! }));
      return;
    }
    for (const f of choices[pos]!) {
      if (shouldStop()) return;
      picked[pos] = f;
      yield* extend(pos + 1);
    }
    picked[pos] = null;
  }
  yield* extend(0);
}
