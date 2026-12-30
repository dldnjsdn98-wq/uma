/**
 * 서포트 카드 성능(DECK-06·12, T07). 순수 함수.
 *
 * - 성능 값은 T01 슬림본(support-performance.json)의 돌파 단계별 값만 쓴다. 돌파 → 레벨 표는
 *   카드의 `levels`(limit-break.json과 교차 확인된 값)를 그대로 쓰고 여기서 하드코딩하지 않는다.
 * - 상대 성능 = 같은 등급·유형 카드의 **풀돌 최댓값** 대비 비율(0~100)의 항목 평균(현행 relativePerformance).
 *   현행은 비교 레벨을 50으로 고정했다. 여기서는 카드마다 돌파를 받아 "내 돌파 기준"이면
 *   덜 돌파한 카드가 그만큼 낮게 나온다. 풀돌 기준이면 현행과 같다.
 */
import type { LimitBreak } from '@uma/schema';
import type {
  LimitBreakRow,
  PerformanceMetricKey,
  SkillDetail,
  SupportSkillBonus,
  SupportType,
} from '@uma/schema/data';
import type { SkillIndex } from '../skills/index.ts';

/** 돌파 단계 0~4(4 = 풀돌) */
export type LimitBreakStep = 0 | 1 | 2 | 3 | 4;
export const FULL_LB: LimitBreakStep = 4;
const SSR = 3;

/** 성능 묶음 3개와 묶음별 항목(현행과 같음) */
export type PerfGroup = 'hint' | 'pt' | 'training';
export const PERF_GROUPS: Readonly<Record<PerfGroup, readonly PerformanceMetricKey[]>> = {
  hint: ['hintLevel', 'hintRate'],
  pt: ['skillPt', 'initialPt', 'race'],
  training: ['training', 'friendship', 'motivation', 'specialty', 'bond'],
};
export const PERF_GROUP_KEYS: readonly PerfGroup[] = ['hint', 'pt', 'training'];

/** 계산에 쓰는 카드 성능(슬림본 + 서포트 유형) */
export interface PerfCard {
  id: string;
  rarity: number;
  type: SupportType;
  /** levels[i] = 돌파 i의 레벨 상한 */
  levels: readonly number[];
  /** values[metric][i] = levels[i]에서의 값. null = 자료 없음 */
  values: Readonly<Partial<Record<PerformanceMetricKey, readonly (number | null)[]>>>;
}

/** 성능 기준: 내 돌파(기본) / 모두 풀돌 */
export type PerfBasis = 'mine' | 'max';

/**
 * 계산용 돌파 단계. R·SR은 항상 풀돌(COL-06), SSR 미입력(null)은 0돌(총괄 확정, docs/06 4장),
 * 풀돌 기준이면 4.
 */
export function stepOf(rarity: number, lb: LimitBreak, basis: PerfBasis = 'mine'): LimitBreakStep {
  if (basis === 'max' || rarity < SSR) return FULL_LB;
  return (lb ?? 0) as LimitBreakStep;
}

/** 돌파 → 레벨 상한(limit-break.json 표). 모르는 등급은 undefined */
export function levelOf(
  table: readonly LimitBreakRow[],
  rarity: number,
  lb: LimitBreak,
  basis: PerfBasis = 'mine',
): number | undefined {
  return table.find((r) => r.rarity === rarity)?.levels[stepOf(rarity, lb, basis)];
}

/** 돌파 단계에서의 효과 값. 자료 없음·범위 밖은 null */
export function effectAt(
  card: PerfCard,
  metric: PerformanceMetricKey,
  step: LimitBreakStep,
): number | null {
  return card.values[metric]?.[step] ?? null;
}

/** 레벨에서의 효과 값(레벨이 돌파 상한 중 하나일 때만. 그 밖은 슬림본에 없어 null) */
export function effectAtLevel(
  card: PerfCard,
  metric: PerformanceMetricKey,
  level: number,
): number | null {
  const i = card.levels.indexOf(level);
  return i < 0 ? null : effectAt(card, metric, i as LimitBreakStep);
}

const peerKey = (c: Pick<PerfCard, 'rarity' | 'type'>) => `${c.rarity}:${c.type}`;

/** 같은 등급·유형 카드의 항목별 풀돌 최댓값(0 이상). 비교 기준 */
export type PeerMaxima = ReadonlyMap<
  string,
  Readonly<Partial<Record<PerformanceMetricKey, number>>>
>;

export function peerMaxima(cards: readonly PerfCard[]): PeerMaxima {
  const out = new Map<string, Partial<Record<PerformanceMetricKey, number>>>();
  for (const c of cards) {
    const key = peerKey(c);
    const row = out.get(key) ?? {};
    for (const metrics of Object.values(PERF_GROUPS))
      for (const m of metrics) {
        const v = effectAt(c, m, FULL_LB);
        row[m] = Math.max(row[m] ?? 0, v ?? 0);
      }
    out.set(key, row);
  }
  return out;
}

