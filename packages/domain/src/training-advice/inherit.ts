/**
 * 계승 인자 선택(TRN-16): 이미 나온 두 결과 가운데 하나를 권한다. 결과를 보고 고르므로 확률은 쓰지 않는다.
 * 점수로 합치지 않고 앞의 기준부터 견준다. 못 읽은 것은 가질 수 있는 가장 작은 값과 큰 값으로 두고, 그 사이에서 순서가 바뀔 수
 * 있으면 권하지 않는다
 */
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import type { AptitudeKey } from '../grades/index.ts';
import { isWeakness } from '../skills/index.ts';
import { learnedSkills, STAT_KEYS, type StatName, type TrainingState } from '../training/index.ts';
import type { StatGap } from './types.ts';

/** 후보 하나에서 읽은 것. 화면에 없는 종류는 비워 둔다 */
export interface InheritOffer {
  /** 오르는 양. 줄은 있는데 값을 못 읽었으면 null */
  stats: Partial<Record<StatName, number | null>>;
  /** up = 오르는 단계 */
  aptitudes: readonly { key: AptitudeKey; up: number }[];
  /** levels = 오르는 힌트 Lv. 못 읽었으면 null */
  hints: readonly { skillId: string; levels: number | null }[];
  /** 무엇인지 알아보지 못한 줄이 있음 */
  unread: boolean;
}
export type InheritOffers = readonly [InheritOffer, InheritOffer];

export interface InheritInput {
  state: Pick<TrainingState, 'hints' | 'acquired'>;
  tiers: BudgetSkills | null;
  /** 목표에 쓰는 적성(마장·거리·각질). 목표가 없으면 null */
  aims: readonly AptitudeKey[] | null;
  gradeOf: (skillId: string) => SkillGrade | null;
  /** 목표 공략의 우선순위에 있는 스킬 */
  guided: (skillId: string) => boolean;
  /** 목표에 모자란 스탯(`shortfalls`). 쓸 수 없으면 null */
  gaps: readonly StatGap[] | null;
  factorRun?: boolean;
  /** 인자작 덱에서 뺀 스킬(같은 계열까지) */
  excluded?: ReadonlySet<string>;
}

/** 본육성의 기준(앞이 먼저). key = 필수와 공략의 우선순위 스킬 */
export const INHERIT_POINTS = ['aptitude', 'key', 'core', 'level', 'stat'] as const;
/** 인자작의 기준. skill = 못 받은 스킬 모두 */
export const INHERIT_FACTOR_POINTS = ['skill', 'level'] as const;
export type InheritPoint = (typeof INHERIT_POINTS)[number] | (typeof INHERIT_FACTOR_POINTS)[number];

/** 한 후보가 다른 후보보다 나은 점 */
export interface InheritEdge {
  point: InheritPoint;
  /** 적어도 이만큼 많다. `better`의 스킬과 적성은 다른 후보에 없는 것의 수 */
  by: number;
  /** 못 읽은 것이 있어 by보다 더 많을 수 있음 */
  more: boolean;
  /** key·core·skill: 다른 후보에 없는 스킬 id */
  skills: string[];
  /** aptitude: 다른 후보보다 더 오르는 적성 */
  aptitudes: AptitudeKey[];
}

/** 두 후보에서 서로 다른 것. values = 후보마다의 값. 없으면 0, 못 읽었으면 null */
export type InheritDiff = { values: [number | null, number | null] } & (
  | { kind: 'aptitude'; key: AptitudeKey; aim: boolean }
  /** use = 이번 비교에서 셈. 이미 배웠거나 힌트 Lv이 가장 높은 스킬은 세지 않는다 */
  | { kind: 'hint'; skillId: string; use: boolean }
  | { kind: 'stat'; stat: StatName }
);

export interface InheritAdvice {
  pick: 0 | 1 | null;
  /**
   * 권하지 않는 까닭. same = 기준이 모두 같음, unread = 못 읽은 것 때문에 순서가 바뀔 수 있음,
   * no-goal = 본육성인데 목표가 없음, no-stat = 나머지는 같고 스탯은 다른데 목표 스탯과 견줄 수 없음
   */
  why: 'same' | 'unread' | 'no-goal' | 'no-stat' | null;
  /** 고른 이유 */
  reason: InheritEdge | null;
  /** 후보마다 다른 후보보다 나은 점(기준 순) */
  better: [InheritEdge[], InheritEdge[]];
  diff: InheritDiff[];
}

