/**
 * 수동 편집 평가(PLN-06·07·10): 트리 초안의 칸마다 시작 보정(필요/현재/부족), 보정 후 시작 적성,
 * 경고, 검사 상태를 계산한다. 자동 탐색의 세대별 검사와 같은 목표 규칙을 쓴다(평가 규칙 한 벌).
 * 실제 개체 칸은 이미 끝난 육성이라 자기 조건을 검사하지 않고, 그 아래 칸은 계산에서 뺀다.
 */
import {
  APTITUDE_KEYS,
  GRADE_A,
  requiredStars,
  startAptitudes,
  type AptitudeKey,
  type RedFactor,
} from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import type { Draft, DraftNode } from './draft.ts';
import { sourceFactors, type IndividualSource } from './foundations.ts';
import {
  borrowedBy,
  rentalStage,
  validateTrainingOwnership,
  type RentalStage,
  type TrainingStage,
} from './ownership.ts';
import {
  farmingTargets,
  preparationAdvice,
  raceTypes,
  trainingTargets,
  type LineageRace,
  type Targets,
} from './targets.ts';
import { childOf, depthOf, sixSources, type LineageCard } from './tree.ts';

export type TreeWarning =
  | { code: 'shortage'; type: AptitudeKey; stars: number }
  | { code: 'uncorrectable'; type: AptitudeKey }
  | { code: 'seed-turf' }
  | { code: 'off-race-factor' }
  | { code: 'duplicate-character' }
  | { code: 'unowned-training' }
  | { code: 'two-rentals' }
  | { code: 'rental-mismatch' }
  | { code: 'required-missing'; name: string; parent: boolean };

export interface AptitudeMetric {
  native: number;
  start: number;
  target: number | undefined;
  needed: number | null;
  applied: number;
  shortage: number | null;
  /** 같은 종류를 준 계승원 칸 */
  contributors: number[];
}

export type NodeStatus = 'blocked' | 'prepare' | 'incomplete' | 'ok' | 'registered';

export interface NodeEvaluation {
  index: number;
  sources: number[];
  targets: Targets;
  metrics: Record<AptitudeKey, AptitudeMetric>;
  /** 깊이 3 이상 조언(필수 배치 조건 아님) */
  preparation: ReturnType<typeof preparationAdvice> | null;
  status: NodeStatus;
  /** 보정 불가(목표가 있는 종류가 4단계 초과) */
  impossible: boolean;
  missingSources: number;
  acquisition: 'runner-unowned' | 'rental' | 'train' | 'individual';
}

export interface TreeEvaluation {
  nodes: Map<number, NodeEvaluation>;
  warnings: Map<number, TreeWarning[]>;
  rentalStages: RentalStage[];
  stages: TrainingStage[];
  /** 실제 개체 아래라 계산하지 않는 칸 */
  hidden: Set<number>;
}

export interface EvaluateContext {
  card: (id: string) => LineageCard | undefined;
  isOwned: (cardId: string) => boolean;
  race: LineageRace;
  individuals?: (id: string) => IndividualSource | undefined;
  /** 마지막으로 적용한 자동 설계의 대여(등록 대여 원본 비교용) */
  base?: {
    rentalStages: readonly RentalStage[];
    rentalLocks: Locks;
    cardAt: (i: number) => string | undefined;
  } | null;
  /** 반드시 포함할 계승기(이름·의상·부모 고정) */
  required?: readonly { name: string; cards: readonly string[]; parentFixed: boolean }[];
}

