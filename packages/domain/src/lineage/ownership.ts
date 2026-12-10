/**
 * 보유·대여 규칙(PLN-04): 각 육성은 '자체 인자 1명 이상 + 대여 최대 1명'의 부모 2명으로 하고,
 * 미보유 의상은 직접 육성할 수 없다. 대여한 개체의 계승원은 검사하지 않는다.
 */
import { fail, type LineageFailure } from './errors.ts';
import type { RentalStatus } from './rental.ts';
import { childOf } from './tree.ts';

export type RentalKind = 'parent' | 'grandparent' | 'seed';
export interface RentalStage {
  /** 대여하는 칸 */
  position: number;
  /** 그 대여를 쓰는 육성 */
  trainingIndex: number;
  kind: RentalKind;
  /** 등록 대여 이력이면 그 상태, 아니면 탐색 목표(미확보) */
  status: RentalStatus | 'target';
}

export const rentalKind = (position: number): RentalKind =>
  position < 3 ? 'parent' : position < 7 ? 'grandparent' : 'seed';

export function rentalStage(
  position: number,
  status: RentalStage['status'] = 'target',
): RentalStage {
  return { position, trainingIndex: childOf(position), kind: rentalKind(position), status };
}

export interface TrainingStage {
  index: number;
  own: number[];
  rental: number[];
  /** 계승원이 없는 가장 바깥 칸 */
  boundary: boolean;
}

export interface OwnershipNode {
  index: number;
  cardId: string;
  /** 이미 끝난 육성(실제 개체·확정 대여): 계승원 검사 안 함 */
  registered?: boolean;
}

/** i 또는 그 아래 경로에 대여가 있으면 대여 계통 */
export function borrowedBy(rentals: readonly RentalStage[], i: number): RentalStage | null {
  while (i > 0) {
    const r = rentals.find((x) => x.position === i);
    if (r) return r;
    i = childOf(i);
  }
  return null;
}

export function validateTrainingOwnership(
  nodes: readonly OwnershipNode[],
  isOwned: (cardId: string) => boolean,
  rentals: readonly RentalStage[] = [],
  { allowUnownedRunner = false } = {},
):
  { passed: true; stages: TrainingStage[] } | { passed: false; error: LineageFailure; stages: [] } {
  const at = new Map(nodes.map((n) => [n.index, n]));
  const bad = (error: LineageFailure) => ({ passed: false as const, error, stages: [] as [] });
  if (
    rentals.some(
      (r) => !at.has(r.position) || r.position < 1 || r.trainingIndex !== childOf(r.position),
    ) ||
    new Set(rentals.map((r) => r.trainingIndex)).size !== rentals.length
  )
    return bad(fail('ownership-rental'));
  const stages: TrainingStage[] = [];
  for (const n of nodes) {
    if (borrowedBy(rentals, n.index) || isUnderRegistered(at, n.index)) continue;
    if (!n.registered && !isOwned(n.cardId) && !(allowUnownedRunner && n.index === 0))
      return bad(fail('ownership-unowned', { index: n.index }));
    if (n.registered) continue;
    const parents = [n.index * 2 + 1, n.index * 2 + 2].flatMap((i) => at.get(i) ?? []);
    if (!parents.length) {
      stages.push({ index: n.index, own: [], rental: [], boundary: true });
      continue;
    }
    const rental = parents.filter((p) => rentals.some((r) => r.position === p.index));
    const own = parents.filter((p) => !rental.includes(p) && (p.registered || isOwned(p.cardId)));
    if (
      parents.length !== 2 ||
      own.length < 1 ||
      rental.length > 1 ||
      own.length + rental.length !== 2
    )
      return bad(fail('ownership-pair', { index: n.index }));
    stages.push({
      index: n.index,
      own: own.map((p) => p.index),
      rental: rental.map((p) => p.index),
      boundary: false,
    });
  }
  return { passed: true, stages };
}

/** 실제 개체(등록) 아래 계통인지(자기 자신 제외) */
function isUnderRegistered(at: Map<number, OwnershipNode>, i: number): boolean {
  i = childOf(i);
  while (i > 0) {
    if (at.get(i)?.registered) return true;
    i = childOf(i);
  }
  return false;
}