/** 힌트 Lv의 끝 */
const MAX_LEVEL = 5;

/** 가질 수 있는 가장 작은 값과 큰 값 */
type Range = readonly [least: number, most: number];

/** 같은 스킬이 여러 줄이면 더한다. 하나라도 못 읽었으면 null */
function levelsOf(offer: InheritOffer): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const { skillId, levels } of offer.hints) {
    const before = out.has(skillId) ? out.get(skillId)! : 0;
    out.set(skillId, before == null || levels == null ? null : before + levels);
  }
  return out;
}
const upOf = (offer: InheritOffer, key: AptitudeKey) =>
  offer.aptitudes.filter((a) => a.key === key).reduce((sum, a) => sum + a.up, 0);

/** 두 후보 → 추천과 이유. 후보의 순서는 화면의 순서다 */
export function compareOffers(i: InheritInput, offers: InheritOffers): InheritAdvice {
  const learned = learnedSkills(i.state, i.tiers);
  const have = (id: string) => i.state.hints[id]?.hintLv ?? 0;
  /** 더 받을 수 있는 힌트 Lv */
  const room = (id: string) => (learned.has(id) ? 0 : Math.max(0, MAX_LEVEL - have(id)));
  const weak = (id: string) => {
    if (!i.tiers) return false;
    // 자료에 없는 스킬은 받을 만한지 모른다
    const s = i.tiers.byId(id);
    return !s || isWeakness({ name: s.name, harm: s.harm === 'penalty' ? 'penalty' : null });
  };
  const pointOf = (id: string): 'key' | 'core' | 'skill' | null => {
    if (i.factorRun) return i.excluded?.has(id) || weak(id) ? null : 'skill';
    const grade = i.gradeOf(id);
    if (grade === 'required' || (grade === 'core' && i.guided(id))) return 'key';
    return grade === 'core' ? 'core' : null;
  };
  const useful = (id: string) => room(id) > 0 && pointOf(id) != null;
  const levels = [levelsOf(offers[0]), levelsOf(offers[1])] as const;

  /** 이 기준에서 새로 받는 스킬 */
  const fresh = (k: 0 | 1, point: InheritPoint) =>
    [...levels[k].keys()].filter((id) => useful(id) && !have(id) && pointOf(id) === point);
  const read = (k: 0 | 1, point: InheritPoint): Range => {
    const offer = offers[k];
    switch (point) {
      case 'aptitude': {
        const up = (i.aims ?? []).reduce((sum, key) => sum + upOf(offer, key), 0);
        return [up, up];
      }
      case 'key':
      case 'core':
      case 'skill': {
        const { length } = fresh(k, point);
        return [length, length];
      }
      case 'level':
        return sum(
          [...levels[k]].filter(([id]) => useful(id)),
          ([id, lv]) =>
            lv == null ? [1, room(id)] : [Math.min(lv, room(id)), Math.min(lv, room(id))],
        );
      case 'stat':
        return sum(i.gaps ?? [], ({ stat, gap }) => {
          const gain = offer.stats[stat];
          return gain === null ? [0, gap] : [Math.min(gap, gain ?? 0), Math.min(gap, gain ?? 0)];
        });
    }
  };
  const points: readonly InheritPoint[] = i.factorRun ? INHERIT_FACTOR_POINTS : INHERIT_POINTS;
  const rows = points.map((point) => {
    const range = (k: 0 | 1): Range => {
      const [least, most] = read(k, point);
      return [least, offers[k].unread ? Infinity : most];
    };
    return { point, ranges: [range(0), range(1)] as const };
  });

  type Row = (typeof rows)[number];
  const rival = (k: 0 | 1) => (k === 0 ? 1 : 0);
  /** 다른 후보에 없는 스킬과, 다른 후보보다 더 오르는 적성 */
  const only = (k: 0 | 1, point: InheritPoint) => ({
    skills: fresh(k, point).filter((id) => !levels[rival(k)].has(id)),
    aptitudes:
      point === 'aptitude'
        ? (i.aims ?? []).filter((key) => upOf(offers[k], key) > upOf(offers[rival(k)], key))
        : [],
  });
  const edge = (k: 0 | 1, { point, ranges }: Row): InheritEdge[] => {
    const [mine, other] = [ranges[k], ranges[rival(k)]];
    const by = mine[0] - other[1];
    const more = mine[1] > mine[0] || other[1] > other[0];
    return by > 0 ? [{ point, by, more, ...only(k, point) }] : [];
  };
  /** 합이 뒤져도 이쪽에만 있는 것은 나은 점이다. 다른 후보에 못 읽은 줄이 있으면 그쪽에도 있을 수 있다 */
  const plus = (k: 0 | 1, row: Row): InheritEdge[] => {
    if (row.point === 'level' || row.point === 'stat') return edge(k, row);
    const has = only(k, row.point);
    const by = has.skills.length + has.aptitudes.length;
    return by > 0 && !offers[rival(k)].unread
      ? [{ point: row.point, by, more: offers[k].unread, ...has }]
      : [];
  };
  const better: InheritAdvice['better'] = [
    rows.flatMap((r) => plus(0, r)),
    rows.flatMap((r) => plus(1, r)),
  ];
  const base = { better, diff: diffOf(offers, levels, i, useful) };
  if (!i.factorRun && !i.aims) return { ...base, pick: null, why: 'no-goal', reason: null };

  /** 앞의 기준에서 이쪽이 같거나 나을 수 있음 */
  let lean: 0 | 1 | null = null;
  for (const row of rows) {
    const [a, b] = row.ranges;
    const same = a[0] === a[1] && b[0] === b[1] && a[0] === b[0];
    if (same) continue;
    const side = a[0] >= b[1] ? 0 : b[0] >= a[1] ? 1 : null;
    // 앞에서 저쪽이 나을 수도 있었는데 여기서 이쪽이 나으면 어느 쪽인지 모른다
    if (side == null || (lean != null && lean !== side))
      return { ...base, pick: null, why: 'unread', reason: null };
    const [reason] = edge(side, row);
    if (reason) return { ...base, pick: side, why: null, reason };
    lean = side;
  }
  const skipped = !i.factorRun && !i.gaps && base.diff.some((d) => d.kind === 'stat');
  const why = lean != null ? 'unread' : skipped ? 'no-stat' : 'same';
  return { ...base, pick: null, why, reason: null };
}