export function evaluateTree(draft: Draft, ctx: EvaluateContext): TreeEvaluation {
  const { race, isOwned } = ctx;
  const allowed = raceTypes(race);
  const hidden = new Set<number>();
  const present = new Map<
    number,
    { n: DraftNode; card: LineageCard; individual?: IndividualSource }
  >();
  for (const n of [...draft].sort((a, b) => a.index - b.index)) {
    if (hidden.has(childOf(n.index)) || isUnderIndividual(present, n.index)) {
      hidden.add(n.index);
      continue;
    }
    const card = n.cardId ? ctx.card(n.cardId) : undefined;
    if (!card) continue;
    const individual = n.individualId ? ctx.individuals?.(n.individualId) : undefined;
    present.set(n.index, { n, card, individual });
  }
  const warnings = new Map<number, TreeWarning[]>();
  const warn = (i: number, w: TreeWarning) => {
    const list = warnings.get(i);
    if (list) list.push(w);
    else warnings.set(i, [w]);
  };
  const entry = (i: number) => {
    const p = present.get(i);
    return p ? { factor: p.n.factor, individual: p.individual } : undefined;
  };
  const nodes = new Map<number, NodeEvaluation>();
  for (const [i, { n, card, individual }] of present) {
    const depth = depthOf(i);
    const sources = sixSources(i).filter((j) => present.has(j));
    const factors: RedFactor[] = sources.flatMap((j) =>
      sourceFactors(entry(j), depthOf(j) === depth + 1),
    );
    const start = startAptitudes(card.aptitudes, factors);
    const targets: Targets = individual
      ? {}
      : i === 0
        ? Object.fromEntries(allowed.map((t) => [t, GRADE_A]))
        : depth >= 3
          ? { [n.factor!.type]: GRADE_A }
          : farmingTargets(trainingTargets(card), n.factor!.type);
    const metrics = {} as Record<AptitudeKey, AptitudeMetric>;
    for (const t of APTITUDE_KEYS) {
      const contributors = sources.filter((j) =>
        sourceFactors(entry(j), depthOf(j) === depth + 1).some((f) => f.type === t),
      );
      const applied = factors.reduce((s, f) => s + (f.type === t ? f.stars : 0), 0);
      const target = targets[t];
      const needed = target === undefined ? null : requiredStars(card.aptitudes[t], target);
      metrics[t] = {
        native: card.aptitudes[t],
        start: start[t],
        target,
        needed,
        applied,
        shortage: needed === null ? null : Math.max(0, needed - applied),
        contributors,
      };
      if (target !== undefined) {
        if (needed === null) warn(i, { code: 'uncorrectable', type: t });
        else if (needed > applied) warn(i, { code: 'shortage', type: t, stars: needed - applied });
      }
    }
    if (!individual) {
      if (depth >= 3 && card.aptitudes.turf < GRADE_A) warn(i, { code: 'seed-turf' });
      if (i > 0 && i <= 6 && n.factor && !allowed.includes(n.factor.type))
        warn(i, { code: 'off-race-factor' });
    }
    const parents = [i * 2 + 1, i * 2 + 2].map((j) => present.get(j)?.card.characterId);
    if (parents.some((c) => c === card.characterId) || (parents[0] && parents[0] === parents[1]))
      warn(i, { code: 'duplicate-character' });
    nodes.set(i, {
      index: i,
      sources,
      targets,
      metrics,
      preparation: depth >= 3 && !individual ? preparationAdvice(card, factors) : null,
      status: 'ok',
      impossible: false,
      missingSources: individual ? 0 : 6 - sources.length,
      acquisition: 'train',
    });
  }

  // 대여 추론(자동 설계와 같은 규칙: 미보유는 대여, 등록 대여 위치, 직접 육성 불가한 부모)
  const rentalStages: RentalStage[] = [];
  const base = ctx.base;
  const ownedAt = (i: number) => {
    const p = present.get(i);
    return !!p && (!!p.individual || isOwned(p.card.id));
  };
  for (const [i, { card, individual }] of [...present].sort((a, b) => a[0] - b[0])) {
    if (!i || individual || borrowedBy(rentalStages, i)) continue;
    const registered = base?.rentalStages.some(
      (r) => r.position === i && base.cardAt(i) === card.id,
    );
    const other = i === 1 ? 2 : 1;
    const ownParentRental =
      (i === 1 || i === 2) &&
      [i * 2 + 1, i * 2 + 2].every((j) => present.has(j) && !ownedAt(j)) &&
      ownedAt(other) &&
      [other * 2 + 1, other * 2 + 2].some(ownedAt);
    if (!isOwned(card.id) || registered || ownParentRental) rentalStages.push(rentalStage(i));
  }
  for (const [i, { card, individual }] of present) {
    const ev = nodes.get(i)!;
    ev.acquisition = individual
      ? 'individual'
      : i === 0 && !isOwned(card.id)
        ? 'runner-unowned'
        : borrowedBy(rentalStages, i)
          ? 'rental'
          : 'train';
    if (i !== 0 && !individual && !borrowedBy(rentalStages, i) && !isOwned(card.id))
      warn(i, { code: 'unowned-training' });
    const ps = [i * 2 + 1, i * 2 + 2];
    if (rentalStages.filter((r) => ps.includes(r.position)).length > 1)
      warn(i, { code: 'two-rentals' });
  }
  for (const [k, lock] of Object.entries(base?.rentalLocks ?? {})) {
    const i = Number(k);
    const p = present.get(i);
    const f = p?.n.factor;
    if (
      !p ||
      p.card.id !== lock.cardId ||
      (lock.factor && (!f || f.type !== lock.factor.type || f.stars !== lock.factor.stars))
    )
      warn(i, { code: 'rental-mismatch' });
  }
  for (const g of ctx.required ?? []) {
    const positions = g.parentFixed ? [1, 2] : [1, 2, 3, 4, 5, 6];
    if (!positions.some((i) => present.has(i) && g.cards.includes(present.get(i)!.card.id)))
      warn(0, { code: 'required-missing', name: g.name, parent: g.parentFixed });
  }
  for (const ev of nodes.values()) {
    const w = warnings.get(ev.index) ?? [];
    ev.impossible = Object.values(ev.metrics).some(
      (m) => m.target !== undefined && m.needed === null,
    );
    const hard = w.some((x) => x.code !== 'shortage' && x.code !== 'required-missing');
    const advice =
      ev.preparation &&
      Object.values(ev.preparation).some((v) => v && (v.shortage || v.needed === null));
    ev.status =
      ev.acquisition === 'individual'
        ? 'registered'
        : ev.impossible || hard
          ? 'blocked'
          : w.some((x) => x.code === 'shortage') || advice
            ? 'prepare'
            : ev.missingSources > 0
              ? 'incomplete'
              : 'ok';
  }
  const own = validateTrainingOwnership(
    [...present].map(([i, p]) => ({ index: i, cardId: p.card.id, registered: !!p.individual })),
    isOwned,
    rentalStages,
    { allowUnownedRunner: true },
  );
  return { nodes, warnings, rentalStages, stages: own.passed ? own.stages : [], hidden };
}

function isUnderIndividual(present: Map<number, { individual?: IndividualSource }>, i: number) {
  i = childOf(i);
  while (i >= 0) {
    if (present.get(i)?.individual) return true;
    if (i === 0) break;
    i = childOf(i);
  }
  return false;
}

/** 경고 키(비교용) */
export const warningKey = (i: number, w: TreeWarning) => `${i}:${JSON.stringify(w)}`;

/** 유전자 참고 확률(표시 전용, design.u-ma.org 기준 · 한섭 미검증): 같은 종류 6~11★ 40%, 12★ 이상 100% */
export function geneReference(stars: number): number | null {
  return stars >= 12 ? 100 : stars >= 6 ? 40 : null;
}
