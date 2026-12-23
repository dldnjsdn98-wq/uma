/** 여러 장에서 읽은 값을 합쳐 주자에 넣는다(순수). 읽은 값은 모두 확인 필요로 둔다 */
import type { AptitudeKey } from '@uma/domain/grades';
import { aptKey, skillKey, statKey } from '../model.ts';
import { MAX_SKILLS, type Runner } from '../store.ts';
import type { PhotoRead } from './photo.ts';

/** 사진마다 다르게 읽힌 값은 어느 쪽이 맞는지 모르므로 비운다 */
function agreed<V>(values: readonly (V | null | undefined)[]): V | null {
  const found = new Set(values.filter((v): v is V => v != null));
  return found.size === 1 ? [...found][0]! : null;
}

export function mergeReads(reads: readonly PhotoRead[]): Omit<PhotoRead, 'tab'> {
  const statKeys = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
  const aptKeys = new Set(reads.flatMap((r) => Object.keys(r.aptitudes) as AptitudeKey[]));
  const exact = new Set(reads.flatMap((r) => r.skills.exact));
  const guess = new Map(
    reads.flatMap((r) => r.skills.guess.map((g) => [g.skillId, g] as const)).reverse(),
  );
  return {
    stats: Object.fromEntries(
      statKeys.map((k) => [k, agreed(reads.map((r) => r.stats[k]))]),
    ) as PhotoRead['stats'],
    aptitudes: Object.fromEntries(
      [...aptKeys].flatMap((k) => {
        const grade = agreed(reads.map((r) => r.aptitudes[k]));
        return grade == null ? [] : [[k, grade]];
      }),
    ),
    skills: {
      exact: [...exact],
      guess: [...guess.values()].filter((g) => !exact.has(g.skillId)),
      unknown: [...new Set(reads.flatMap((r) => r.skills.unknown))],
    },
  };
}

/** 읽은 값을 넣는다. 사용자가 이미 넣었거나 확인한 값은 바꾸지 않는다 */
export function applyReads(
  runner: Runner,
  { stats, aptitudes, skills }: Omit<PhotoRead, 'tab'>,
): Runner {
  const review = new Set(runner.review);
  const open = (key: string, value: unknown) => value == null || review.has(key);
  const next: Runner = {
    ...runner,
    stats: { ...runner.stats },
    aptitudes: { ...runner.aptitudes },
  };
  for (const [k, v] of Object.entries(stats) as [keyof PhotoRead['stats'], number | null][]) {
    if (v == null || !open(statKey(k), runner.stats[k])) continue;
    next.stats[k] = v;
    review.add(statKey(k));
  }
  for (const [k, v] of Object.entries(aptitudes) as [AptitudeKey, number][]) {
    if (!open(aptKey(k), runner.aptitudes[k])) continue;
    next.aptitudes[k] = v;
    review.add(aptKey(k));
  }
  const fresh = skills.exact
    .filter((id) => !runner.skillIds.includes(id))
    .slice(0, MAX_SKILLS - runner.skillIds.length);
  for (const id of fresh) review.add(skillKey(id));
  return { ...next, skillIds: [...runner.skillIds, ...fresh], review: [...review] };
}