function sum<T>(xs: readonly T[], of: (x: T) => Range): Range {
  return xs.map(of).reduce<Range>((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
}

/** 서로 다른 것: 목표에 쓰는 적성, 다른 적성, 세는 힌트, 세지 않는 힌트, 스탯 순 */
function diffOf(
  offers: InheritOffers,
  levels: readonly [Map<string, number | null>, Map<string, number | null>],
  { aims, factorRun }: InheritInput,
  useful: (id: string) => boolean,
): InheritDiff[] {
  const pair = <T>(of: (k: 0 | 1) => T): [T, T] => [of(0), of(1)];
  const differ = (d: InheritDiff) => d.values[0] !== d.values[1] || d.values[0] == null;
  const keys = [...new Set(offers.flatMap((o) => o.aptitudes.map((a) => a.key)))];
  const aim = (key: AptitudeKey) => !factorRun && !!aims?.includes(key);
  const ids = [...new Set(levels.flatMap((l) => [...l.keys()]))];
  const first = <T>(xs: T[], yes: (x: T) => boolean) => [
    ...xs.filter(yes),
    ...xs.filter((x) => !yes(x)),
  ];
  return [
    ...first(keys, aim).map((key): InheritDiff => ({
      kind: 'aptitude',
      key,
      aim: aim(key),
      values: pair((k) => upOf(offers[k], key)),
    })),
    ...first(ids, useful).map((skillId): InheritDiff => ({
      kind: 'hint',
      skillId,
      use: useful(skillId),
      values: pair((k) => (levels[k].has(skillId) ? levels[k].get(skillId)! : 0)),
    })),
    ...STAT_KEYS.map((stat): InheritDiff => ({
      kind: 'stat',
      stat,
      values: pair((k) => (offers[k].stats[stat] === undefined ? 0 : offers[k].stats[stat])),
    })),
  ].filter(differ);
}
