/** 키운 정보 합치기(FAC-12, D170). 새 기록이 모르는 칸은 앞서 넣은 값을 남긴다 */
import type { FactorRaisingInput } from '@uma/schema/factors';

/** 앞서 넣은 값이 남은 칸의 종류 */
export type KeptField = 'scenario' | 'trainee' | 'supports' | 'parents' | 'hints';

export interface MergedRaising {
  raising: FactorRaisingInput;
  /** 앞서 넣은 값이 하나라도 남은 칸(묻는 창에 보인다) */
  kept: KeptField[];
}

/**
 * 빈 칸을 앞의 값으로 채운다. 같은 자리의 값이 먼저고, 그 값이 이미 다른 칸에 있으면 남은 값을 넣는다
 * (서포트·부모는 순서에 뜻이 없고 같은 것을 두 번 넣을 수 없다).
 */
function fill(
  next: readonly (string | null)[],
  prev: readonly (string | null)[],
): (string | null)[] {
  const left = prev.filter((x): x is string => x !== null && !next.includes(x));
  return next.map((x, i) => {
    if (x !== null) return x;
    const at = Math.max(0, left.indexOf(prev[i] ?? ''));
    return left.splice(at, 1)[0] ?? null;
  });
}

/**
 * 새 키운 정보로 바꾸되, 새 정보가 모르는 칸(null, 힌트 없음)은 앞의 값을 남긴다.
 * 양쪽의 육성마를 알고 서로 다르면 다른 육성이다: 덱이 섞이지 않게 아무것도 남기지 않는다(D173).
 */
export function mergeRaising(
  prev: FactorRaisingInput | null | undefined,
  next: FactorRaisingInput,
): MergedRaising {
  const other = !!prev?.trainee && !!next.trainee && prev.trainee !== next.trainee;
  if (!prev || other) return { raising: next, kept: [] };
  const supports = fill(next.supports, prev.supports);
  const parents = fill(next.parents, prev.parents);
  const keepHints = !next.hintSkillIds.length && prev.hintSkillIds.length > 0;
  const kept: KeptField[] = [];
  if (next.scenario === null && prev.scenario !== null) kept.push('scenario');
  if (next.trainee === null && prev.trainee !== null) kept.push('trainee');
  if (supports.some((x, i) => x !== next.supports[i])) kept.push('supports');
  if (parents.some((x, i) => x !== next.parents[i])) kept.push('parents');
  if (keepHints) kept.push('hints');
  return {
    raising: {
      ...next,
      scenario: next.scenario ?? prev.scenario,
      trainee: next.trainee ?? prev.trainee,
      supports,
      parents,
      hintSkillIds: keepHints ? prev.hintSkillIds : next.hintSkillIds,
    },
    kept,
  };
}
