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
import { starsOf } from './foundation-factors.ts';
import { sourceFactors, type IndividualSource } from './plan.ts';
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
import { childOf, depthOf, hasAncestor, parentsOf, sixSources, type LineageCard } from './tree.ts';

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

/** 카드가 정해진 칸(실제 개체 아래 칸은 빼고) */
interface PlacedNode {
  n: DraftNode;
  card: LineageCard;
  individual?: IndividualSource;
}
type Placed = ReadonlyMap<number, PlacedNode>;
type Warn = (i: number, w: TreeWarning) => void;

export function evaluateTree(draft: Draft, ctx: EvaluateContext): TreeEvaluation {
  const { placed, hidden } = placeNodes(draft, ctx);
  const warnings = new Map<number, TreeWarning[]>();
  const warn: Warn = (i, w) => {
    const list = warnings.get(i);
    if (list) list.push(w);
    else warnings.set(i, [w]);
  };
  const allowed = raceTypes(ctx.race);
  const measured = [...placed].map(
    ([i, p]) => [p, evaluateNode(i, p, placed, allowed, warn)] as const,
  );

  const rentalStages = inferRentals(placed, ctx);
  for (const [i, p] of placed) checkOwnership(i, p, rentalStages, ctx.isOwned, warn);
  checkRentalLocks(placed, ctx.base, warn);
  checkRequired(placed, ctx.required, warn);
  const nodes = new Map<number, NodeEvaluation>();
  for (const [p, ev] of measured) {
    const acquisition = acquisitionOf(ev.index, p, rentalStages, ctx.isOwned);
    const status = statusOf({ ...ev, acquisition }, warnings.get(ev.index) ?? []);
    nodes.set(ev.index, { ...ev, status, acquisition });
  }
  const own = validateTrainingOwnership(
    [...placed].map(([i, p]) => ({ index: i, cardId: p.card.id, registered: !!p.individual })),
    ctx.isOwned,
    rentalStages,
    { allowUnownedRunner: true },
  );
  return { nodes, warnings, rentalStages, stages: own.passed ? own.stages : [], hidden };
}

/** 초안에서 계산할 칸과 실제 개체 아래라 숨길 칸을 가른다 */
function placeNodes(draft: Draft, ctx: EvaluateContext) {
  const placed = new Map<number, PlacedNode>();
  const hidden = new Set<number>();
  for (const n of [...draft].sort((a, b) => a.index - b.index)) {
    if (hidden.has(childOf(n.index)) || hasAncestor(n.index, (j) => !!placed.get(j)?.individual)) {
      hidden.add(n.index);
      continue;
    }
    const card = n.cardId ? ctx.card(n.cardId) : undefined;
    if (!card) continue;
    const individual = n.individualId ? ctx.individuals?.(n.individualId) : undefined;
    placed.set(n.index, { n, card, individual });
  }
  return { placed, hidden };
}

/** 칸 하나의 시작 보정·조언과 배치 경고. 상태와 확보 방법은 대여를 추론한 뒤에 정한다 */
function evaluateNode(
  i: number,
  { n, card, individual }: PlacedNode,
  placed: Placed,
  allowed: readonly AptitudeKey[],
  warn: Warn,
): Omit<NodeEvaluation, 'status' | 'acquisition'> {
  const depth = depthOf(i);
  const sources = sixSources(i).filter((j) => placed.has(j));
  const given = sources.map((j) => {
    const p = placed.get(j)!;
    const entry = { factor: p.n.factor, individual: p.individual };
    return { slot: j, factors: sourceFactors(entry, depthOf(j) === depth + 1) };
  });
  const factors = given.flatMap((g) => g.factors);
  const targets: Targets = individual
    ? {}
    : i === 0
      ? Object.fromEntries(allowed.map((t) => [t, GRADE_A]))
      : depth >= 3
        ? { [n.factor!.type]: GRADE_A }
        : farmingTargets(trainingTargets(card), n.factor!.type);
  const metrics = measureAptitudes(card, targets, factors, given);
  for (const t of APTITUDE_KEYS) {
    const { target, needed, shortage } = metrics[t];
    if (target === undefined) continue;
    if (needed === null) warn(i, { code: 'uncorrectable', type: t });
    else if (shortage) warn(i, { code: 'shortage', type: t, stars: shortage });
  }
  if (!individual) {
    if (depth >= 3 && card.aptitudes.turf < GRADE_A) warn(i, { code: 'seed-turf' });
    if (i > 0 && i <= 6 && n.factor && !allowed.includes(n.factor.type))
      warn(i, { code: 'off-race-factor' });
  }
  const parents = parentsOf(i).map((j) => placed.get(j)?.card.characterId);
  if (parents.some((c) => c === card.characterId) || (parents[0] && parents[0] === parents[1]))
    warn(i, { code: 'duplicate-character' });
  return {
    index: i,
    sources,
    targets,
    metrics,
    preparation: depth >= 3 && !individual ? preparationAdvice(card, factors) : null,
    impossible: Object.values(metrics).some((x) => x.target !== undefined && x.needed === null),
    missingSources: individual ? 0 : 6 - sources.length,
  };
}