export interface PerfTerm {
  metric: PerformanceMetricKey;
  value: number | null;
  /** 같은 등급·유형의 풀돌 최댓값 */
  max: number;
  /** 0~100, 값 없음은 null */
  score: number | null;
}
export interface PerfGroupScore {
  /** 항목 평균(0~100). 항목 하나라도 값이 없으면 null(현행: 가점 보류) */
  score: number | null;
  terms: readonly PerfTerm[];
}
export type RelativePerformance = Readonly<Record<PerfGroup, PerfGroupScore>>;

/** 상대 성능: 돌파 단계 step에서의 값 ÷ 같은 등급·유형 풀돌 최댓값 */
export function relativePerformance(
  card: PerfCard,
  step: LimitBreakStep,
  maxima: PeerMaxima,
): RelativePerformance {
  const peer = maxima.get(peerKey(card)) ?? {};
  const group = (metrics: readonly PerformanceMetricKey[]): PerfGroupScore => {
    const terms = metrics.map((metric) => {
      const value = effectAt(card, metric, step);
      const max = peer[metric] ?? 0;
      return { metric, value, max, score: value === null ? null : max ? (100 * value) / max : 0 };
    });
    return {
      score: terms.some((t) => t.score === null)
        ? null
        : terms.reduce((n, t) => n + t.score!, 0) / terms.length,
      terms,
    };
  };
  return {
    hint: group(PERF_GROUPS.hint),
    pt: group(PERF_GROUPS.pt),
    training: group(PERF_GROUPS.training),
  };
}

/** 묶음 점수만(덱 계산용) */
export function performanceScores(
  card: PerfCard,
  step: LimitBreakStep,
  maxima: PeerMaxima,
): Readonly<Record<PerfGroup, number | null>> {
  const r = relativePerformance(card, step, maxima);
  return { hint: r.hint.score, pt: r.pt.score, training: r.training.score };
}

type BonusSkill = SupportSkillBonus['skill'];
/** 효과 종류 → 고유 효과가 세는 스킬. 22 현재 속도, 27 목표 속도, 31 가속, 9 지구력 회복 */
const BONUS_SKILLS: Readonly<Record<number, BonusSkill>> = {
  22: 'speed',
  27: 'speed',
  31: 'accel',
  9: 'recovery',
};
const BONUS_ORDER: readonly BonusSkill[] = ['speed', 'accel', 'recovery'];

/**
 * 가진 스킬의 수만큼 강해지는 고유 효과(support-skill-bonus.json)가 세는 스킬인지: 자신을 빠르게 하거나 회복하는 효과의 종류 모두.
 * 목표의 분야(`skillCategory`)와 다르다: 그쪽은 거리에 따라 가장 큰 효과 하나만 고른다.
 * 둘 이상이면 게임이 어느 쪽으로 세는지(또는 모두인지) 모른다. 고유·계승 고유·진화 스킬을 세는지도 모르므로 부르는 쪽이 정한다
 */
export function bonusSkillKinds(detail: Pick<SkillDetail, 'groups'>): BonusSkill[] {
  const kinds = new Set(
    detail.groups
      .flatMap((g) => g.effects)
      .filter((e) => (e.target == null || e.target === 1) && e.value > 0)
      .map((e) => BONUS_SKILLS[e.type]),
  );
  return BONUS_ORDER.filter((k) => kinds.has(k));
}

export interface BonusSkillCount {
  /** 확실히 세는 스킬. 같은 계열(금색과 하위, ◎와 ○)은 하나로 센다 */
  count: number;
  /** 이 종류지만 세는지 몰라 넣지 않은 스킬(두 종류에 걸침, 고유·계승 고유·진화). 0보다 크면 count는 '적어도'다 */
  unsure: number;
}

/**
 * 스킬 목록에서 고유 효과(support-skill-bonus.json)가 세는 스킬의 수. 덱 화면(T07)과 육성 도우미(T21)가 같이 쓴다.
 * Pt로 배우는 일반·레어 스킬 가운데 `bonusSkillKinds`가 그 종류 하나만 주는 것만 센다. `maxSkills`로 자르지 않는다
 */
export function countBonusSkills(
  skillIds: Iterable<string>,
  skill: BonusSkill,
  index: Pick<SkillIndex, 'byId' | 'upper'>,
  detailOf: (id: string) => Pick<SkillDetail, 'groups'> | undefined,
): BonusSkillCount {
  const sure = new Set<string>();
  const maybe = new Set<string>();
  for (const id of skillIds) {
    const entry = index.byId(id);
    const detail = detailOf(id);
    const kinds = detail ? bonusSkillKinds(detail) : [];
    if (!entry || !kinds.includes(skill)) continue;
    const learned = entry.kind === 'normal' || entry.kind === 'rare';
    // 계열은 가장 위 단계로 구별한다
    (learned && kinds.length === 1 ? sure : maybe).add(index.upper(id).at(-1) ?? id);
  }
  return { count: sure.size, unsure: [...maybe].filter((x) => !sure.has(x)).length };
}
