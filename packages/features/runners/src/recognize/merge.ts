/** 여러 장에서 읽은 값을 합쳐 주자에 넣는다(순수). 읽은 값은 모두 확인 필요로 둔다 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { StatKeyName } from '@uma/schema/goal';
import { aptKey, skillKey, statKey } from '../model.ts';
import { MAX_SKILLS, type Runner } from '../store.ts';
import type { PhotoRead } from './photo.ts';

/** 사진마다 다르게 읽힌 값은 어느 쪽이 맞는지 모르므로 비운다 */
function agreed<V>(values: readonly (V | null | undefined)[]): V | null {
  const found = new Set(values.filter((v): v is V => v != null));
  return found.size === 1 ? [...found][0]! : null;
}

/** 합친 값. 육성 우마무스메는 사용자가 고르므로 따로 합친다(mergeCards) */
export type MergedReads = Omit<PhotoRead, 'tab' | 'cardIds'>;

type Stats = PhotoRead['stats'];
const STAT_KEYS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
/** 함께 읽은 스탯이 이만큼 다르면 다른 주자다. 하나는 잘못 읽은 것일 수 있다 */
const OTHER_STATS = 2;

const statsDiffer = (a: Stats, b: Stats) =>
  STAT_KEYS.filter((k) => a[k] != null && b[k] != null && a[k] !== b[k]).length >= OTHER_STATS;

/** 두 후보 목록이 서로 다른 우마무스메인지. 한쪽이라도 모르면 아니다 */
export const cardsDiffer = (a: readonly string[], b: readonly string[]) =>
  a.length > 0 && b.length > 0 && !a.some((id) => b.includes(id));

/**
 * 사진마다 찾은 후보를 좁힌다. 머리가 안 보인 사진은 후보에서 세지 않는다.
 * 겹치는 후보가 하나도 없거나, 어느 두 장의 스탯이 여럿 다르면 다른 주자의 사진이 섞인 것이다(mixed)
 */
export function mergeCards(reads: readonly Pick<PhotoRead, 'cardIds' | 'stats'>[]): {
  cardIds: string[];
  mixed: boolean;
} {
  const seen = reads.map((r) => r.cardIds).filter((ids) => ids.length > 0);
  const cardIds = (seen[0] ?? []).filter((id) => seen.every((ids) => ids.includes(id)));
  const mixed =
    (seen.length > 0 && cardIds.length === 0) ||
    reads.some((a, i) => reads.slice(i + 1).some((b) => statsDiffer(a.stats, b.stats)));
  return { cardIds: mixed ? [] : cardIds, mixed };
}

export function mergeReads(reads: readonly PhotoRead[]): MergedReads {
  const aptKeys = new Set(reads.flatMap((r) => Object.keys(r.aptitudes) as AptitudeKey[]));
  const exact = new Set(reads.flatMap((r) => r.skills.exact));
  const guess = new Map(
    reads.flatMap((r) => r.skills.guess.map((g) => [g.skillId, g] as const)).reverse(),
  );
  return {
    stats: Object.fromEntries(
      STAT_KEYS.map((k) => [k, agreed(reads.map((r) => r.stats[k]))]),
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
export function applyReads(runner: Runner, { stats, aptitudes, skills }: MergedReads): Runner {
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

/** 주자에 남은 확인 안 한 스탯이 이번 사진과 여럿 다른지. 그러면 앞서 읽은 것은 다른 주자의 값이다 */
export function hasOtherReads(runner: Runner, { stats }: Pick<MergedReads, 'stats'>): boolean {
  const pending = Object.fromEntries(
    STAT_KEYS.map((k) => [k, runner.review.includes(statKey(k)) ? runner.stats[k] : null]),
  ) as Stats;
  return statsDiffer(pending, stats);
}

export interface StatDiff {
  key: StatKeyName;
  mine: number;
  photo: number;
}

/** 자릿수가 같고 숫자 하나만 다름. 글자 인식이 한 자리를 잘못 읽은 것일 수 있다 */
function oneDigitOff(a: number, b: number): boolean {
  const [x, y] = [String(a), String(b)];
  return x.length === y.length && [...x].filter((d, i) => d !== y[i]).length === 1;
}

/**
 * 직접 넣었거나 확인한 스탯과 분명히 다른 사진이면 다른 칸들, 아니면 빈 배열(D351).
 * 둘 이상 다르고 그 가운데 하나는 한 자리 오인식으로 볼 수 없거나, 셋 이상 다를 때다. 못 읽은 칸은 세지 않는다
 */
export function confirmedDiffs(runner: Runner, { stats }: Pick<MergedReads, 'stats'>): StatDiff[] {
  const diffs = STAT_KEYS.flatMap((key) => {
    const [mine, photo] = [runner.stats[key], stats[key]];
    const same = mine == null || photo == null || mine === photo;
    return same || runner.review.includes(statKey(key)) ? [] : [{ key, mine, photo }];
  });
  const clear =
    diffs.length > OTHER_STATS ||
    (diffs.length === OTHER_STATS && diffs.some((d) => !oneDigitOff(d.mine, d.photo)));
  return clear ? diffs : [];
}

/** 사진을 넣어 새로 생기거나 바뀐 값의 수 */
export const countChanged = (before: Runner, after: Runner): number =>
  STAT_KEYS.filter((k) => before.stats[k] !== after.stats[k]).length +
  (Object.keys(after.aptitudes) as AptitudeKey[]).filter(
    (k) => before.aptitudes[k] !== after.aptitudes[k],
  ).length +
  after.skillIds.filter((id) => !before.skillIds.includes(id)).length;