/** 종류마다 필요·적용·부족 별과 그 별을 준 칸 */
function measureAptitudes(
  card: LineageCard,
  targets: Targets,
  factors: readonly RedFactor[],
  given: readonly { slot: number; factors: readonly RedFactor[] }[],
): Record<AptitudeKey, AptitudeMetric> {
  const start = startAptitudes(card.aptitudes, factors);
  const metrics = {} as Record<AptitudeKey, AptitudeMetric>;
  for (const t of APTITUDE_KEYS) {
    const applied = starsOf(factors, t);
    const target = targets[t];
    const needed = target === undefined ? null : requiredStars(card.aptitudes[t], target);
    metrics[t] = {
      native: card.aptitudes[t],
      start: start[t],
      target,
      needed,
      applied,
      shortage: needed === null ? null : Math.max(0, needed - applied),
      contributors: given.filter((g) => g.factors.some((f) => f.type === t)).map((g) => g.slot),
    };
  }
  return metrics;
}

/** 대여 추론(자동 설계와 같은 규칙: 미보유는 대여, 등록 대여 위치, 직접 육성 불가한 부모) */
function inferRentals(placed: Placed, { isOwned, base }: EvaluateContext): RentalStage[] {
  const ownedAt = (i: number) => {
    const p = placed.get(i);
    return !!p && (!!p.individual || isOwned(p.card.id));
  };
  const stages: RentalStage[] = [];
  for (const [i, { card, individual }] of placed) {
    if (!i || individual || borrowedBy(stages, i)) continue;
    const registered = base?.rentalStages.some(
      (r) => r.position === i && base.cardAt(i) === card.id,
    );
    const other = i === 1 ? 2 : 1;
    const ownParentRental =
      (i === 1 || i === 2) &&
      parentsOf(i).every((j) => placed.has(j) && !ownedAt(j)) &&
      ownedAt(other) &&
      (!!placed.get(other)!.individual || parentsOf(other).some(ownedAt));
    if (!isOwned(card.id) || registered || ownParentRental) stages.push(rentalStage(i));
  }
  return stages;
}

/** 미보유 의상을 직접 육성하거나 부모를 둘 다 빌리는 칸 */
function checkOwnership(
  i: number,
  { card, individual }: PlacedNode,
  rentalStages: readonly RentalStage[],
  isOwned: (cardId: string) => boolean,
  warn: Warn,
) {
  if (i !== 0 && !individual && !isOwned(card.id) && !borrowedBy(rentalStages, i))
    warn(i, { code: 'unowned-training' });
  const parents = parentsOf(i);
  if (rentalStages.filter((r) => parents.includes(r.position)).length > 1)
    warn(i, { code: 'two-rentals' });
}

function acquisitionOf(
  i: number,
  { card, individual }: PlacedNode,
  rentalStages: readonly RentalStage[],
  isOwned: (cardId: string) => boolean,
): NodeEvaluation['acquisition'] {
  if (individual) return 'individual';
  if (i === 0 && !isOwned(card.id)) return 'runner-unowned';
  return borrowedBy(rentalStages, i) ? 'rental' : 'train';
}

/** 등록 대여 원본과 달라진 칸 */
function checkRentalLocks(placed: Placed, base: EvaluateContext['base'], warn: Warn) {
  for (const [k, lock] of Object.entries(base?.rentalLocks ?? {})) {
    const i = Number(k);
    const p = placed.get(i);
    const f = p?.n.factor;
    if (
      !p ||
      p.card.id !== lock.cardId ||
      (lock.factor && (!f || f.type !== lock.factor.type || f.stars !== lock.factor.stars))
    )
      warn(i, { code: 'rental-mismatch' });
  }
}

/** 트리에 없는 필수 계승기 */
function checkRequired(placed: Placed, required: EvaluateContext['required'], warn: Warn) {
  for (const g of required ?? []) {
    const positions = g.parentFixed ? [1, 2] : [1, 2, 3, 4, 5, 6];
    if (!positions.some((i) => placed.has(i) && g.cards.includes(placed.get(i)!.card.id)))
      warn(0, { code: 'required-missing', name: g.name, parent: g.parentFixed });
  }
}

function statusOf(
  ev: Omit<NodeEvaluation, 'status'>,
  warnings: readonly TreeWarning[],
): NodeStatus {
  if (ev.acquisition === 'individual') return 'registered';
  if (ev.impossible || warnings.some((w) => w.code !== 'shortage' && w.code !== 'required-missing'))
    return 'blocked';
  const advised =
    ev.preparation &&
    Object.values(ev.preparation).some((v) => v && (v.shortage || v.needed === null));
  if (advised || warnings.some((w) => w.code === 'shortage')) return 'prepare';
  return ev.missingSources > 0 ? 'incomplete' : 'ok';
}

/** 경고 키(비교용) */
export const warningKey = (i: number, w: TreeWarning) => `${i}:${JSON.stringify(w)}`;

/** 유전자 참고 확률(표시 전용, design.u-ma.org 기준 · 한섭 미검증): 같은 종류 6~11★ 40%, 12★ 이상 100% */
export function geneReference(stars: number): number | null {
  return stars >= 12 ? 100 : stars >= 6 ? 40 : null;
}
